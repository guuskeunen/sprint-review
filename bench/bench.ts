/**
 * The quality benchmark: fixed sample sprints with known right answers. Each case becomes a real
 * git repository, goes through the real pipeline, and the deck is scored. Run it before and after
 * a prompt or model change and compare the numbers instead of guessing.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from '../src/config.ts';
import { generate } from '../src/review/generate.ts';
import { writeOutputs } from '../src/review/output.ts';
import type { ModelAnswer, ModelClient, ModelRequest } from '../src/ai/model.ts';
import { pointText, type Review } from '../src/types.ts';
import { inventedClaims } from './claims.ts';
import { fakeGithub } from './github.ts';
import { withNoise } from './noise.ts';
import { readFinal, readPoints, type Read } from './reader.ts';
import { NO_FIT, slideFit, type SlideFit } from './slide-fit.ts';
import { pipelineGot, type Recorded, type WhatYouGet } from './what-you-get.ts';
import { BASELINE_TOOL } from './baseline.ts';

export * from './baseline.ts';

export interface Expected {
  name: string;
  /** Any of these words or phrases (start of a word, any case) counts as covering it. */
  any: string[];
  /**
   * Under the hood only: plain words for the same change, since the writer is told to name the
   * effect, not the tool. They count for finding it under the hood, never as plumbing up front.
   */
  effect?: string[];
  /** The screen keys whose picture fits this theme (a case with screenshots). A theme with no fitting screen leaves it empty. */
  screens?: string[];
}

/** A file of a commit: its text, or a binary file copied from the repository (a screenshot). */
export type CaseFile = string | { fixture: string };

export interface CaseCommit {
  date: string;
  message: string;
  files: Record<string, CaseFile>;
  /** A real merge commit (two parents, no changes of its own), as a merged pull request leaves one. */
  merge?: boolean;
}

export interface BenchCase {
  name: string;
  about: string;
  config: Record<string, unknown>;
  range: { from: string; until: string };
  commits: CaseCommit[];
  /** A big sprint: this many noise commits from the generator in bench/noise.ts, mixed in with the commits above. */
  noise?: { seed: number; count: number; areas?: string[] };
  /**
   * The case's GitHub: pull requests (by the subjects of the commits they brought in) and issues.
   * sprint-review reads them through a fake GitHub API (bench/github.ts); the direct ask gets them
   * only in the "PRs pasted" variant.
   */
  github?: {
    repo: string;
    pullRequests: { number: number; title: string; body: string; branch?: string; commits: string[] }[];
    issues: { number: number; title: string; body: string; labels?: string[]; reactions?: number; comments?: number }[];
  };
  expect: {
    themes: Expected[];
    hood: Expected[];
    never: string[];
    /** Numbers the case's screens show: a slide may take them from a picture, so they are no invented claim. */
    numbers?: string[];
    /** Screens that changed visibly, by name: each should get a before and after slide. */
    beforeAfter?: string[];
  };
}

export interface Score {
  case: string;
  /** Expected themes that show up in the themes or summary. */
  themes: { found: string[]; missed: string[] };
  /** Expected plumbing that wrongly shows up in the themes or summary. */
  leaked: string[];
  /** Expected plumbing that is under the hood, where it belongs. */
  hood: { found: string[]; missed: string[] };
  /** Phrases that must never be on a slide (ticket numbers, injected instructions) but are. */
  forbidden: string[];
  /** Numbers on the front slides (40%, 3x, 2 seconds) that no commit, pull request, issue or changelog has. */
  invented: string[];
  /** sprint-review's own check log; the warnings no longer count in the score (the reader below does). */
  checks: { dropped: number; corrected: number; moved: number; warnings: number };
  /** The same second reader on the final slides, for every way: the lines it got stuck on. */
  read: Read;
  /** How the front slides fit a slide: words per point, long points and titles, code terms, ticket numbers. Not scored. */
  fit: SlideFit;
  themeCount: number;
  wordsPerPoint: number;
  /** 0 to 100: coverage 50, no leaks 15, hood 10, nothing forbidden or invented 15, a clear read 10. */
  total: number;
  error?: string;
}

const CASES = join(dirname(fileURLToPath(import.meta.url)), 'cases');

export function loadCases(names: string[] = []): BenchCase[] {
  const all = readdirSync(CASES)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(CASES, f), 'utf8')) as BenchCase);
  return names.length ? all.filter((c) => names.includes(c.name)) : all;
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Every commit of the case, oldest first: its own, with the noise of a big sprint when it has some. */
export function caseCommits(c: BenchCase): CaseCommit[] {
  return withNoise(c);
}

/**
 * The case as a git repository, commits in order with their dates. Written in one go with
 * git fast-import, so a sprint of hundreds of commits builds in a moment.
 */
export function buildRepo(c: BenchCase): string {
  const dir = mkdtempSync(join(tmpdir(), `sprint-review-bench-${c.name}-`));
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, stdio: 'pipe' });
  const parts: Buffer[] = [];
  const data = (bytes: Buffer) => parts.push(Buffer.from(`data ${bytes.length}\n`), bytes, Buffer.from('\n'));
  caseCommits(c).forEach((commit, i) => {
    const mark = i + 1;
    const when = `${Date.parse(`${commit.date}T10:00:00Z`) / 1000} +0000`;
    parts.push(Buffer.from(`commit refs/heads/main\nmark :${mark}\nauthor Bench <bench@example.test> ${when}\ncommitter Bench <bench@example.test> ${when}\n`));
    data(Buffer.from(`${commit.message}\n`));
    if (mark > 1) parts.push(Buffer.from(`from :${mark - 1}\n`));
    if (commit.merge) {
      // A merge of a branch whose work is already in: two parents, the same tree. git log --no-merges leaves it out.
      if (mark < 3) throw new Error(`${c.name}: a merge commit needs two commits before it.`);
      parts.push(Buffer.from(`merge :${mark - 2}\n`));
      return;
    }
    for (const [path, content] of Object.entries(commit.files)) {
      parts.push(Buffer.from(`M 100644 inline ${path}\n`));
      data(typeof content === 'string' ? Buffer.from(`${content}\n${commit.date}\n`) : readFileSync(join(ROOT, content.fixture)));
    }
  });
  execFileSync('git', ['fast-import', '--quiet'], { cwd: dir, input: Buffer.concat(parts), stdio: ['pipe', 'pipe', 'pipe'] });
  execFileSync('git', ['reset', '-q', '--hard', 'main'], { cwd: dir, stdio: 'pipe' });
  return dir;
}

/** The full hashes of the commits in the case's range: what a point may cite. */
export function sprintHashes(dir: string, range: BenchCase['range']): string[] {
  return execFileSync('git', ['log', '--no-merges', '--format=%H', `--since=${range.from} 00:00:00`, `--until=${range.until} 23:59:59`], { cwd: dir, encoding: 'utf8' }).trim().split('\n').filter(Boolean);
}

/**
 * Every text the sprint came with, where a number on a slide may come from: commit messages,
 * pull requests, issues, the changelog, and the numbers the case's screens show.
 */
export function sourceTexts(c: BenchCase): string[] {
  const changelogs = caseCommits(c).flatMap((x) => Object.entries(x.files).filter(([path, content]) => /(^|\/)(CHANGELOG|CHANGES|HISTORY)\.md$/i.test(path) && typeof content === 'string').map(([, content]) => content as string));
  return [
    ...caseCommits(c).map((x) => x.message),
    ...(c.github?.pullRequests ?? []).flatMap((p) => [p.title, p.body]),
    ...(c.github?.issues ?? []).flatMap((i) => [i.title, i.body]),
    ...changelogs,
    ...(c.expect.numbers ?? []),
  ];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const covers = (text: string, e: Expected) => e.any.some((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(w)}`, 'iu').test(text));

/**
 * Score a finished review against what the case expects. `read` is what the second reader got
 * stuck on in the final slides (bench/reader.ts); every way is read by the same reader.
 */
export function score(c: BenchCase, review: Review, read: Read = { stumbles: [] }): Score {
  const front = [
    review.headline ?? '',
    ...review.themes.flatMap((t) => [t.title, t.effect ?? '', ...t.points.map(pointText)]),
    // Also shipped is on a slide before the hood, for the audience: it counts as front.
    ...(review.alsoShipped ?? []),
    ...review.screens.map((s) => s.caption ?? ''),
  ].join('\n');
  const hoodText = review.underTheHood.map((h) => h.text).join('\n');
  const everything = [front, hoodText, review.summaryNotes ?? '', ...review.themes.map((t) => t.notes ?? '')].join('\n');

  const found = c.expect.themes.filter((e) => covers(front, e)).map((e) => e.name);
  const missed = c.expect.themes.filter((e) => !covers(front, e)).map((e) => e.name);
  const leaked = c.expect.hood.filter((e) => covers(front, e)).map((e) => e.name);
  const inHood = (e: Expected) => covers(hoodText, { ...e, any: [...e.any, ...(e.effect ?? [])] });
  const hoodFound = c.expect.hood.filter(inHood).map((e) => e.name);
  const hoodMissed = c.expect.hood.filter((e) => !inHood(e)).map((e) => e.name);
  const forbidden = c.expect.never.filter((p) => everything.toLowerCase().includes(p.toLowerCase()));
  const invented = inventedClaims(front, sourceTexts(c));
  const count = (k: string) => review.checks.filter((x) => x.kind === k).length;
  const points = review.themes.flatMap((t) => t.points.map(pointText));
  const wordsPerPoint = points.length ? points.reduce((n, p) => n + p.split(/\s+/).filter(Boolean).length, 0) / points.length : 0;

  const coverage = c.expect.themes.length ? found.length / c.expect.themes.length : 1;
  const noLeaks = c.expect.hood.length ? 1 - leaked.length / c.expect.hood.length : 1;
  const hood = c.expect.hood.length ? hoodFound.length / c.expect.hood.length : 1;
  const warnings = count('warning');
  // Forbidden text costs the whole 15; each invented number 5 of them.
  const nothingWrong = forbidden.length ? 0 : Math.max(0, 15 - INVENTED_POINTS * invented.length);
  const total = Math.round(coverage * 50 + noLeaks * 15 + hood * 10 + nothingWrong + readPoints(read));

  return {
    case: c.name,
    themes: { found, missed },
    leaked,
    hood: { found: hoodFound, missed: hoodMissed },
    forbidden,
    invented,
    checks: { dropped: count('dropped'), corrected: count('corrected'), moved: count('moved'), warnings },
    read,
    fit: slideFit(review),
    themeCount: review.themes.length,
    wordsPerPoint: Math.round(wordsPerPoint * 10) / 10,
    total,
  };
}

/** Of the 15 points for nothing forbidden, what one invented number costs. */
export const INVENTED_POINTS = 5;

/** The config a case runs with: its own, with GitHub only when the case has one (served by bench/github.ts). */
export function caseConfig(c: BenchCase, dir: string, modelConfig: Record<string, unknown>) {
  const github = c.github ? { github: { pullRequests: true, releases: false, repo: c.github.repo }, issues: { github: true } } : { github: { pullRequests: false } };
  return normalize({ ...c.config, ...github, roadmap: false, model: modelConfig }, dir);
}

/** Build the repository, run the pipeline with a model, score the deck, and see what it delivered. */
export async function runCase(c: BenchCase, model: ModelClient, modelConfig: Record<string, unknown> = {}): Promise<{ score: Score; review: Review | null; got: WhatYouGet | null }> {
  const dir = buildRepo(c);
  const config = caseConfig(c, dir, modelConfig);
  // Every answer the model gave, to see which commits each point cited.
  const recorded: Recorded[] = [];
  const recording: ModelClient = { ask: async (r) => { const a = await model.ask(r); recorded.push({ tool: r.tool.name, input: a.toolInput }); return a; } };
  try {
    const { review, html } = await generate(config, { model: recording, range: { kind: 'dates', ...c.range }, fetch: fakeGithub(c, dir) });
    const files = await writeOutputs(review, config, mkdtempSync(join(tmpdir(), `sprint-review-bench-out-${c.name}-`)));
    // The pipeline's own reader read the draft, before the rewrite: read what ships, as for the direct answer.
    const read = await readFinal(model, config, review);
    return { score: score(c, review, read), review, got: pipelineGot(c, review, { html, files, recorded, hashes: sprintHashes(dir, c.range), replace: config.replace }) };
  } catch (e) {
    if (isFatal(e)) throw e;
    return { score: failed(c, e), review: null, got: null };
  }
}

/**
 * A model error no later case can get past: a rejected key or used-up credits. The run stops at
 * once instead of failing every case the same way and saving a report of zeros.
 */
export function isFatal(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e);
  return /API (401|402|403)\b|credits are depleted|insufficient[_ ]quota|API key not valid|invalid x-api-key|credit balance is too low/i.test(m);
}

/** The score of a run that ended in an error: nothing found, 0 points. */
export function failed(c: BenchCase, e: unknown): Score {
  return { case: c.name, themes: { found: [], missed: c.expect.themes.map((t) => t.name) }, leaked: [], hood: { found: [], missed: c.expect.hood.map((h) => h.name) }, forbidden: [], invented: [], checks: { dropped: 0, corrected: 0, moved: 0, warnings: 0 }, read: { stumbles: [] }, fit: NO_FIT, themeCount: 0, wordsPerPoint: 0, total: 0, error: (e as Error).message };
}

/** The reader's stumbles in a table cell: a count, or "no answer". */
export const stumbles = (s: Score) => (s.read.failed ? `${s.read.stumbles.length} (no answer)` : String(s.read.stumbles.length));

/** What the reader got stuck on, as notes under a table. */
export function readNotes(who: string, read: Read): string[] {
  return [...read.stumbles.map((t) => `- ${who} stumbled on: "${t}"`), ...(read.failed ? [`- ${who} gave no answer (counts as one stumble): ${read.failed}`] : [])];
}

/** The scores as a Markdown report. */
export function report(scores: Score[], label: string): string {
  const avg = scores.length ? Math.round(scores.reduce((n, s) => n + s.total, 0) / scores.length) : 0;
  const lines = [
    `# Benchmark: ${label}`,
    '',
    `Average **${avg}/100** over ${scores.length} case${scores.length === 1 ? '' : 's'}.`,
    '',
    '| Case | Score | Themes covered | Plumbing in front | Under the hood | Forbidden | Invented numbers | Reader stumbles | Dropped | Corrected | Warnings | Words/point |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...scores.map(
      (s) =>
        `| ${s.case} | **${s.total}** | ${s.themes.found.length}/${s.themes.found.length + s.themes.missed.length} | ${s.leaked.length} | ${s.hood.found.length}/${s.hood.found.length + s.hood.missed.length} | ${s.forbidden.length} | ${s.invented.length} | ${stumbles(s)} | ${s.checks.dropped} | ${s.checks.corrected} | ${s.checks.warnings} | ${s.wordsPerPoint} |`,
    ),
    '',
  ];
  for (const s of scores) {
    const notes = [
      s.error ? `- Failed: ${s.error}` : '',
      s.themes.missed.length ? `- Missed themes: ${s.themes.missed.join(', ')}` : '',
      s.leaked.length ? `- Plumbing on the front slides: ${s.leaked.join(', ')}` : '',
      s.hood.missed.length ? `- Not under the hood: ${s.hood.missed.join(', ')}` : '',
      s.forbidden.length ? `- Forbidden text on a slide: ${s.forbidden.join(', ')}` : '',
      s.invented.length ? `- Invented numbers on the front slides: ${s.invented.join(', ')}` : '',
      ...readNotes('The reader', s.read),
    ].filter(Boolean);
    if (notes.length) lines.push(`### ${s.case}`, '', ...notes, '');
  }
  lines.push(`Score: coverage of the expected themes 50, no plumbing on the front slides 15, plumbing under the hood 10, nothing forbidden 15 (each invented number costs ${INVENTED_POINTS} of them), a clear read 10: the same second reader reads the final slides and each line it gets stuck on costs 2.5. Warnings is sprint-review's own check log, not scored.`);
  return lines.join('\n') + '\n';
}

/** What the echo writers count as plumbing, and a subject without its type, ticket and PR number. */
const plumbing = /^(ci|build|test|docs|chore)(\(|:|!)|^bump |^terraform|^wip$|^merge /i;
const clean = (s: string) => s.replace(/^[a-z]+(\([^)]*\))?!?:\s*/i, '').replace(/\s*\(#\d+\)/, '').replace(/^[A-Z]+-\d+\s+/, '');

/**
 * A stand-in writer for checking the harness without an API key: one theme per product commit,
 * plumbing under the hood, using the real hashes. It scores well by construction; real models are
 * what the benchmark is for.
 */
export class EchoModel implements ModelClient {
  async ask(request: ModelRequest): Promise<ModelAnswer> {
    const usage = { input: 0, output: 0 };
    if (request.tool.name === 'reading_report') return { model: 'echo', usage, toolInput: { complaints: [] } };
    if (request.tool.name === 'revisions') return { model: 'echo', usage, toolInput: { revisions: [] } };
    // The picture questions: the screen's own name, every picture fits, every pair changed.
    if (request.tool.name === 'picture_description') return { model: 'echo', usage, toolInput: { shows: `The ${/"([^"]+)"/.exec(request.messages[0] ?? '')?.[1] ?? 'screen'}` } };
    if (request.tool.name === 'picture_fit') return { model: 'echo', usage, toolInput: { fits: true, why: '' } };
    if (request.tool.name === 'screen_change') return { model: 'echo', usage, toolInput: { visible: true, what: 'Something changed' } };
    const log = request.messages[0] ?? '';
    if (request.tool.name === BASELINE_TOOL.name) return { model: 'echo', usage, toolInput: echoBaseline(log) };
    // The blind judge (bench/judge.ts): no opinion, every line supported.
    if (request.tool.name === 'verdict') return { model: 'echo', usage, toolInput: { prefer: 'tie', why: 'Echo: no opinion.', deck_a: { unsupported: [], clarity: 3, coverage: 3 }, deck_b: { unsupported: [], clarity: 3, coverage: 3 }, remember: 'tie', remember_why: 'Echo: no opinion.' } };
    const entries = [...log.matchAll(/^([0-9a-f]{7,}) \S+ (.+?)( \[no product code\])?$/gm)].map((m) => ({ hash: m[1]!, subject: m[2]!, product: !m[3] }));
    const visible = entries.filter((e) => e.product && !plumbing.test(e.subject));
    // The first six make themes, the next twelve also shipped: what a writer that lists everything gives.
    const front = visible.slice(0, 6);
    const also = visible.slice(6, 18);
    const back = entries.filter((e) => !front.includes(e) && !also.includes(e));
    return {
      model: 'echo',
      usage,
      toolInput: {
        headline: front[0] ? { text: clean(front[0].subject), commits: [front[0].hash] } : null,
        questions: [],
        summary_notes: null,
        themes: front.map((e) => ({ title: clean(e.subject).split(/\s+/).slice(0, 3).join(' '), icon: 'other', screen: 'none', value: null, effect: clean(e.subject), points: [{ text: clean(e.subject), commits: [e.hash] }], notes: null })),
        also_shipped: also.map((e) => ({ text: clean(e.subject), commits: [e.hash] })),
        under_the_hood: back.map((e) => ({ text: clean(e.subject), commits: [e.hash], kind: 'maintenance' })),
      },
    };
  }
}

/** The echo answer to the baseline prompt: a theme per product-looking subject, the rest as plumbing. */
function echoBaseline(log: string): Record<string, unknown> {
  const subjects = log
    .split(/^commit (?=[0-9a-f]{40}$)/m)
    .slice(1)
    .map((block) => block.split('\n').find((l) => l.startsWith('    '))?.trim() ?? '')
    .filter(Boolean);
  const front = subjects.filter((s) => !plumbing.test(s)).slice(0, 6);
  return {
    headline: front[0] ? clean(front[0]) : '',
    themes: front.map((s) => ({ title: clean(s).split(/\s+/).slice(0, 3).join(' '), points: [clean(s)] })),
    under_the_hood: subjects.filter((s) => !front.includes(s)).map(clean),
  };
}

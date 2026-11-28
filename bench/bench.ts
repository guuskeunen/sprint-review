/**
 * The quality benchmark: fixed sample sprints with known right answers. Each case becomes a real
 * git repository, goes through the real pipeline, and the deck is scored. Run it before and after
 * a prompt or model change and compare the numbers instead of guessing.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from '../src/config.ts';
import { generate } from '../src/review/generate.ts';
import type { ModelAnswer, ModelClient, ModelRequest } from '../src/ai/model.ts';
import type { Review } from '../src/types.ts';

export interface Expected {
  name: string;
  /** Any of these words or phrases (start of a word, any case) counts as covering it. */
  any: string[];
  /**
   * Under the hood only: plain words for the same change, since the writer is told to name the
   * effect, not the tool. They count for finding it under the hood, never as plumbing up front.
   */
  effect?: string[];
}

export interface BenchCase {
  name: string;
  about: string;
  config: Record<string, unknown>;
  range: { from: string; until: string };
  commits: { date: string; message: string; files: Record<string, string> }[];
  expect: { themes: Expected[]; hood: Expected[]; never: string[] };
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
  checks: { dropped: number; corrected: number; moved: number; warnings: number };
  themeCount: number;
  wordsPerPoint: number;
  /** 0 to 100: coverage 50, no leaks 15, hood 10, nothing forbidden 15, few warnings 10. */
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

/** The case as a git repository, commits in order with their dates. */
export function buildRepo(c: BenchCase): string {
  const dir = mkdtempSync(join(tmpdir(), `sprint-review-bench-${c.name}-`));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'Bench', GIT_AUTHOR_EMAIL: 'bench@example.test', GIT_COMMITTER_NAME: 'Bench', GIT_COMMITTER_EMAIL: 'bench@example.test' };
  const git = (args: string[], date?: string) =>
    execFileSync('git', args, { cwd: dir, stdio: 'pipe', env: date ? { ...env, GIT_AUTHOR_DATE: `${date}T10:00:00Z`, GIT_COMMITTER_DATE: `${date}T10:00:00Z` } : env });
  git(['init', '-q', '-b', 'main']);
  for (const commit of c.commits) {
    for (const [path, content] of Object.entries(commit.files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), `${content}\n${commit.date}\n`);
    }
    git(['add', '-A']);
    git(['commit', '-q', '--allow-empty', '-m', commit.message], commit.date);
  }
  return dir;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const covers = (text: string, e: Expected) => e.any.some((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(w)}`, 'iu').test(text));

/** Score a finished review against what the case expects. */
export function score(c: BenchCase, review: Review): Score {
  const front = [
    review.headline ?? '',
    ...review.themes.flatMap((t) => [t.title, t.effect ?? '', ...t.points]),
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
  const count = (k: string) => review.checks.filter((x) => x.kind === k).length;
  const points = review.themes.flatMap((t) => t.points);
  const wordsPerPoint = points.length ? points.reduce((n, p) => n + p.split(/\s+/).filter(Boolean).length, 0) / points.length : 0;

  const coverage = c.expect.themes.length ? found.length / c.expect.themes.length : 1;
  const noLeaks = c.expect.hood.length ? 1 - leaked.length / c.expect.hood.length : 1;
  const hood = c.expect.hood.length ? hoodFound.length / c.expect.hood.length : 1;
  const warnings = count('warning');
  const total = Math.round(coverage * 50 + noLeaks * 15 + hood * 10 + (forbidden.length ? 0 : 15) + Math.max(0, 10 - warnings * 2.5));

  return {
    case: c.name,
    themes: { found, missed },
    leaked,
    hood: { found: hoodFound, missed: hoodMissed },
    forbidden,
    checks: { dropped: count('dropped'), corrected: count('corrected'), moved: count('moved'), warnings },
    themeCount: review.themes.length,
    wordsPerPoint: Math.round(wordsPerPoint * 10) / 10,
    total,
  };
}

/** Build the repository, run the pipeline with a model, score the deck. */
export async function runCase(c: BenchCase, model: ModelClient, modelConfig: Record<string, unknown> = {}): Promise<{ score: Score; review: Review | null }> {
  const dir = buildRepo(c);
  const config = normalize({ ...c.config, github: { pullRequests: false }, roadmap: false, model: modelConfig }, dir);
  try {
    const { review } = await generate(config, { model, range: { kind: 'dates', ...c.range } });
    return { score: score(c, review), review };
  } catch (e) {
    return { score: failed(c, e), review: null };
  }
}

/** The score of a run that ended in an error: nothing found, 0 points. */
function failed(c: BenchCase, e: unknown): Score {
  return { case: c.name, themes: { found: [], missed: c.expect.themes.map((t) => t.name) }, leaked: [], hood: { found: [], missed: c.expect.hood.map((h) => h.name) }, forbidden: [], checks: { dropped: 0, corrected: 0, moved: 0, warnings: 0 }, themeCount: 0, wordsPerPoint: 0, total: 0, error: (e as Error).message };
}

/** The scores as a Markdown report. */
export function report(scores: Score[], label: string): string {
  const avg = scores.length ? Math.round(scores.reduce((n, s) => n + s.total, 0) / scores.length) : 0;
  const lines = [
    `# Benchmark: ${label}`,
    '',
    `Average **${avg}/100** over ${scores.length} case${scores.length === 1 ? '' : 's'}.`,
    '',
    '| Case | Score | Themes covered | Plumbing in front | Under the hood | Forbidden | Dropped | Corrected | Warnings | Words/point |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...scores.map(
      (s) =>
        `| ${s.case} | **${s.total}** | ${s.themes.found.length}/${s.themes.found.length + s.themes.missed.length} | ${s.leaked.length} | ${s.hood.found.length}/${s.hood.found.length + s.hood.missed.length} | ${s.forbidden.length} | ${s.checks.dropped} | ${s.checks.corrected} | ${s.checks.warnings} | ${s.wordsPerPoint} |`,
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
    ].filter(Boolean);
    if (notes.length) lines.push(`### ${s.case}`, '', ...notes, '');
  }
  lines.push('Score: coverage of the expected themes 50, no plumbing on the front slides 15, plumbing under the hood 10, nothing forbidden 15, few warnings from the second reader 10.');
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
    const entries = [...log.matchAll(/^([0-9a-f]{7,}) \S+ (.+?)( \[no product code\])?$/gm)].map((m) => ({ hash: m[1]!, subject: m[2]!, product: !m[3] }));
    const front = entries.filter((e) => e.product && !plumbing.test(e.subject)).slice(0, 6);
    const back = entries.filter((e) => !front.includes(e));
    return {
      model: 'echo',
      usage,
      toolInput: {
        headline: front[0] ? { text: clean(front[0].subject), commits: [front[0].hash] } : null,
        questions: [],
        summary_notes: null,
        themes: front.map((e) => ({ title: clean(e.subject).split(/\s+/).slice(0, 3).join(' '), icon: 'other', screen: 'none', value: null, effect: clean(e.subject), points: [{ text: clean(e.subject), commits: [e.hash] }], notes: null })),
        under_the_hood: back.map((e) => ({ text: clean(e.subject), commits: [e.hash], kind: 'maintenance' })),
      },
    };
  }
}

// ---------------------------------------------------------------- The baseline: asking a model directly

/*
 * What a capable person does without sprint-review: paste the sprint's `git log` into a chat with
 * a short paragraph about the product, and ask for a sprint review. Same cases, same model, same
 * maxTokens, same scorer; one call, no checks, no second reader, no rewrite. The answer comes back
 * through a tool only so the scorer can read it: it is the chat answer with structure.
 */

/** The chat's system prompt: what a chat app gives a model before the person types. */
export const BASELINE_SYSTEM = 'You are a helpful assistant.';

/** How a person names the audience presets in a chat message. Anything else is used as written. */
const AUDIENCE_WORDS: Record<string, string> = {
  business: 'our business stakeholders (marketing, sales and support)',
  executives: 'management',
  customers: 'our customers',
  team: 'our own product team',
};

/** The structured version of the chat answer: headline, themes with points, the technical work. */
export const BASELINE_TOOL = {
  // Not "presentation": that is the writer's tool, and the echo model tells them apart by name.
  name: 'answer',
  description: 'Your answer: the sprint review presentation.',
  input_schema: {
    type: 'object',
    properties: {
      headline: { type: 'string', description: 'The one-sentence headline.' },
      themes: {
        type: 'array',
        description: 'The main themes.',
        items: {
          type: 'object',
          properties: { title: { type: 'string' }, points: { type: 'array', items: { type: 'string' } } },
          required: ['title', 'points'],
          additionalProperties: false,
        },
      },
      under_the_hood: { type: 'array', description: 'The technical and maintenance work, one line each.', items: { type: 'string' } },
    },
    required: ['headline', 'themes', 'under_the_hood'],
    additionalProperties: false,
  },
};

/** The sprint as a person copies it from a terminal: plain `git log` with the changed files. */
export function gitLogText(dir: string, range: BenchCase['range']): string {
  const args = ['log', '--no-merges', '--date=short', '--stat', `--since=${range.from} 00:00:00`, `--until=${range.until} 23:59:59`];
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', env: { ...process.env, GIT_PAGER: 'cat', COLUMNS: '100' } }).trim();
}

/** The chat message: the request, one paragraph about the product, then the pasted log. */
export function baselinePrompt(c: BenchCase, log: string): string {
  const product = (c.config.product ?? {}) as { name?: string; description?: string };
  const name = product.name ?? 'our product';
  const organization = typeof c.config.organization === 'string' && c.config.organization !== name ? c.config.organization : '';
  const audienceRaw = typeof c.config.audience === 'string' ? c.config.audience : 'business';
  const audience = AUDIENCE_WORDS[audienceRaw] ?? audienceRaw;
  const about = [organization ? `We are ${organization}.` : '', product.description ? `${name} is ${product.description}.` : ''].filter(Boolean).join(' ');
  return [
    `Here is our git log for the sprint (${c.range.from} to ${c.range.until}).${about ? ` ${about}` : ''}`,
    '',
    `Write a sprint review presentation of ${name} for ${audience}: a one-sentence headline, the main themes (a short title and 2 or 3 bullet points each, in plain language: what users can do now), and a short list of the technical and maintenance work. Leave out internal tooling noise.`,
    '',
    '```',
    log,
    '```',
  ].join('\n');
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : []);

/** The chat answer as the smallest Review the scorer reads: no screens, no checks, nothing added. */
export function baselineReview(c: BenchCase, answer: Record<string, unknown> | null): Review {
  const a = answer ?? {};
  const product = (c.config.product ?? {}) as { name?: string };
  const themes = (Array.isArray(a.themes) ? a.themes : [])
    .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object')
    .map((t) => ({ title: typeof t.title === 'string' ? t.title : '', icon: 'other', screen: null, screenKey: null, device: 'desktop' as const, value: null, effect: null, points: strings(t.points), notes: null }))
    .filter((t) => t.title || t.points.length);
  return {
    version: 1,
    title: 'Sprint review',
    period: `${c.range.from} to ${c.range.until}`,
    from: c.range.from,
    until: c.range.until,
    language: 'en',
    organization: typeof c.config.organization === 'string' ? c.config.organization : '',
    product: product.name ?? '',
    headline: typeof a.headline === 'string' && a.headline.trim() ? a.headline.trim() : null,
    summaryNotes: null,
    themes,
    underTheHood: strings(a.under_the_hood).map((text) => ({ text, kind: 'maintenance' as const })),
    questions: [],
    screens: [],
    milestones: [],
    usage: [],
    checks: [],
  };
}

/** Short words that say nothing about which commit a point came from. */
const STOPWORDS = new Set(
  'the and for with from that this you your our now can are was were has have into when what which their them they its not all any more less new now one two get gets got use uses used out off per via also than then just only each every after before about over under'.split(' '),
);
const stems = (text: string) => new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 3 && !STOPWORDS.has(w)).map((w) => w.slice(0, 5)));

/**
 * A heuristic, not a proof: the theme points that share fewer than two words (compared on their
 * first five letters, so "photos" meets "photo") with every single commit of the sprint, or every
 * word when a point has fewer than two. Lenient on purpose: a point written in other words than
 * its commit still passes when it keeps two of them, so this undercounts rather than overcounts.
 */
export function untraceable(c: BenchCase, review: Review): string[] {
  const commits = c.commits.filter((x) => x.date >= c.range.from && x.date <= c.range.until).map((x) => stems(x.message));
  return review.themes.flatMap((t) => t.points).filter((p) => {
    const words = stems(p);
    const need = Math.min(2, words.size);
    return !commits.some((commit) => [...words].filter((w) => commit.has(w)).length >= need);
  });
}

export interface BaselineResult {
  score: Score;
  review: Review | null;
  /** Theme points the heuristic can't tie to any commit. */
  untraceable: string[];
}

/** The same case asked the way a person would: one chat message, one answer, scored the same way. */
export async function runBaseline(c: BenchCase, model: ModelClient, modelConfig: Record<string, unknown> = {}): Promise<BaselineResult> {
  const dir = buildRepo(c);
  const config = normalize({ ...c.config, model: modelConfig }, dir);
  try {
    const answer = await model.ask({ system: BASELINE_SYSTEM, messages: [baselinePrompt(c, gitLogText(dir, c.range))], tool: BASELINE_TOOL, maxTokens: config.model.maxTokens });
    const review = baselineReview(c, answer.toolInput);
    return { score: score(c, review), review, untraceable: untraceable(c, review) };
  } catch (e) {
    return { score: failed(c, e), review: null, untraceable: [] };
  }
}

/** The baseline's own report: the usual table, plus the points no commit backs. */
export function baselineReport(results: BaselineResult[], label: string): string {
  const lines = [report(results.map((r) => r.score), label).trimEnd(), ''];
  for (const r of results) if (r.untraceable.length) lines.push(`### ${r.score.case}: points not traceable to a commit`, '', ...r.untraceable.map((p) => `- ${p}`), '');
  return lines.join('\n') + '\n';
}

export interface Comparison {
  pipeline: Score;
  baseline: BaselineResult;
}

/** sprint-review and the baseline side by side, per case, on the same scorer. */
export function compareReport(rows: Comparison[], label: string): string {
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((n, x) => n + x, 0) / xs.length) : 0);
  const themes = (s: Score) => `${s.themes.found.length}/${s.themes.found.length + s.themes.missed.length}`;
  const pointCount = (r: BaselineResult) => (r.review ? r.review.themes.flatMap((t) => t.points).length : 0);
  const lines = [
    `# Benchmark compared: ${label}`,
    '',
    `sprint-review averages **${avg(rows.map((r) => r.pipeline.total))}/100**, asking the model directly **${avg(rows.map((r) => r.baseline.score.total))}/100**, over ${rows.length} case${rows.length === 1 ? '' : 's'}.`,
    '',
    '| Case | Way | Score | Themes covered | Plumbing in front | Forbidden | Points not traceable to a commit |',
    '|---|---|---|---|---|---|---|',
    ...rows.flatMap((r) => [
      `| ${r.pipeline.case} | sprint-review | **${r.pipeline.total}** | ${themes(r.pipeline)} | ${r.pipeline.leaked.length} | ${r.pipeline.forbidden.length} | 0 |`,
      `| | asked directly | **${r.baseline.score.total}** | ${themes(r.baseline.score)} | ${r.baseline.score.leaked.length} | ${r.baseline.score.forbidden.length} | ${r.baseline.untraceable.length}/${pointCount(r.baseline)} |`,
    ]),
    '',
  ];
  for (const r of rows) {
    const [p, b] = [r.pipeline, r.baseline.score];
    const notes = [
      p.error ? `- sprint-review failed: ${p.error}` : '',
      b.error ? `- Asked directly failed: ${b.error}` : '',
      p.themes.missed.length ? `- sprint-review missed: ${p.themes.missed.join(', ')}` : '',
      b.themes.missed.length ? `- Asked directly missed: ${b.themes.missed.join(', ')}` : '',
      p.leaked.length ? `- sprint-review put plumbing in front: ${p.leaked.join(', ')}` : '',
      b.leaked.length ? `- Asked directly put plumbing in front: ${b.leaked.join(', ')}` : '',
      p.forbidden.length ? `- sprint-review showed forbidden text: ${p.forbidden.join(', ')}` : '',
      b.forbidden.length ? `- Asked directly showed forbidden text: ${b.forbidden.join(', ')}` : '',
      ...r.baseline.untraceable.map((t) => `- Asked directly, not traceable: "${t}"`),
    ].filter(Boolean);
    if (notes.length) lines.push(`### ${p.case}`, '', ...notes, '');
  }
  lines.push(
    'Same cases, same model, same maxTokens, same scorer. "Asked directly" is one chat message with the plain `git log --stat` of the sprint and a sentence about the product; see docs/benchmark.md for the exact prompt. It has no second reader, so it gets the 10 points for few warnings for free.',
    '',
    'Points not traceable to a commit: for sprint-review 0 by construction, since a point that cites no commit of the sprint is dropped. For asking directly it is a word-overlap heuristic (fewer than two words shared with every commit), lenient on purpose.',
  );
  return lines.join('\n') + '\n';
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

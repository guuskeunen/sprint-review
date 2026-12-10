/**
 * The baseline of the benchmark: asking a model directly, the way a person does with a chat, and
 * the report that compares it with sprint-review. Exported again from bench.ts.
 */
import { execFileSync } from 'node:child_process';
import { normalize, type Config } from '../src/config.ts';
import type { ModelClient, ToolSpec } from '../src/ai/model.ts';
import { pointText, type Review } from '../src/types.ts';
import { pastedPullRequests } from './github.ts';
import { readFinal, type Read } from './reader.ts';
import { fitTable } from './slide-fit.ts';
import { directGot, whatYouGetTable, type WhatYouGet } from './what-you-get.ts';
import { buildRepo, caseCommits, failed, isFatal, readNotes, report, score, sprintHashes, stumbles, type BenchCase, type Score } from './bench.ts';

/*
 * What a capable person does without sprint-review: paste the sprint's `git log` into a chat with
 * a short paragraph about the product, and ask for a sprint review. Same cases, same model, same
 * maxTokens, same scorer; one call, no checks, no second reader, no rewrite. The answer comes back
 * through a tool only so the scorer can read it: it is the chat answer with structure.
 */

/** The chat's system prompt: what a chat app gives a model before the person types. */
export const BASELINE_SYSTEM = 'You are a helpful assistant.';

/** How a person names the audience presets in a chat message. Anything else is used as written. */
export const AUDIENCE_WORDS: Record<string, string> = {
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

/**
 * A pasted log cut to fit the input, the way a chat that truncates a long paste keeps its start:
 * whole commits from the top (the newest) as far as they fit in `max` characters, the rest left
 * out without a word. `shown` and `total` count the commits.
 */
export function cutLog(log: string, max: number): { log: string; shown: number; total: number } {
  const blocks = log.split(/\n(?=commit [0-9a-f]{40}$)/m);
  let out = '';
  let shown = 0;
  for (const block of blocks) {
    const next = out ? `${out}\n${block}` : block;
    if (next.length > max) break;
    out = next;
    shown++;
  }
  return { log: out.trimEnd(), shown, total: blocks.filter(Boolean).length };
}

/** What the person asks for, in the chat message: the presentation and its parts. */
export function baselineRequest(name: string, audience: string): string {
  return `Write a sprint review presentation of ${name} for ${audience}: a one-sentence headline, the main themes (a short title and 2 or 3 bullet points each, in plain language: what users can do now), and a short list of the technical and maintenance work. Leave out internal tooling noise.`;
}

/** The chat message: the request, one paragraph about the product, then the pasted log, and the pull requests when pasted too. */
export function baselinePrompt(c: BenchCase, log: string, pullRequests = '', request = baselineRequest): string {
  const product = (c.config.product ?? {}) as { name?: string; description?: string };
  const name = product.name ?? 'our product';
  const organization = typeof c.config.organization === 'string' && c.config.organization !== name ? c.config.organization : '';
  const audienceRaw = typeof c.config.audience === 'string' ? c.config.audience : 'business';
  const audience = AUDIENCE_WORDS[audienceRaw] ?? audienceRaw;
  const about = [organization ? `We are ${organization}.` : '', product.description ? `${name} is ${product.description}.` : ''].filter(Boolean).join(' ');
  return [
    `Here is our git log for the sprint (${c.range.from} to ${c.range.until})${pullRequests ? ', and below it our pull requests of the sprint' : ''}.${about ? ` ${about}` : ''}`,
    '',
    request(name, audience),
    '',
    '```',
    log,
    '```',
    ...(pullRequests ? ['', 'Pull requests:', '', '```', pullRequests, '```'] : []),
  ].join('\n');
}

export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim()) : []);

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
  const commits = caseCommits(c).filter((x) => !x.merge && x.date >= c.range.from && x.date <= c.range.until).map((x) => stems(x.message));
  return review.themes.flatMap((t) => t.points.map(pointText)).filter((p) => {
    const words = stems(p);
    const need = Math.min(2, words.size);
    return !commits.some((commit) => [...words].filter((w) => commit.has(w)).length >= need);
  });
}

/** The two ways of asking directly: the git log alone, or the log with the pull requests pasted under it. */
export type DirectWay = 'asked directly' | 'asked directly + PRs pasted';

export interface BaselineResult {
  way: DirectWay;
  score: Score;
  review: Review | null;
  /** Theme points the heuristic can't tie to any commit. */
  untraceable: string[];
  /** How many commits of the pasted log fit in the input, when it had to be cut. */
  cut?: { shown: number; total: number };
  got: WhatYouGet | null;
}

/**
 * The same case asked the way a person would: one chat message, one answer, scored the same way.
 * `pullRequests` pastes the case's pull requests under the log, as a diligent person would.
 */
export async function runBaseline(c: BenchCase, model: ModelClient, modelConfig: Record<string, unknown> = {}, options: { pullRequests?: boolean } = {}): Promise<BaselineResult> {
  const dir = buildRepo(c);
  const config = normalize({ ...c.config, model: modelConfig }, dir);
  const way: DirectWay = options.pullRequests ? 'asked directly + PRs pasted' : 'asked directly';
  const pasted = options.pullRequests ? pastedPullRequests(c) : '';
  // The same input budget sprint-review reads within: what doesn't fit is cut, as a chat would.
  const room = config.model.maxInputChars - baselinePrompt(c, '', pasted).length;
  const fitted = cutLog(gitLogText(dir, c.range), room);
  const cut = fitted.shown < fitted.total ? { shown: fitted.shown, total: fitted.total } : undefined;
  try {
    const { review, read } = await askDirectly(c, model, config, fitted.log, pasted);
    return { way, score: score(c, review, read), review, untraceable: untraceable(c, review), ...(cut ? { cut } : {}), got: directGot(c, review, sprintHashes(dir, c.range), way) };
  } catch (e) {
    if (isFatal(e)) throw e;
    return { way, score: failed(c, e), review: null, untraceable: [], ...(cut ? { cut } : {}), got: null };
  }
}

/** How the direct ask asks and reads its answer: the request in the chat message, the structure of the answer and how it becomes a Review. */
export interface DirectAsk {
  request: (name: string, audience: string) => string;
  tool: ToolSpec;
  review: (c: BenchCase, answer: Record<string, unknown> | null) => Review;
}

/** The ask of `--compare`: the request above, word for word. */
export const PLAIN_ASK: DirectAsk = { request: baselineRequest, tool: BASELINE_TOOL, review: baselineReview };

/**
 * One chat message, one answer, and then the same second reader sprint-review's slides get, on
 * the answer as it came back: nothing is rewritten. `log` is the pasted log, already cut to fit.
 */
export async function askDirectly(c: BenchCase, model: ModelClient, config: Config, log: string, pasted = '', how: DirectAsk = PLAIN_ASK): Promise<{ review: Review; read: Read }> {
  const answer = await model.ask({ system: BASELINE_SYSTEM, messages: [baselinePrompt(c, log, pasted, how.request)], tool: how.tool, maxTokens: config.model.maxTokens });
  const review = how.review(c, answer.toolInput);
  return { review, read: await readFinal(model, config, review) };
}

/** The baseline's own report: the usual table, plus the points no commit backs. */
export function baselineReport(results: BaselineResult[], label: string): string {
  const lines = [report(results.map((r) => ({ ...r.score, case: r.way === 'asked directly' ? r.score.case : `${r.score.case} (PRs pasted)` })), label).trimEnd(), ''];
  for (const r of results) if (r.untraceable.length) lines.push(`### ${r.score.case}, ${r.way}: points not traceable to a commit`, '', ...r.untraceable.map((p) => `- ${p}`), '');
  for (const r of results) if (r.cut) lines.push(`- ${r.score.case}: the pasted log was cut after ${r.cut.shown} of ${r.cut.total} commits to fit the input.`);
  return lines.join('\n') + '\n';
}

export interface Comparison {
  pipeline: Score;
  /** What sprint-review delivered besides the words. */
  got: WhatYouGet | null;
  baseline: BaselineResult;
  /** The same ask with the pull requests pasted under the log, for a case that has pull requests. */
  pasted?: BaselineResult;
}

/**
 * sprint-review and the baseline side by side, per case: the words on the same scorer, then what
 * each way delivers besides the words. Two separate tables, never one combined number.
 */
export function compareReport(rows: Comparison[], label: string): string {
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((n, x) => n + x, 0) / xs.length) : 0);
  const themes = (s: Score) => `${s.themes.found.length}/${s.themes.found.length + s.themes.missed.length}`;
  const pointCount = (r: BaselineResult) => (r.review ? r.review.themes.flatMap((t) => t.points.map(pointText)).length : 0);
  const direct = (r: BaselineResult) => `| | ${r.way} | **${r.score.total}** | ${themes(r.score)} | ${r.score.leaked.length} | ${r.score.forbidden.length} | ${r.score.invented.length} | ${stumbles(r.score)} | ${r.untraceable.length}/${pointCount(r)} |`;
  const pasted = rows.flatMap((r) => (r.pasted ? [r.pasted] : []));
  const lines = [
    `# Benchmark compared: ${label}`,
    '',
    `sprint-review averages **${avg(rows.map((r) => r.pipeline.total))}/100**, asking the model directly **${avg(rows.map((r) => r.baseline.score.total))}/100**, over ${rows.length} case${rows.length === 1 ? '' : 's'}.${pasted.length ? ` On the ${pasted.length} case${pasted.length === 1 ? '' : 's'} with pull requests, sprint-review averages **${avg(rows.filter((r) => r.pasted).map((r) => r.pipeline.total))}/100** and asking directly with the pull requests pasted **${avg(pasted.map((r) => r.score.total))}/100**.` : ''}`,
    '',
    '## The words',
    '',
    '| Case | Way | Score | Themes covered | Plumbing in front | Forbidden | Invented numbers | Reader stumbles | Points not traceable to a commit |',
    '|---|---|---|---|---|---|---|---|---|',
    ...rows.flatMap((r) => [
      `| ${r.pipeline.case} | sprint-review | **${r.pipeline.total}** | ${themes(r.pipeline)} | ${r.pipeline.leaked.length} | ${r.pipeline.forbidden.length} | ${r.pipeline.invented.length} | ${stumbles(r.pipeline)} | 0 |`,
      direct(r.baseline),
      ...(r.pasted ? [direct(r.pasted)] : []),
    ]),
    '',
  ];
  for (const r of rows) {
    const p = r.pipeline;
    const ways: [string, Score, BaselineResult | null][] = [['sprint-review', p, null], ['Asked directly', r.baseline.score, r.baseline], ...(r.pasted ? [['Asked directly + PRs pasted', r.pasted.score, r.pasted] as [string, Score, BaselineResult]] : [])];
    const notes = ways.flatMap(([way, s, b]) => [
      s.error ? `- ${way} failed: ${s.error}` : '',
      s.themes.missed.length ? `- ${way} missed: ${s.themes.missed.join(', ')}` : '',
      s.leaked.length ? `- ${way} put plumbing in front: ${s.leaked.join(', ')}` : '',
      s.forbidden.length ? `- ${way} showed forbidden text: ${s.forbidden.join(', ')}` : '',
      s.invented.length ? `- ${way} showed invented numbers: ${s.invented.join(', ')}` : '',
      ...readNotes(`${way}: the reader`, s.read),
      ...(b?.untraceable ?? []).map((t) => `- ${way}, not traceable: "${t}"`),
      b?.cut ? `- ${way}: the pasted log was cut after ${b.cut.shown} of ${b.cut.total} commits to fit the input` : '',
    ]).filter(Boolean);
    if (notes.length) lines.push(`### ${p.case}`, '', ...notes, '');
  }
  lines.push(
    'Same cases, same model, same maxTokens, same scorer. "Asked directly" is one chat message with the plain `git log --stat` of the sprint and a sentence about the product; "+ PRs pasted" adds the titles and descriptions of the pull requests under it. See docs/benchmark.md for the exact prompt. Reader stumbles: the same second reader (sprint-review\'s own, the same prompt) reads every way\'s final slides, after sprint-review\'s rewrite and on the direct answer as it came back; each line it gets stuck on costs 2.5 of the 10 points for a clear read.',
    '',
    'Points not traceable to a commit: for sprint-review 0 by construction, since a point that cites no commit of the sprint is dropped. For asking directly it is a word-overlap heuristic (fewer than two words shared with every commit), lenient on purpose.',
    '',
    fitTable(rows),
    '',
    whatYouGetTable(rows),
  );
  return lines.join('\n') + '\n';
}

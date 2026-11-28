/**
 * The blind judge on real repositories. Two weeks of a real public repository are read once
 * through sprint-review's own GitHub reader, without a clone, and both ways get the same commits:
 * sprint-review runs its real pipeline on them, and the direct ask gets them pasted as a git log.
 * Then the same model (or another, with --judge-provider and --judge-model), told it is an
 * independent reviewer, gets the evidence and the two decks as plain text, labeled only "Deck A"
 * and "Deck B", and says which it would present, which points the evidence does not support, and
 * how clear and complete each deck is. It is asked twice with the decks swapped, and a way wins
 * only when it wins both times. The setups it is asked in are in judge-prompts.ts, the cost
 * estimate in judge-cost.ts, the report in judge-report.ts and a whole run in judge-run.ts.
 */
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize, type Config, type ModelConfig } from '../src/config.ts';
import { generate } from '../src/review/generate.ts';
import { readSprint, withContext } from '../src/review/sprint.ts';
import { githubToken } from '../src/git/github.ts';
import { clipText, commitLog, PR_BODY_CHARS } from '../src/ai/prompt.ts';
import type { ModelClient } from '../src/ai/model.ts';
import type { Commit, Review } from '../src/types.ts';
import { askDirectly, baselinePrompt, cutLog, isFatal, PLAIN_ASK, type BenchCase, type DirectAsk, type DirectWay } from './bench.ts';
import { budgetAsk, deckText, JUDGE_SYSTEM, parseRemember, parseVerdict, SETUP_NAMES, SETUPS, type DeckVerdict, type SetupName } from './judge-prompts.ts';
import { readFinal, type Read } from './reader.ts';
import { slideFit, type SlideFit } from './slide-fit.ts';

// ---------------------------------------------------------------- The real cases

export interface RealCase {
  name: string;
  about: string;
  /** https://github.com/owner/name, read through the GitHub API. */
  repo: string;
  /** The two weeks, read on `at`: the newest commit of the default branch on `until`, so later pushes change nothing. */
  range: { from: string; until: string; at: string };
  /** What the range held when it was pinned: the commits read, the newest and the oldest. A run says when it reads something else. */
  pinned: { commits: number; newest: string; oldest: string };
  /** The case's own config: product, productPaths, audience. The settings both ways share are added by realConfig. */
  config: Record<string, unknown>;
}

const REAL = join(dirname(fileURLToPath(import.meta.url)), 'real');

export function loadRealCases(names: string[] = []): RealCase[] {
  const all = readdirSync(REAL)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(REAL, f), 'utf8')) as RealCase);
  return names.length ? all.filter((c) => names.includes(c.name)) : all;
}

/**
 * The config a real case runs with. Pull requests on, so sprint-review reads them as it would on
 * this repository; issues, releases, the changelog, the roadmap and screenshots off, so what
 * sprint-review reads is exactly the commits and pull requests the judge gets as evidence.
 */
export function realConfig(rc: RealCase, modelConfig: Record<string, unknown> = {}): Config {
  return normalize(
    { ...rc.config, repo: rc.repo, github: { pullRequests: true, releases: false }, issues: false, changelog: false, roadmap: false, feedback: false, screenshots: false, model: modelConfig },
    mkdtempSync(join(tmpdir(), `sprint-review-judge-${rc.name}-`)),
  );
}

/** The real case in the shape the direct ask reads: its product, audience and dates. */
export function asCase(rc: RealCase): BenchCase {
  return { name: rc.name, about: rc.about, config: rc.config, range: { from: rc.range.from, until: rc.range.until }, commits: [], expect: { themes: [], hood: [], never: [] } };
}

/**
 * A fetch that answers every GET it has answered before from memory: sprint-review's run and the
 * reading for the direct ask see the very same GitHub answers, and GitHub is asked once.
 */
export function remembering(base: typeof fetch): typeof fetch {
  const seen = new Map<string, Promise<{ status: number; headers: [string, string][]; body: ArrayBuffer }>>();
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (method !== 'GET') return base(input, init);
    const accept = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).get('accept') ?? '';
    const key = `${url}\n${accept}`;
    if (!seen.has(key)) {
      seen.set(key, base(input, init).then(async (r) => ({ status: r.status, headers: [...r.headers.entries()], body: await r.arrayBuffer() })));
    }
    try {
      const r = await seen.get(key)!;
      return new Response(r.status === 204 || r.status === 304 ? null : r.body.slice(0), { status: r.status, headers: r.headers });
    } catch (e) {
      seen.delete(key);
      throw e;
    }
  }) as typeof fetch;
}

// ---------------------------------------------------------------- The input, read once

/** The commits as `git log --no-merges --date=short --stat` prints them, from what the GitHub reader read: file names, no line counts. */
export function logOf(commits: Commit[], fullHash: (hash: string) => string): string {
  return commits
    .map((c) => {
      const message = [c.subject, ...(c.body ? ['', ...c.body.split('\n')] : [])].map((l) => (l ? `    ${l}` : '')).join('\n');
      const files = c.files.length ? `\n\n${c.files.map((f) => ` ${f}`).join('\n')}\n ${c.files.length} file${c.files.length === 1 ? '' : 's'} changed` : '';
      return `commit ${fullHash(c.hash)}\nDate:   ${c.date}\n\n${message}${files}`;
    })
    .join('\n\n');
}

/** The pull requests the commits came with, once each, as GitHub shows them: number, title, description (clipped at PR_BODY_CHARS, as sprint-review's writer reads it). */
export function pullRequestsOf(commits: Commit[]): string {
  const seen = new Map<number, NonNullable<Commit['pullRequest']>>();
  for (const c of commits) if (c.pullRequest && !seen.has(c.pullRequest.number)) seen.set(c.pullRequest.number, c.pullRequest);
  return [...seen.values()].map((p) => `#${p.number} ${p.title}${clipText(p.body, PR_BODY_CHARS) ? `\n\n${clipText(p.body, PR_BODY_CHARS)}` : ''}`).join('\n\n---\n\n');
}

export interface Prepared {
  rc: RealCase;
  config: Config;
  fetch: typeof fetch;
  range: { kind: 'dates'; from: string; until: string; at: string };
  commits: Commit[];
  /** The pasted log, whole. */
  log: string;
  /** The pull requests, as pasted: empty when the commits came with none. */
  prs: string;
  /** sprint-review's own commit log, for the cost estimate. */
  writerLog: string;
  /** What the range read differs from what was pinned: said in the report. */
  drift: string | null;
  fullHashes: string[];
}

/** Read the sprint once, with pull requests, through sprint-review's GitHub reader. Only GitHub is asked, no model. */
export async function prepare(rc: RealCase, modelConfig: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<Prepared> {
  const config = realConfig(rc, modelConfig);
  const cached = remembering(fetchImpl);
  const range = { kind: 'dates' as const, ...rc.range };
  const sprint = await readSprint(config, range, { token: githubToken(), fetch: cached });
  const commits = await withContext(sprint, config, cached, () => {});
  const full = await Promise.all(commits.map((c) => sprint.history.fullHash(c.hash)));
  const byShort = new Map(commits.map((c, i) => [c.hash, full[i]!]));
  const drift =
    commits.length !== rc.pinned.commits || full[0] !== rc.pinned.newest || full.at(-1) !== rc.pinned.oldest
      ? `read ${commits.length} commits (${full[0]?.slice(0, 7) ?? 'none'} to ${full.at(-1)?.slice(0, 7) ?? 'none'}), pinned ${rc.pinned.commits} (${rc.pinned.newest.slice(0, 7)} to ${rc.pinned.oldest.slice(0, 7)})`
      : null;
  return { rc, config, fetch: cached, range, commits, log: logOf(commits, (h) => byShort.get(h) ?? h), prs: pullRequestsOf(commits), writerLog: commitLog(commits), drift, fullHashes: full };
}

// ---------------------------------------------------------------- The judge

/** The direct ask of the `budget` setup: told sprint-review's limits, with the pull requests pasted when `--prs` pastes them. */
export type BudgetWay = 'asked directly, same budget' | 'asked directly + PRs pasted, same budget';
/** What sprint-review is judged against. */
export type OtherWay = DirectWay | BudgetWay;
export type JudgedWay = 'sprint-review' | OtherWay;

/** The judge and its settings: the writer's own model, or another one (`--judge-provider`, `--judge-model`). */
export interface Judge {
  model: ModelClient;
  config: ModelConfig;
}

/** One order of asking: which way is Deck A, and what the judge said, mapped back to the ways. */
export interface OrderVerdict {
  a: JudgedWay;
  b: JudgedWay;
  /** The way the judge preferred, 'tie', or null when it gave no answer. */
  preferred: JudgedWay | 'tie' | null;
  why: string;
  byWay: Partial<Record<JudgedWay, DeckVerdict>>;
  /** In the `meeting` setup: the way a stakeholder would better remember, 'tie', or null when it gave no answer. */
  remembered?: JudgedWay | 'tie' | null;
  rememberWhy?: string;
  error?: string;
}

/** Ask the judge once, with `a` as Deck A and `b` as Deck B, in one setup. */
export async function judgeOnce(model: ModelClient, config: Config, rc: RealCase, evidence: { log: string; prs: string }, decks: Partial<Record<JudgedWay, Review>>, a: JudgedWay, b: JudgedWay, setup: SetupName = 'list'): Promise<OrderVerdict> {
  const s = SETUPS[setup];
  const none = (error: string): OrderVerdict => ({ a, b, preferred: null, why: '', byWay: {}, ...(s.remember ? { remembered: null } : {}), error });
  try {
    const answer = await model.ask({ system: JUDGE_SYSTEM, messages: [s.prompt(rc, evidence, deckText(decks[a]!), deckText(decks[b]!))], tool: s.tool, maxTokens: config.model.maxTokens });
    const v = parseVerdict(answer.toolInput);
    if (!v) return none('no usable answer');
    const way = (x: 'A' | 'B' | 'tie') => (x === 'tie' ? 'tie' : x === 'A' ? a : b);
    const r = s.remember ? parseRemember(answer.toolInput) : null;
    return { a, b, preferred: way(v.prefer), why: v.why, byWay: { [a]: v.a, [b]: v.b }, ...(s.remember ? { remembered: r ? way(r.remember) : null, rememberWhy: r?.why ?? '' } : {}) };
  } catch (e) {
    if (isFatal(e)) throw e;
    return none((e as Error).message.split('\n')[0]!);
  }
}

/** sprint-review against one other way in one setup, both orders. */
export interface Pair {
  setup: SetupName;
  other: OtherWay;
  orders: OrderVerdict[];
  /** For sprint-review: a win or a loss needs both orders; anything else is a tie. */
  outcome: 'win' | 'tie' | 'loss';
  /** In the `meeting` setup: the same rule for the deck a stakeholder would better remember. */
  remembered?: 'win' | 'tie' | 'loss';
}

/** sprint-review against one other way: first as Deck A, then with the decks swapped. */
export async function judgeBoth(model: ModelClient, config: Config, rc: RealCase, evidence: { log: string; prs: string }, decks: Partial<Record<JudgedWay, Review>>, other: OtherWay, setup: SetupName = 'list'): Promise<Pair> {
  const orders = [await judgeOnce(model, config, rc, evidence, decks, 'sprint-review', other, setup), await judgeOnce(model, config, rc, evidence, decks, other, 'sprint-review', setup)];
  return { setup, other, orders, outcome: outcomeOf(orders), ...(SETUPS[setup].remember ? { remembered: outcomeOf(orders.map((o) => ({ ...o, preferred: o.remembered ?? null }))) } : {}) };
}

/** A win needs both orders: the same way preferred with the decks as A/B and as B/A. A split, a tie or a missing answer is a tie. */
export function outcomeOf(orders: OrderVerdict[]): Pair['outcome'] {
  if (orders.length < 2) return 'tie';
  if (orders.every((o) => o.preferred === 'sprint-review')) return 'win';
  if (orders.every((o) => o.preferred !== null && o.preferred !== 'tie' && o.preferred !== 'sprint-review')) return 'loss';
  return 'tie';
}

/** One way's numbers from the judge over both orders: unsupported lines per answer, and the mean ratings. */
export function judgedOf(orders: OrderVerdict[], way: JudgedWay): { unsupported: number | null; quoted: string[]; clarity: number | null; coverage: number | null } {
  const got = orders.map((o) => o.byWay[way]).filter((d): d is DeckVerdict => !!d);
  const mean = (xs: (number | null)[]) => {
    const ok = xs.filter((x): x is number => x !== null);
    return ok.length ? Math.round((ok.reduce((n, x) => n + x, 0) / ok.length) * 10) / 10 : null;
  };
  return {
    unsupported: got.length ? mean(got.map((d) => d.unsupported.length)) : null,
    quoted: [...new Set(got.flatMap((d) => d.unsupported))],
    clarity: mean(got.map((d) => d.clarity)),
    coverage: mean(got.map((d) => d.coverage)),
  };
}

// ---------------------------------------------------------------- A run

export interface JudgeResult {
  rc: RealCase;
  commits: number;
  prs: number;
  drift: string | null;
  fullHashes: string[];
  /** Each way's deck, its fit and what the same second reader got stuck on. */
  ways: Partial<Record<JudgedWay, { review: Review; fit: SlideFit; read: Read }>>;
  pairs: Pair[];
  cut?: { shown: number; total: number };
  error?: string;
}

export interface JudgeOptions {
  /** Also against asking directly with the pull requests pasted; in `budget`, the budget ask gets them pasted. */
  prs?: boolean;
  /** The setups to judge in; all three when not given. */
  setups?: SetupName[];
  /** Another model as the judge; the writer's own when not given. */
  judge?: Judge;
}

/** The direct ways a run asks: the plain ones for `list` and `meeting`, and the budget one for `budget`. */
export function waysOf(p: Prepared, options: Pick<JudgeOptions, 'prs' | 'setups'>): { plain: DirectWay[]; budget: BudgetWay | null } {
  const setups = options.setups ?? [...SETUP_NAMES];
  const pasted = !!(options.prs && p.prs);
  const plain: DirectWay[] = setups.includes('list') || setups.includes('meeting') ? ['asked directly', ...(pasted ? ['asked directly + PRs pasted' as const] : [])] : [];
  return { plain, budget: setups.includes('budget') ? (pasted ? 'asked directly + PRs pasted, same budget' : 'asked directly, same budget') : null };
}

/** Both ways on one real repository, then the judge in both orders for each pair of each setup. */
export async function judgeCase(p: Prepared, model: ModelClient, options: JudgeOptions = {}): Promise<JudgeResult> {
  const c = asCase(p.rc);
  const setups = options.setups ?? [...SETUP_NAMES];
  const result: JudgeResult = { rc: p.rc, commits: p.commits.length, prs: p.prs ? p.prs.split('\n\n---\n\n').length : 0, drift: p.drift, fullHashes: p.fullHashes, ways: {}, pairs: [] };
  try {
    // sprint-review: the real pipeline on the same GitHub answers, no screenshots. One deck for every setup.
    const { review } = await generate(p.config, { model, range: p.range, fetch: p.fetch });
    result.ways['sprint-review'] = { review, fit: slideFit(review), read: await readFinal(model, p.config, review) };
    const { plain, budget } = waysOf(p, options);
    const asks: { way: OtherWay; pasted: string; how: DirectAsk }[] = [
      ...plain.map((way) => ({ way, pasted: way === 'asked directly + PRs pasted' ? p.prs : '', how: PLAIN_ASK })),
      ...(budget ? [{ way: budget, pasted: budget === 'asked directly + PRs pasted, same budget' ? p.prs : '', how: budgetAsk(p.config) }] : []),
    ];
    for (const { way, pasted, how } of asks) {
      const fitted = cutLog(p.log, p.config.model.maxInputChars - baselinePrompt(c, '', pasted, how.request).length);
      if (fitted.shown < fitted.total) result.cut = { shown: fitted.shown, total: fitted.total };
      const direct = await askDirectly(c, model, p.config, fitted.log, pasted, how);
      result.ways[way] = { review: direct.review, fit: slideFit(direct.review), read: direct.read };
    }
    const decks = Object.fromEntries(Object.entries(result.ways).map(([w, x]) => [w, x!.review])) as Partial<Record<JudgedWay, Review>>;
    const evidence = { log: p.log, prs: p.prs };
    const judge = options.judge ?? { model, config: p.config.model };
    const judgeConfig = { ...p.config, model: judge.config };
    for (const setup of setups) {
      for (const other of setup === 'budget' ? [budget!] : plain) result.pairs.push(await judgeBoth(judge.model, judgeConfig, p.rc, evidence, decks, other, setup));
    }
  } catch (e) {
    if (isFatal(e)) throw e;
    result.error = (e as Error).message.split('\n')[0];
  }
  return result;
}

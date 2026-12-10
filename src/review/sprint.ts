import type { Config } from '../config.ts';
import type { Commit } from '../types.ts';
import { GitError, History, touchesProduct, type Range, type RepoHistory } from '../git/history.ts';
import { withWorkflowChanges } from '../git/n8n.ts';
import { openHistory } from '../git/remote.ts';
import { githubRepo, githubToken, wantsGithub, withPullRequests } from '../git/github.ts';
import { withIssues } from '../issues/issues.ts';

/** One repository of the review, with the settings its commits are read with. */
export interface Source {
  /** The name its commits carry in the log; null when the review reads one repository. */
  name: string | null;
  history: RepoHistory;
  range: Range;
  productPaths: string[];
  ignore: string[];
  onlyPaths: string[];
}

/** The commits of a sprint, from one repository or several. */
export interface Sprint {
  /** The first repository: the roadmap, the feedback file and the screenshots in git come from it. */
  history: RepoHistory;
  /** The range as read on the first repository. */
  range: Range;
  sources: Source[];
  /** Newest first; with several repositories, each commit carries its repository's name. */
  commits: Commit[];
  /** Work of the sprint on another branch that the checkout lacks (see missedWork). */
  missed: string | null;
  /** limits.commits cut the sprint short: its first days are missing. */
  truncated: boolean;
}

export interface SprintOptions {
  token?: string | null;
  fetch?: typeof fetch;
  /** Called with a line for each step, as generate's onStep. */
  onStep?: (message: string) => void;
}

/** A date range read on the configured branch (its origin/ copy when fetched), unless the range names its own. */
export function onBranch(range: Range, config: Config, history: History): Range {
  if (range.kind !== 'dates' || range.at || !config.sprint.branch) return range;
  const branch = config.sprint.branch;
  return { ...range, at: history.exists(`origin/${branch}`) ? `origin/${branch}` : branch };
}

/**
 * Work of the sprint on a main branch that what is read lacks: a feature branch behind develop.
 * Only when no branch was chosen; null when nothing is missing.
 */
export function missedWork(range: Range, config: Config, history: History): string | null {
  if (range.kind !== 'dates' || range.at || config.sprint.branch) return null;
  // The branch that misses most; on a tie, the one with the most work of the sprint (develop ahead of main).
  let most: { ref: string; n: number; all: number } | null = null;
  for (const ref of new Set([history.remoteDefault(), 'origin/develop', 'origin/development'])) {
    const n = ref ? history.missingFrom(range, ref) : null;
    if (!ref || !n) continue;
    const all = history.countIn(range, ref);
    if (!most || n > most.n || (n === most.n && all > most.all)) most = { ref, n, all };
  }
  return most ? `${most.n} commit${most.n === 1 ? '' : 's'} of this sprint on ${most.ref} ${most.n === 1 ? 'is' : 'are'} not in what is checked out. Pass --to ${most.ref}, or set sprint.branch in the config.` : null;
}

/** The repositories a config reads: repo alone, or each of repos with its own name and settings. */
export function sourcesOf(config: Config, asked: Range, options: SprintOptions = {}): Source[] {
  const list = config.repos.length ? config.repos : [{ repo: config.repo, name: null, productPaths: config.productPaths, ignore: config.ignore, onlyPaths: config.onlyPaths }];
  if (list.length > 1 && asked.kind === 'refs') throw new GitError('A range of tags (--from, --to) works on one repository: tags differ per repository. With repos, review a range of dates.');
  return list.map((r) => {
    const history = openHistory(r.repo, options.token ?? null, options.fetch);
    const range = history instanceof History ? onBranch(asked, config, history) : remoteBranch(asked, config);
    return { name: list.length > 1 ? r.name : null, history, range, productPaths: r.productPaths, ignore: r.ignore, onlyPaths: r.onlyPaths };
  });
}

/** On GitHub a date range is read on sprint.branch, or on the repository's default branch. */
function remoteBranch(range: Range, config: Config): Range {
  return range.kind === 'dates' && !range.at && config.sprint.branch ? { ...range, at: config.sprint.branch } : range;
}

/**
 * Reads the commits of the sprint from every repository and merges them, newest first. With
 * several repositories limits.commits is shared fairly: each gets an equal part, and what one
 * doesn't need goes to the others.
 */
export async function readSprint(config: Config, asked: Range, options: SprintOptions = {}): Promise<Sprint> {
  const sources = sourcesOf(config, asked, options);
  const max = config.limits.commits;
  const missing: string[] = [];
  for (const s of sources) {
    await s.history.assertUsable(s.range);
    const missed = s.history instanceof History ? missedWork(s.range, config, s.history) : null;
    if (missed) missing.push(s.name ? `${s.name}: ${missed}` : missed);
  }
  const step = options.onStep ?? (() => {});
  for (const m of missing) step(m);
  step(sources.some((s) => s.history.remote) ? 'Reading the git history through the GitHub API' : 'Reading the git history');
  const lists: Commit[][] = [];
  for (const s of sources) {
    // onlyPaths works as productPaths does: a commit whose files aren't known is kept.
    const read = (await s.history.commits(s.range, s.productPaths, s.ignore, max, config.nonProductTypes)).filter((c) => touchesProduct(c.files, s.onlyPaths));
    // Before the limit is shared: a commit that only moved workflow nodes is left out, and that is no cut.
    if (config.n8n.workflows.length && read.length) step(`Reading what changed in the n8n workflows${s.name ? ` of ${s.name}` : ''}`);
    const commits = await withWorkflowChanges(read, config.n8n.workflows, s.history);
    lists.push(s.name ? commits.map((c) => ({ ...c, repo: s.name! })) : commits);
  }
  const kept = fairShare(lists, max);
  const sourceOf = new Map(kept.flatMap((l, i) => l.map((c) => [c, sources[i]!] as const)));
  const commits = sources.length > 1 ? await uniqueHashes(mergeNewestFirst(kept), (c) => sourceOf.get(c)!.history.fullHash(c.hash)) : kept[0]!;
  const read = lists.reduce((n, l) => n + l.length, 0);
  return {
    history: sources[0]!.history,
    range: sources[0]!.range,
    sources,
    commits,
    missed: missing.length ? missing.join(' ') : null,
    truncated: commits.length < read || lists.some((l) => l.length >= max),
  };
}

/** Each list's newest commits, together at most max: an equal share each, and what one leaves goes to the others. */
export function fairShare(lists: Commit[][], max: number): Commit[][] {
  const take = lists.map(() => 0);
  let left = max;
  let open = lists.map((_, i) => i).filter((i) => lists[i]!.length > 0);
  while (left > 0 && open.length) {
    const share = Math.max(1, Math.floor(left / open.length));
    for (const i of open) {
      const add = Math.min(share, lists[i]!.length - take[i]!, left);
      take[i]! += add;
      left -= add;
    }
    open = open.filter((i) => take[i]! < lists[i]!.length);
  }
  return lists.map((l, i) => l.slice(0, take[i]));
}

/** Lists that are each newest first, merged newest first; each keeps its own order, and on the same day the first list goes first. */
export function mergeNewestFirst(lists: Commit[][]): Commit[] {
  const at = lists.map(() => 0);
  const out: Commit[] = [];
  for (;;) {
    let pick = -1;
    for (let i = 0; i < lists.length; i++) {
      const c = lists[i]![at[i]!];
      if (c && (pick === -1 || c.date > lists[pick]![at[pick]!]!.date)) pick = i;
    }
    if (pick === -1) return out;
    out.push(lists[pick]![at[pick]!++]!);
  }
}

/**
 * The writer names commits by hash, matching a prefix of seven. Two repositories can have commits
 * whose short hashes start the same: those get longer hashes, long enough to tell them apart.
 */
export async function uniqueHashes(commits: Commit[], fullOf: (c: Commit) => string | Promise<string>): Promise<Commit[]> {
  const groups = new Map<string, Commit[]>();
  for (const c of commits) groups.set(c.hash.slice(0, 7), [...(groups.get(c.hash.slice(0, 7)) ?? []), c]);
  const longer = new Map<Commit, string>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const full = await Promise.all(group.map(fullOf));
    let n = 8;
    while (n < 40 && new Set(full.map((h) => h.slice(0, n))).size < full.length) n++;
    group.forEach((c, i) => longer.set(c, full[i]!.slice(0, n)));
  }
  return commits.map((c) => (longer.has(c) ? { ...c, hash: longer.get(c)! } : c));
}

/** Said when github.pullRequests is auto, the repository is on GitHub and there is no token. */
export const PRS_SKIPPED = 'Pull requests skipped: no GITHUB_TOKEN or GH_TOKEN, so the writer sees commit messages only';

/**
 * The commits with the pull requests and issues they came with, when those are on, per
 * repository: a GitHub URL names its own repository; a checkout takes github.repo or
 * GITHUB_REPOSITORY when it is the only (or the first) one, else its origin remote. A bare #12
 * is an issue of the commit's own repository. Never fails a run.
 */
export async function withContext(sprint: Sprint, config: Config, fetchImpl: typeof fetch, step: (m: string) => void, env = process.env): Promise<Commit[]> {
  const token = githubToken(env);
  const wantPrs = wantsGithub(config.github.pullRequests, token);
  const wantIssues = wantsGithub(config.issues.github, token);
  const repos = sprint.sources.map((s, i) => (config.github.pullRequests !== 'off' || wantIssues ? githubRepo(s.history, i === 0 ? config.github.repo : null, i === 0 ? env : {}) : null));
  // Skipped without a word, a sprint whose reasons live in the PR descriptions makes a weak deck.
  if (config.github.pullRequests === 'auto' && !token && repos.some(Boolean)) step(PRS_SKIPPED);
  let commits = sprint.commits;
  for (const [i, s] of sprint.sources.entries()) {
    const repo = repos[i];
    if (!repo || !wantPrs) continue;
    step(`Reading pull requests from ${repo}`);
    const own = commits.filter((c) => (c.repo ?? null) === s.name);
    const withPrs = await withPullRequests(own, repo, token, fetchImpl);
    const replaced = new Map(own.map((c, j) => [c, withPrs.commits[j]!]));
    commits = commits.map((c) => replaced.get(c) ?? c);
    step(`${withPrs.found} pull request${withPrs.found === 1 ? '' : 's'} found`);
  }
  if (config.issues.max === 0) return commits;
  const repoOf = (c: Commit) => (wantIssues ? (repos[sprint.sources.findIndex((s) => s.name === (c.repo ?? null))] ?? null) : null);
  const read = await withIssues(commits, config.issues, { githubRepo: wantIssues ? (repos.find(Boolean) ?? null) : null, githubRepoOf: repoOf, githubToken: token, env, fetch: fetchImpl });
  for (const note of read.notes) step(note);
  if (read.found) step(`${read.found} issue${read.found === 1 ? '' : 's'} found`);
  return read.commits;
}

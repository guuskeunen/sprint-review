import type { Commit, Milestone } from '../types.ts';
import { commitOf, GitError, History, NON_PRODUCT_TYPES, parseRequests, parseRoadmap, type Range, type RepoHistory } from './history.ts';
import { GitHubApi } from './github.ts';

/** Commits per page, the most the API gives. */
const PAGE = 100;
/** A hard cap on pages per listing: 3,000 commits, the default limits.commits. */
const MAX_PAGES = 30;
/** Commits whose file names are looked up, one request each. Later ones count as product work, as a commit without a file list does. */
export const MAX_FILE_LOOKUPS = 300;
/** Folders read for a screenshot folder and the folders in it. */
const MAX_DIRS = 50;

interface ApiCommit {
  sha: string;
  parents?: { sha: string }[];
  commit: { message: string; author?: { date?: string } | null; committer?: { date?: string } | null };
  files?: { filename: string }[];
}

/** https://github.com/owner/name for a GitHub URL (also without https://, with .git or a slash at the end), else null. */
export function githubUrl(value: string): string | null {
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(value.trim());
  return m ? `https://github.com/${m[1]}/${m[2]}` : null;
}

/** The history of a repository: read through the GitHub API for a GitHub URL, else with git in the folder. */
export function openHistory(repo: string, token: string | null, fetchImpl: typeof fetch = fetch): RepoHistory {
  return githubUrl(repo) ? new GitHubHistory(repo, token, fetchImpl) : new History(repo);
}

/**
 * A repository on GitHub read through its REST API, without a clone: commits and the names of the
 * files they changed, and the few files a review reads (roadmap, feedback, screenshots). Patches
 * come along in the API's answers about a commit, and are dropped: only file names are kept.
 */
export class GitHubHistory implements RepoHistory {
  readonly remote = true;
  readonly label: string;
  private readonly api: GitHubApi;
  private readonly details = new Map<string, Promise<ApiCommit | null>>();
  private readonly comparisons = new Map<string, Promise<{ commits: ApiCommit[]; files: string[] }>>();
  private readonly full = new Map<string, string>();

  /** url: a GitHub URL, as githubUrl gives it. token: GITHUB_TOKEN, or null for a public repository. */
  constructor(url: string, token: string | null, fetchImpl: typeof fetch = fetch) {
    const normalized = githubUrl(url);
    if (!normalized) throw new GitError(`${url} is not a GitHub repository URL: use https://github.com/owner/name.`);
    this.label = normalized.replace('https://github.com/', '');
    this.api = new GitHubApi(this.label, token, fetchImpl);
  }

  /** The repository exists and the token may read it, and the refs of the range are there. */
  async assertUsable(range?: Range): Promise<void> {
    await this.api.json('', false);
    if (range) await this.checkRefs(range);
  }

  async commits(range: Range, productPaths: string[], ignore: string[], max: number, nonProductTypes: string[] = NON_PRODUCT_TYPES): Promise<Commit[]> {
    await this.checkRefs(range);
    const patterns = ignore.map((p) => new RegExp(p, 'i'));
    const out: Commit[] = [];
    let lookups = 0;
    for (const c of await this.inRange(range, max)) {
      const raw = { hash: this.short(c.sha), date: (c.commit.author?.date ?? c.commit.committer?.date ?? '').slice(0, 10), ...message(c.commit.message), files: [] as string[] };
      if (!commitOf(raw, patterns, [], nonProductTypes)) continue;
      if (lookups++ < MAX_FILE_LOOKUPS) raw.files = await this.filesOf(c.sha);
      out.push(commitOf(raw, patterns, productPaths, nonProductTypes)!);
    }
    return out;
  }

  async ends(range: Range): Promise<{ start: string | null; end: string | null }> {
    if (range.kind === 'refs') return { start: await this.resolve(range.from), end: await this.resolve(range.to) };
    return { start: await this.revisionAt(`${range.from}T00:00:00`, range.at), end: await this.revisionAt(`${range.until}T23:59:59`, range.at) };
  }

  async changedPaths(range: Range, dir: string): Promise<string[]> {
    const under = (f: string) => f === dir || f.startsWith(`${dir}/`);
    if (range.kind === 'refs') return (await this.comparison(range)).files.filter(under);
    const found = new Set<string>();
    for (const c of await this.list({ ...this.dates(range), path: dir }, MAX_FILE_LOOKUPS)) for (const f of await this.filesOf(c.sha)) if (under(f)) found.add(f);
    return [...found];
  }

  async oldestInRange(range: Range, path: string): Promise<Buffer | null> {
    let touched: ApiCommit[];
    if (range.kind === 'dates') touched = await this.list({ ...this.dates(range), path });
    else {
      const inRange = new Set((await this.comparison(range)).commits.map((c) => c.sha));
      touched = (await this.list({ sha: range.to, path })).filter((c) => inRange.has(c.sha));
    }
    const first = touched.at(-1);
    return first ? this.show(first.sha, path) : null;
  }

  async listFiles(revision: string, dir: string): Promise<string[]> {
    const out: string[] = [];
    const queue = [dir];
    for (let read = 0; queue.length && read < MAX_DIRS; read++) {
      const list = await this.api.json<{ type: string; path: string }[]>(`/contents/${encodePath(queue.shift()!)}?ref=${encodeURIComponent(revision)}`);
      if (!Array.isArray(list)) continue;
      for (const e of list) {
        if (e.type === 'dir') queue.push(e.path);
        else if (e.type === 'file') out.push(e.path);
      }
    }
    return out.sort();
  }

  show(revision: string, path: string): Promise<Buffer | null> {
    return this.api.bytes(`/contents/${encodePath(path)}?ref=${encodeURIComponent(revision)}`);
  }

  async before(revision: string, path: string): Promise<Buffer | null> {
    const parent = (await this.detail(this.full.get(revision) ?? revision))?.parents?.[0]?.sha;
    return parent ? this.show(parent, path) : null;
  }

  async milestones(end: string | null, file: string | null): Promise<Milestone[]> {
    if (!end || !file) return [];
    const text = (await this.show(end, file))?.toString('utf8');
    return text ? parseRoadmap(text) : [];
  }

  async requests(end: string | null, file: string | null): Promise<string[]> {
    if (!end || !file) return [];
    return parseRequests((await this.show(end, file))?.toString('utf8') ?? '');
  }

  async dayOf(revision: string): Promise<string> {
    return ((await this.detail(revision))?.commit.committer?.date ?? '').slice(0, 10);
  }

  fullHash(hash: string): string {
    return this.full.get(hash) ?? hash;
  }

  githubName(): string {
    return this.label;
  }

  private async checkRefs(range: Range): Promise<void> {
    for (const ref of range.kind === 'refs' ? [range.from, range.to] : range.at ? [range.at] : []) {
      if (!(await this.resolve(ref))) throw new GitError(`No tag, branch or commit called "${ref}" in ${this.label}.`);
    }
  }

  /** The commits of the range without merges, newest first, at most max. */
  private async inRange(range: Range, max: number): Promise<ApiCommit[]> {
    if (range.kind === 'dates') return this.list(this.dates(range), max, (c) => (c.parents?.length ?? 1) <= 1);
    return (await this.comparison(range)).commits.filter((c) => (c.parents?.length ?? 1) <= 1).reverse().slice(0, max);
  }

  /** The query of a date range: the same days git reads, in this machine's time zone. */
  private dates(range: Extract<Range, { kind: 'dates' }>): Record<string, string> {
    return { since: moment(`${range.from}T00:00:00`), until: moment(`${range.until}T23:59:59`), ...(range.at ? { sha: range.at } : {}) };
  }

  /** A commit listing, newest first, page by page up to max commits (and MAX_PAGES pages). */
  private async list(query: Record<string, string>, max = PAGE * MAX_PAGES, keep: (c: ApiCommit) => boolean = () => true): Promise<ApiCommit[]> {
    const out: ApiCommit[] = [];
    for (let page = 1; page <= MAX_PAGES && out.length < max; page++) {
      const batch = (await this.api.json<ApiCommit[]>(`/commits?${new URLSearchParams({ ...query, per_page: String(PAGE), page: String(page) })}`)) ?? [];
      for (const c of batch) if (keep(c) && out.length < max) out.push(c);
      if (batch.length < PAGE) break;
    }
    return out;
  }

  /** What `to` has and `from` lacks, oldest first, with the names of the files that changed (the API gives at most 300). */
  private comparison(range: Extract<Range, { kind: 'refs' }>): Promise<{ commits: ApiCommit[]; files: string[] }> {
    const key = `${range.from}...${range.to}`;
    if (!this.comparisons.has(key)) {
      this.comparisons.set(key, (async () => {
        const commits: ApiCommit[] = [];
        let files: string[] = [];
        for (let page = 1; page <= MAX_PAGES; page++) {
          const res = await this.api.json<{ commits?: ApiCommit[]; files?: { filename: string }[]; total_commits?: number }>(`/compare/${encodeURIComponent(range.from)}...${encodeURIComponent(range.to)}?per_page=${PAGE}&page=${page}`, false);
          const batch = res?.commits ?? [];
          if (page === 1) files = (res?.files ?? []).map((f) => f.filename);
          commits.push(...batch);
          if (batch.length < PAGE || commits.length >= (res?.total_commits ?? 0)) break;
        }
        return { commits, files };
      })());
    }
    return this.comparisons.get(key)!;
  }

  private async revisionAt(at: string, ref?: string): Promise<string | null> {
    const list = await this.api.json<ApiCommit[]>(`/commits?${new URLSearchParams({ until: moment(at), per_page: '1', ...(ref ? { sha: ref } : {}) })}`);
    return list?.[0]?.sha ?? null;
  }

  private resolve(ref: string): Promise<string | null> {
    return this.api.text(`/commits/${encodeURIComponent(ref)}`, 'application/vnd.github.sha');
  }

  private detail(sha: string): Promise<ApiCommit | null> {
    if (!this.details.has(sha)) this.details.set(sha, this.api.json<ApiCommit>(`/commits/${encodeURIComponent(sha)}`));
    return this.details.get(sha)!;
  }

  /** The names of the files a commit changed; the patches in the answer are never kept. */
  private async filesOf(sha: string): Promise<string[]> {
    return ((await this.detail(sha))?.files ?? []).map((f) => f.filename);
  }

  /** Seven characters, the way git shortens a hash; the full one is kept for fullHash. */
  private short(sha: string): string {
    const hash = sha.slice(0, 7);
    this.full.set(hash, sha);
    return hash;
  }
}

/** A commit message as git splits it: the first paragraph is the subject (on one line), the rest the body. */
function message(text: string): { subject: string; body: string } {
  const [first = '', ...rest] = text.replace(/\r\n/g, '\n').split(/\n\s*\n/);
  return { subject: first.split('\n').map((l) => l.trim()).join(' ').trim(), body: rest.join('\n\n').trim() };
}

/** A local time as the API wants it: an ISO moment in UTC. */
function moment(local: string): string {
  return new Date(local).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function encodePath(path: string): string {
  return path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
}

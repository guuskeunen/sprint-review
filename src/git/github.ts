import type { Commit } from '../types.ts';
import { GitError, type RepoHistory } from './history.ts';
import { parseNotes, type Release } from './releases.ts';

export const GITHUB_API = 'https://api.github.com';
const MAX_LOOKUPS = 150;
const TIMEOUT_MS = 20_000;

/** The headers of every GitHub API request; the token only goes in the authorization header. */
export function githubHeaders(token: string | null, accept = 'application/vnd.github+json'): Record<string, string> {
  const headers: Record<string, string> = { accept, 'x-github-api-version': '2022-11-28', 'user-agent': 'sprint-review' };
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

/**
 * Reads one repository through the GitHub REST API. Every request has a timeout; a failure becomes
 * a GitError that says what to do, and never holds the token.
 */
export class GitHubApi {
  readonly repo: string;
  private readonly token: string | null;
  private readonly fetchImpl: typeof fetch;

  /** repo: owner/name. */
  constructor(repo: string, token: string | null, fetchImpl: typeof fetch = fetch) {
    this.repo = repo;
    this.token = token;
    this.fetchImpl = fetchImpl;
  }

  /** A JSON answer, null when the thing asked for does not exist (404, or 422 for an unknown commit). */
  async json<T>(path: string, missingOk = true): Promise<T | null> {
    const res = await this.get(path, 'application/vnd.github+json', missingOk);
    return res ? ((await res.json()) as T) : null;
  }

  /** Plain text, such as a commit's hash. */
  async text(path: string, accept: string): Promise<string | null> {
    const res = await this.get(path, accept, true);
    return res ? (await res.text()).trim() : null;
  }

  /** A file's bytes; null when it does not exist or is empty. */
  async bytes(path: string): Promise<Buffer | null> {
    const res = await this.get(path, 'application/vnd.github.raw+json', true);
    if (!res) return null;
    const data = Buffer.from(await res.arrayBuffer());
    return data.length ? data : null;
  }

  private async get(path: string, accept: string, missingOk: boolean): Promise<Response | null> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${GITHUB_API}/repos/${this.repo}${path}`, { headers: githubHeaders(this.token, accept), signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (e) {
      const why = (e as Error).name === 'TimeoutError' ? `no answer within ${TIMEOUT_MS / 1000} seconds` : (e as Error).message;
      throw new GitError(this.hide(`Could not reach the GitHub API for ${this.repo}: ${why}`));
    }
    if (res.ok) return res;
    if (missingOk && (res.status === 404 || res.status === 422)) return null;
    throw new GitError(this.hide(this.failure(res)));
  }

  private failure(res: Response): string {
    const limited = res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0');
    if (limited) {
      const reset = Number(res.headers.get('x-ratelimit-reset'));
      const when = reset ? ` It resets at ${new Date(reset * 1000).toISOString().slice(11, 16)} UTC.` : '';
      return `The GitHub API rate limit is used up for ${this.repo}.${when}${this.token ? '' : ' Set GITHUB_TOKEN (or GH_TOKEN) for a higher limit.'}`;
    }
    if (res.status === 401) return `GitHub rejected the token for ${this.repo} (401). Check GITHUB_TOKEN or GH_TOKEN.`;
    if (res.status === 404) return `${this.repo}: repo not found on GitHub, or the token lacks access to it. ${this.token ? 'Give the token read access to its contents.' : 'For a private repository, set GITHUB_TOKEN (or GH_TOKEN) to a token that can read it.'}`;
    if (res.status === 403) return `GitHub refused access to ${this.repo} (403). The token needs read access to the repository's contents.`;
    return `The GitHub API answered ${res.status} for ${this.repo}. Try again later.`;
  }

  /** A message never holds the token, whatever an error carried. */
  private hide(message: string): string {
    return this.token ? message.split(this.token).join('***') : message;
  }
}

/**
 * owner/name for the pull requests: a repository read from GitHub is that repository; a checkout
 * takes github.repo from the config, then GITHUB_REPOSITORY, then its origin remote when that
 * points at github.com.
 */
export function githubRepo(history: RepoHistory, configured: string | null, env = process.env): string | null {
  if (history.remote) return history.githubName();
  if (configured) return configured;
  if (env.GITHUB_REPOSITORY) return env.GITHUB_REPOSITORY;
  return history.githubName();
}

/** The GitHub token from the environment: GITHUB_TOKEN, else GH_TOKEN. */
export function githubToken(env = process.env): string | null {
  return env.GITHUB_TOKEN || env.GH_TOKEN || null;
}

/** Whether an auto, on or off setting reads from GitHub: auto only with a token. */
export function wantsGithub(setting: 'auto' | 'on' | 'off', token: string | null): boolean {
  return setting === 'on' || (setting === 'auto' && token !== null);
}

/**
 * Adds the pull request each commit came in with. A team's PR descriptions often say why a
 * change was made, which a commit subject rarely does. One request per pull request found, at
 * most MAX_LOOKUPS commits; any failure leaves the commits as they were, so this never breaks
 * a run. PR text is treated as untrusted, like the commits themselves.
 */
export async function withPullRequests(
  commits: Commit[],
  repo: string,
  token: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<{ commits: Commit[]; found: number }> {
  const headers = githubHeaders(token);
  const byNumber = new Map<number, NonNullable<Commit['pullRequest']>>();
  const out: Commit[] = [];
  let lookups = 0;
  let failed = false;
  for (const c of commits) {
    if (failed || lookups >= MAX_LOOKUPS || !c.product) {
      out.push(c);
      continue;
    }
    lookups++;
    try {
      const res = await fetchImpl(`${GITHUB_API}/repos/${repo}/commits/${c.hash}/pulls`, { headers, signal: AbortSignal.timeout(15_000) });
      if (!res.ok) {
        // 401/403/404 mean no access or no such repo: stop asking. Rate limits too.
        // 422 is one commit GitHub doesn't know (not pushed yet): go on with the next one.
        if ([401, 403, 404, 429].includes(res.status)) failed = true;
        out.push(c);
        continue;
      }
      const list = (await res.json()) as { number?: number; title?: string; body?: string | null; merged_at?: string | null; head?: { ref?: string } }[];
      // Merged pull requests only: an open one (maybe from a fork) is text anyone could write.
      const pr = Array.isArray(list) ? list.find((p) => p.merged_at) : undefined;
      if (pr && typeof pr.number === 'number' && typeof pr.title === 'string') {
        const seen = byNumber.get(pr.number);
        // The description goes with the first commit of a pull request only, to keep the log short.
        const branch = typeof pr.head?.ref === 'string' ? pr.head.ref : '';
        const entry = { number: pr.number, title: pr.title, body: seen ? '' : (pr.body ?? ''), ...(branch ? { branch } : {}) };
        byNumber.set(pr.number, entry);
        out.push({ ...c, pullRequest: entry });
      } else {
        out.push(c);
      }
    } catch {
      failed = true;
      out.push(c);
    }
  }
  return { commits: out, found: byNumber.size };
}

/** Pages of releases read at most: 100 each, newest first, so a few reach back far enough. */
const RELEASE_PAGES = 3;

interface ApiRelease {
  tag_name?: string;
  name?: string | null;
  body?: string | null;
  draft?: boolean;
  published_at?: string | null;
}

/**
 * The GitHub releases published inside the range (both days included), newest first, without
 * drafts. A release body is text the team wrote, read as untrusted like the commits. Any failure
 * gives what was read so far, so this never breaks a run.
 */
export async function githubReleases(repo: string, token: string | null, from: string, until: string, fetchImpl: typeof fetch = fetch): Promise<Release[]> {
  const out: Release[] = [];
  for (let page = 1; page <= RELEASE_PAGES; page++) {
    let list: ApiRelease[];
    try {
      const res = await fetchImpl(`${GITHUB_API}/repos/${repo}/releases?per_page=100&page=${page}`, { headers: githubHeaders(token), signal: AbortSignal.timeout(15_000) });
      if (!res.ok) break;
      list = (await res.json()) as ApiRelease[];
    } catch {
      break;
    }
    if (!Array.isArray(list)) break;
    for (const r of list) {
      const date = r.published_at?.slice(0, 10) ?? '';
      if (r.draft || !r.tag_name || date < from || date > until) continue;
      out.push({ version: versionOf(r.tag_name), date, sections: parseNotes(r.body ?? '') });
    }
    // Newest first: once a page reaches back before the range, older pages hold nothing for it.
    if (list.length < 100 || list.some((r) => (r.published_at ?? '9') < from)) break;
  }
  return out;
}

/** The version in a tag: `v0.6.0` and `sprint-review-v0.6.0` give `0.6.0`; a tag without one stays as it is. */
export function versionOf(tag: string): string {
  return /(\d+\.\d+(?:\.\d+)?(?:-[\w.]+)?)$/.exec(tag)?.[1] ?? tag;
}

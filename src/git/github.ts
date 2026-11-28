import type { Commit } from '../types.ts';
import type { History } from './history.ts';
import { parseNotes, type Release } from './releases.ts';

export const GITHUB_API = 'https://api.github.com';
const MAX_LOOKUPS = 150;

/** owner/name from GITHUB_REPOSITORY, or from the origin remote when it points at github.com. */
export function githubRepo(history: History, configured: string | null, env = process.env): string | null {
  if (configured) return configured;
  if (env.GITHUB_REPOSITORY) return env.GITHUB_REPOSITORY;
  const url = history.git(['remote', 'get-url', 'origin'], true).trim();
  const m = url.match(/github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

/** The headers of every GitHub API request; the token only when there is one. */
export function githubHeaders(token: string | null): Record<string, string> {
  const headers: Record<string, string> = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'sprint-review' };
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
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
        if ([401, 403, 404, 422, 429].includes(res.status)) failed = true;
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

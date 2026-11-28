import type { Issue } from '../types.ts';
import { GITHUB_API, githubHeaders } from '../git/github.ts';
import { issueOf, lookupEach, TIMEOUT_MS, type Looked } from './lookup.ts';

const KEYWORD = String.raw`(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|refs?|references|part of|related to|see)`;
const REF = String.raw`(?:https://github\.com/)?(?:[\w.-]+/[\w.-]+)?(?:#|/issues/)\d+`;
/** "Fixes #12", "closes acme/web#3, #4", "Refs https://github.com/acme/web/issues/5". A bare #12 is not enough: a squash merge ends its subject with the PR's own number. */
const MENTION = new RegExp(String.raw`\b${KEYWORD}:?\s+(${REF}(?:\s*(?:,|and)\s*${REF})*)`, 'gi');
const ONE = new RegExp(String.raw`(?:https://github\.com/)?([\w.-]+/[\w.-]+)?(?:#|/issues/)(\d+)`, 'g');

/** The GitHub issues a text closes or refers to, as owner/name#12, with `repo` for a bare #12. */
export function githubRefs(text: string, repo: string): string[] {
  const refs: string[] = [];
  for (const m of text.matchAll(MENTION)) {
    for (const one of m[1]!.matchAll(ONE)) {
      const name = one[1] ?? repo;
      // Never a path like ../..: the name goes into the URL.
      if (name.split('/').some((part) => /^\.+$/.test(part))) continue;
      refs.push(`${name}#${Number(one[2])}`);
    }
  }
  return [...new Set(refs)];
}

/**
 * Reads GitHub issues by owner/name#12 with the token pull requests are read with: the title,
 * the description clipped, labels and how many reacted and commented. A pull request found
 * this way is skipped: the issues endpoint returns those too.
 */
export async function githubIssues(refs: string[], repo: string, token: string | null, fetchImpl: typeof fetch): Promise<Looked> {
  const headers = githubHeaders(token);
  return lookupEach(
    'GitHub',
    refs,
    (ref) => {
      const [name, number] = ref.split('#');
      return fetchImpl(`${GITHUB_API}/repos/${name}/issues/${number}`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    },
    (data, ref) => read(data, ref.startsWith(`${repo}#`) ? ref.slice(repo.length) : ref),
    'Check GITHUB_TOKEN, or set issues.github: false.',
  );
}

interface GithubIssue {
  title?: unknown;
  body?: unknown;
  labels?: (string | { name?: unknown })[];
  reactions?: { total_count?: unknown };
  comments?: unknown;
  pull_request?: unknown;
}

function read(data: unknown, key: string): Issue | null {
  const d = data as GithubIssue;
  if (!d || typeof d !== 'object' || d.pull_request) return null;
  const labels = Array.isArray(d.labels) ? d.labels.map((l) => (typeof l === 'string' ? l : l?.name)) : [];
  const issue = issueOf('github', key, d.title, d.body, labels);
  if (!issue) return null;
  const reactions = typeof d.reactions?.total_count === 'number' ? d.reactions.total_count : 0;
  const comments = typeof d.comments === 'number' ? d.comments : 0;
  return { ...issue, ...(reactions ? { reactions } : {}), ...(comments ? { comments } : {}) };
}

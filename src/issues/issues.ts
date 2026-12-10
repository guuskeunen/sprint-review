import type { IssuesConfig, TrackerConfig } from '../config.ts';
import type { Commit, Issue } from '../types.ts';
import { githubIssues, githubRefs } from './github.ts';
import { jiraAccess, jiraIssues } from './jira.ts';
import { linearIssues } from './linear.ts';
import type { Looked } from './lookup.ts';

type Tracker = Issue['tracker'];
/** An issue a commit names: the tracker, and the key it is asked for by (owner/name#12 on GitHub). */
interface Mention {
  tracker: Tracker;
  ref: string;
}

/** Words that look like a key and never are one: UTF-8, ISO-8601, SHA-256. Only used when no prefixes are set, and by the text check in src/ai/answer.ts. */
export const NOT_KEYS = new Set(['UTF', 'ISO', 'SHA', 'RFC', 'CVE', 'GPT', 'HTTP', 'TLS', 'SSL', 'AES', 'RSA', 'WCAG', 'ES', 'EN', 'MD', 'IE', 'PR', 'COVID']);
const KEY = /\b([A-Z][A-Z0-9]{1,9})-(\d{1,6})\b/g;

/** Linear and Jira keys in a text: ENG-123. With prefixes, only keys that start with one of them. */
export function trackerKeys(text: string, prefixes: string[]): string[] {
  const keys: string[] = [];
  for (const m of text.matchAll(KEY)) {
    if (prefixes.length ? !prefixes.includes(m[1]!) : NOT_KEYS.has(m[1]!)) continue;
    keys.push(`${m[1]}-${Number(m[2])}`);
  }
  return [...new Set(keys)];
}

/** Where a commit names its issues: its message, and its pull request's title, description and branch (Linear branches are lower case: eng-123-login). */
function textsOf(c: Commit): { text: string; branch: string } {
  const pr = c.pullRequest;
  return { text: [c.subject, c.body, pr?.title ?? '', pr?.body ?? ''].join('\n'), branch: (pr?.branch ?? '').toUpperCase() };
}

/** What to read, and with what: built once per run from the config and the environment. */
export interface IssueSources {
  /** The GitHub repository a bare #12 belongs to; null leaves GitHub issues out. */
  githubRepo: string | null;
  /** With several repositories: the GitHub repository of each commit's own #12, instead of githubRepo. */
  githubRepoOf?: (c: Commit) => string | null;
  githubToken: string | null;
  env: NodeJS.ProcessEnv;
  fetch: typeof fetch;
}

function mentionsOf(c: Commit, config: IssuesConfig, sources: IssueSources): Mention[] {
  const { text, branch } = textsOf(c);
  const out: Mention[] = [];
  const repo = sources.githubRepoOf ? sources.githubRepoOf(c) : sources.githubRepo;
  if (repo) for (const ref of githubRefs(text, repo)) out.push({ tracker: 'github', ref });
  const keyed: [Tracker, TrackerConfig][] = [['linear', config.linear], ['jira', config.jira]];
  for (const [tracker, t] of keyed) {
    if (!t.on) continue;
    for (const ref of new Set([...trackerKeys(text, t.prefixes), ...trackerKeys(branch, t.prefixes)])) out.push({ tracker, ref });
  }
  return out;
}

const id = (m: Mention) => `${m.tracker}:${m.ref}`;

/**
 * Adds the issues each commit or its pull request closes or mentions: on GitHub (Fixes #12),
 * Linear and Jira (ENG-123). Commits say what changed; an issue says what problem it solved
 * and how much it was asked for. At most config.max issues, product commits first; any failure
 * leaves the commits as they were and comes back as a note, so this never breaks a run. Issue
 * text is written by anyone who can file one: it is untrusted, like the commits.
 */
export async function withIssues(commits: Commit[], config: IssuesConfig, sources: IssueSources): Promise<{ commits: Commit[]; found: number; notes: string[] }> {
  const mentions = new Map(commits.map((c) => [c, mentionsOf(c, config, sources)]));
  const ordered = [...commits.filter((c) => c.product), ...commits.filter((c) => !c.product)];
  const wanted = [...new Map(ordered.flatMap((c) => mentions.get(c)!).map((m) => [id(m), m])).values()].slice(0, config.max);
  if (!wanted.length) return { commits, found: 0, notes: [] };
  const { issues, notes } = await lookUp(wanted, sources);
  return { commits: attach(commits, mentions, issues), found: issues.size, notes };
}

/** Asks each tracker for its share of the wanted issues; a tracker without its token gives a note instead. */
async function lookUp(wanted: Mention[], sources: IssueSources): Promise<{ issues: Map<string, Issue>; notes: string[] }> {
  const refs = (tracker: Tracker) => wanted.filter((m) => m.tracker === tracker).map((m) => m.ref);
  const notes: string[] = [];
  const issues = new Map<string, Issue>();
  const ask = async (tracker: Tracker, look: (refs: string[]) => Promise<Looked> | string) => {
    const list = refs(tracker);
    if (!list.length) return;
    const looked = await look(list);
    if (typeof looked === 'string') return void notes.push(looked);
    if (looked.note) notes.push(looked.note);
    for (const [ref, issue] of looked.issues) issues.set(id({ tracker, ref }), issue);
  };
  await ask('github', (list) => githubIssues(list, sources.githubRepo!, sources.githubToken, sources.fetch));
  await ask('linear', (list) => (sources.env.LINEAR_API_KEY ? linearIssues(list, sources.env.LINEAR_API_KEY, sources.fetch) : 'issues.linear is on, but LINEAR_API_KEY is not set: Linear issues were skipped.'));
  await ask('jira', (list) => {
    const { access, problem } = jiraAccess(sources.env);
    return access ? jiraIssues(list, access, sources.fetch) : `issues.jira is on, but ${problem}: Jira issues were skipped.`;
  });
  return { issues, notes };
}

/** The issues on the commits that name them; the description only the first time, to keep the log short. */
function attach(commits: Commit[], mentions: Map<Commit, Mention[]>, issues: Map<string, Issue>): Commit[] {
  const seen = new Set<string>();
  return commits.map((c) => {
    const found = mentions.get(c)!.flatMap((m) => {
      const issue = issues.get(id(m));
      if (!issue) return [];
      const first = !seen.has(id(m));
      seen.add(id(m));
      return [first ? issue : { ...issue, body: '' }];
    });
    return found.length ? { ...c, issues: found } : c;
  });
}

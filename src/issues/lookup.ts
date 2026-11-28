import type { Issue } from '../types.ts';
import { clipText } from '../ai/prompt.ts';

/** An issue description can be long; its first part says what was asked. */
export const ISSUE_BODY_CHARS = 600;
/** Labels per issue the model reads. */
const LABELS = 5;
/** Milliseconds before one tracker request gives up. */
export const TIMEOUT_MS = 10_000;

/** What one tracker gave: the issues found, by the key they were asked for, and a line for the run when it stopped early. */
export interface Looked {
  issues: Map<string, Issue>;
  note: string | null;
}

/**
 * Asks a tracker for each key in turn. A missing issue (404) is skipped; any other answer that
 * isn't 2xx (no access, a rate limit, an outage) or a network failure stops the asking, so a
 * wrong token costs one request, not one per key. Never throws: issues are extra context and
 * never break a run. The note names the tracker and the status, never a token or a URL.
 */
export async function lookupEach(tracker: string, keys: string[], request: (key: string) => Promise<Response>, read: (data: unknown, key: string) => Issue | null, fix: string): Promise<Looked> {
  const issues = new Map<string, Issue>();
  for (const key of keys) {
    let res: Response;
    try {
      res = await request(key);
    } catch {
      return { issues, note: `${tracker} could not be reached; issues after ${issues.size} were skipped.` };
    }
    if (res.status === 404 || res.status === 410) continue;
    if (!res.ok) return { issues, note: `${tracker} answered ${res.status}; issues after ${issues.size} were skipped. ${fix}` };
    try {
      const issue = read(await res.json(), key);
      if (issue) issues.set(key, issue);
    } catch {
      // An answer that isn't JSON: skip this one.
    }
  }
  return { issues, note: null };
}

/** The parts of an issue every tracker has, cleaned and clipped. */
export function issueOf(tracker: Issue['tracker'], key: string, title: unknown, body: unknown, labels: unknown[]): Issue | null {
  if (typeof title !== 'string' || !title.trim()) return null;
  return {
    tracker,
    key,
    title: title.trim().slice(0, 200),
    body: typeof body === 'string' ? clipText(body, ISSUE_BODY_CHARS) : '',
    labels: labels.filter((l): l is string => typeof l === 'string' && l.trim() !== '').slice(0, LABELS),
  };
}

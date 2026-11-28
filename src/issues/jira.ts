import type { Issue } from '../types.ts';
import { isLoopback } from '../config.ts';
import { ISSUE_BODY_CHARS, issueOf, lookupEach, TIMEOUT_MS, type Looked } from './lookup.ts';

export interface JiraAccess {
  /** https://acme.atlassian.net */
  baseUrl: string;
  email: string;
  token: string;
}

/** JIRA_BASE_URL, JIRA_EMAIL and JIRA_API_TOKEN, or which of them are missing or wrong. */
export function jiraAccess(env = process.env): { access: JiraAccess | null; problem: string | null } {
  const missing = ['JIRA_BASE_URL', 'JIRA_EMAIL', 'JIRA_API_TOKEN'].filter((name) => !env[name]);
  if (missing.length) return { access: null, problem: `${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not set` };
  const baseUrl = env.JIRA_BASE_URL!.replace(/\/+$/, '');
  // The token goes along with every request: plain http only to this machine.
  if (!/^https:\/\//.test(baseUrl) && !(baseUrl.startsWith('http://') && isLoopback(baseUrl))) return { access: null, problem: 'JIRA_BASE_URL must start with https://' };
  return { access: { baseUrl, email: env.JIRA_EMAIL!, token: env.JIRA_API_TOKEN! }, problem: null };
}

/** Reads Jira Cloud issues by key (PROJ-123): the summary, the description clipped and labels. One request per key. */
export async function jiraIssues(keys: string[], access: JiraAccess, fetchImpl: typeof fetch): Promise<Looked> {
  const headers = { authorization: `Basic ${Buffer.from(`${access.email}:${access.token}`).toString('base64')}`, accept: 'application/json', 'user-agent': 'sprint-review' };
  return lookupEach(
    'Jira',
    keys,
    (key) => fetchImpl(`${access.baseUrl}/rest/api/3/issue/${encodeURIComponent(key)}?fields=summary,description,labels`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) }),
    read,
    'Check JIRA_BASE_URL, JIRA_EMAIL and JIRA_API_TOKEN, or set issues.jira: false.',
  );
}

function read(data: unknown, key: string): Issue | null {
  const fields = (data as { fields?: { summary?: unknown; description?: unknown; labels?: unknown } })?.fields;
  if (!fields) return null;
  const description = typeof fields.description === 'string' ? fields.description : adfText(fields.description);
  return issueOf('jira', key, fields.summary, description, Array.isArray(fields.labels) ? fields.labels : []);
}

const BLOCKS = new Set(['paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock', 'rule']);

/** The plain text of a description in Atlassian Document Format, the JSON tree API v3 returns. Stops once there is enough. */
export function adfText(node: unknown, out: string[] = []): string {
  if (!node || typeof node !== 'object' || out.join('').length > ISSUE_BODY_CHARS) return out.join('');
  const n = node as { type?: unknown; text?: unknown; content?: unknown };
  if (n.type === 'text' && typeof n.text === 'string') out.push(n.text);
  if (n.type === 'hardBreak') out.push('\n');
  if (Array.isArray(n.content)) for (const child of n.content) adfText(child, out);
  if (typeof n.type === 'string' && BLOCKS.has(n.type)) out.push('\n');
  return out.join('');
}

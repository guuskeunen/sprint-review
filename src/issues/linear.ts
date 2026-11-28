import type { Issue } from '../types.ts';
import { issueOf, lookupEach, TIMEOUT_MS, type Looked } from './lookup.ts';

const API = 'https://api.linear.app/graphql';
/** The key goes in as a variable, never into the query text. */
const QUERY = 'query Issue($id: String!) { issue(id: $id) { identifier title description labels(first: 5) { nodes { name } } } }';

/**
 * Reads Linear issues by key (ENG-123) with a personal API key from LINEAR_API_KEY: the title,
 * the description clipped and labels. One request per key.
 */
export async function linearIssues(keys: string[], apiKey: string, fetchImpl: typeof fetch): Promise<Looked> {
  return lookupEach('Linear', keys, (key) => ask(key, apiKey, fetchImpl), read, 'Check LINEAR_API_KEY, or set issues.linear: false.');
}

/** Linear answers a GraphQL error, such as an unknown key, with a body of errors: a missing issue counts as a 404. */
async function ask(key: string, apiKey: string, fetchImpl: typeof fetch): Promise<Response> {
  const res = await fetchImpl(API, {
    method: 'POST',
    headers: { authorization: apiKey, 'content-type': 'application/json', 'user-agent': 'sprint-review' },
    body: JSON.stringify({ query: QUERY, variables: { id: key } }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  const data = parse(text);
  if (data?.data?.issue) return new Response(text, { status: res.status });
  const errors = data?.errors ?? [];
  if (errors.some((e) => /not found/i.test(String(e.message))) || (res.ok && !errors.length)) return new Response(null, { status: 404 });
  // Any other error (a wrong key comes back as one) stops the asking.
  return new Response(null, { status: res.ok ? 400 : res.status });
}

function parse(text: string): { data?: { issue?: unknown }; errors?: { message?: unknown }[] } | null {
  try {
    return JSON.parse(text) as { data?: { issue?: unknown }; errors?: { message?: unknown }[] };
  } catch {
    return null;
  }
}

interface LinearIssue {
  identifier?: unknown;
  title?: unknown;
  description?: unknown;
  labels?: { nodes?: { name?: unknown }[] };
}

function read(data: unknown, key: string): Issue | null {
  const issue = (data as { data?: { issue?: LinearIssue } })?.data?.issue;
  if (!issue) return null;
  const labels = (issue.labels?.nodes ?? []).map((l) => l?.name);
  return issueOf('linear', typeof issue.identifier === 'string' ? issue.identifier : key, issue.title, issue.description, labels);
}

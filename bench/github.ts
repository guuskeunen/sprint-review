/**
 * The GitHub of a case with `github` set: its pull requests and issues served the way the GitHub
 * API serves them, so sprint-review reads them through its own code (withPullRequests,
 * withIssues) exactly as on a real repository, and nothing goes over the network. A case without
 * `github` gets a GitHub that knows nothing: every request is a 404.
 */
import { execFileSync } from 'node:child_process';
import type { BenchCase } from './bench.ts';

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

/** A fetch that answers the case's pull requests by commit and its issues by number. */
export function fakeGithub(c: BenchCase, dir: string): typeof fetch {
  const subjects = execFileSync('git', ['log', '--format=%H%x1f%s'], { cwd: dir, encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((line) => line.split('\x1f') as [string, string]);
  const repo = c.github?.repo ?? '';
  return (async (input: string | URL | Request) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const pulls = new RegExp(`^/repos/${repo}/commits/([0-9a-f]{7,40})/pulls$`).exec(url.pathname);
    if (c.github && pulls) {
      const subject = subjects.find(([hash]) => hash.startsWith(pulls[1]!))?.[1];
      const pr = c.github.pullRequests.find((p) => p.commits.includes(subject ?? ''));
      return json(pr ? [{ number: pr.number, title: pr.title, body: pr.body, merged_at: `${c.range.until}T12:00:00Z`, head: { ref: pr.branch ?? `pr-${pr.number}` } }] : []);
    }
    const issue = new RegExp(`^/repos/${repo}/issues/(\\d+)$`).exec(url.pathname);
    const found = c.github && issue ? c.github.issues.find((i) => i.number === Number(issue[1])) : undefined;
    if (found) return json({ title: found.title, body: found.body, labels: (found.labels ?? []).map((name) => ({ name })), reactions: { total_count: found.reactions ?? 0 }, comments: found.comments ?? 0 });
    return json({ message: 'Not Found' }, 404);
  }) as typeof fetch;
}

/**
 * The pull requests as a diligent person pastes them under the log: number, title and
 * description, as GitHub shows them. Issues and the changelog are not pasted (see docs/benchmark.md).
 */
export function pastedPullRequests(c: BenchCase): string {
  return (c.github?.pullRequests ?? []).map((p) => `#${p.number} ${p.title}\n\n${p.body.trim()}`).join('\n\n---\n\n');
}

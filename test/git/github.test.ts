import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { withPullRequests, githubRepo, githubReleases, versionOf } from '../../src/git/github.ts';
import { History } from '../../src/git/history.ts';
import { commitLog } from '../../src/ai/prompt.ts';
import type { Commit } from '../../src/types.ts';
import { demoRepo } from '../helpers.ts';

function response(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const commit = (hash: string, product = true): Commit => ({ hash, date: '2026-11-10', subject: `change ${hash}`, body: '', files: [], product });

test('pull request titles and descriptions are added, the description once per PR', async () => {
  const calls: string[] = [];
  const fake = (async (url: string) => {
    calls.push(String(url));
    return response(200, [{ number: 42, title: 'Customer timeline', body: 'Front desk asked for one page.<!-- template -->', merged_at: '2026-11-10T10:00:00Z', head: { ref: 'eng-12-timeline' } }]);
  }) as unknown as typeof fetch;
  const { commits, found } = await withPullRequests([commit('aaaaaaa'), commit('bbbbbbb'), commit('ccccccc', false)], 'acme/spoke', 'token', fake);
  assert.equal(found, 1);
  assert.equal(calls.length, 2, 'commits without product code are not looked up');
  assert.equal(commits[0]!.pullRequest?.body, 'Front desk asked for one page.<!-- template -->');
  assert.equal(commits[1]!.pullRequest?.body, '');
  assert.equal(commits[0]!.pullRequest?.branch, 'eng-12-timeline', 'the branch can name a Linear or Jira issue');
  const log = commitLog(commits);
  assert.match(log, /Pull request: Customer timeline\nFront desk asked for one page\./);
  assert.doesNotMatch(log, /template/);
});

test('no access to the GitHub API leaves the commits as they were and stops asking', async () => {
  let n = 0;
  const fake = (async () => (n++, response(404, { message: 'Not Found' }))) as unknown as typeof fetch;
  const input = [commit('aaaaaaa'), commit('bbbbbbb')];
  const { commits, found } = await withPullRequests(input, 'acme/spoke', null, fake);
  assert.equal(found, 0);
  assert.equal(n, 1);
  assert.deepEqual(commits, input);
});

test('a commit GitHub does not know (422, not pushed yet) is skipped and the next ones are still looked up', async () => {
  const fake = (async (url: string) => {
    if (String(url).includes('/aaaaaaa/')) return response(422, { message: 'No commit found for SHA: aaaaaaa' });
    const n = String(url).includes('/bbbbbbb/') ? 7 : 8;
    return response(200, [{ number: n, title: `PR ${n}`, body: '', merged_at: '2026-11-10T10:00:00Z' }]);
  }) as unknown as typeof fetch;
  const { commits, found } = await withPullRequests([commit('aaaaaaa'), commit('bbbbbbb'), commit('ccccccc')], 'acme/spoke', 'token', fake);
  assert.equal(found, 2);
  assert.equal(commits[0]!.pullRequest, undefined);
  assert.equal(commits[1]!.pullRequest?.number, 7);
  assert.equal(commits[2]!.pullRequest?.number, 8);
});

test('the GitHub repository comes from the config, GITHUB_REPOSITORY or the origin remote', () => {
  const dir = demoRepo();
  const history = new History(dir);
  assert.equal(githubRepo(history, 'a/b', {}), 'a/b');
  assert.equal(githubRepo(history, null, { GITHUB_REPOSITORY: 'c/d' }), 'c/d');
  assert.equal(githubRepo(history, null, {}), null);
  execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'git@github.com:acme/spoke.git']);
  assert.equal(githubRepo(history, null, {}), 'acme/spoke');
});

test('GitHub releases published in the range are read, without drafts, their bodies parsed and clipped', async () => {
  const calls: { url: string; auth: string | undefined }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), auth: (init.headers as Record<string, string>).authorization });
    return response(200, [
      { tag_name: 'v0.7.0', draft: true, published_at: null, body: '* not out yet' },
      { tag_name: 'v0.6.0', draft: false, published_at: '2026-11-20T09:00:00Z', body: `## What's Changed\n* One customer page by @dev in https://github.com/acme/spoke/pull/12\n* ${'long '.repeat(80)}\n\n## New Contributors\n* @dev made their first contribution\n\n**Full Changelog**: https://github.com/acme/spoke/compare/v0.5.1...v0.6.0` },
      { tag_name: 'sprint-review-v0.5.1', draft: false, published_at: '2026-11-10T09:00:00Z', body: null },
      { tag_name: 'v0.5.0', draft: false, published_at: '2026-10-30T09:00:00Z', body: '* older' },
    ]);
  }) as unknown as typeof fetch;
  const releases = await githubReleases('acme/spoke', 'token', '2026-11-10', '2026-11-20', fake);
  assert.deepEqual(releases.map((r) => [r.version, r.date]), [['0.6.0', '2026-11-20'], ['0.5.1', '2026-11-10']]);
  assert.equal(releases[0]!.sections[0]!.title, "What's Changed");
  assert.equal(releases[0]!.sections[0]!.entries[0], 'One customer page');
  assert.equal(releases[0]!.sections.length, 1, 'no contributors and no compare link');
  assert.equal(releases[0]!.sections[0]!.entries.length, 2);
  assert.ok(releases[0]!.sections[0]!.entries[1]!.endsWith('…'), 'a long entry is clipped');
  assert.equal(calls.length, 1, 'one page reaches back before the range: no more pages');
  assert.match(calls[0]!.url, /^https:\/\/api\.github\.com\/repos\/acme\/spoke\/releases\?per_page=100&page=1$/);
  assert.equal(calls[0]!.auth, 'Bearer token');
});

test('GitHub releases that cannot be read give none, and never break a run', async () => {
  const denied = (async () => response(404, { message: 'Not Found' })) as unknown as typeof fetch;
  assert.deepEqual(await githubReleases('acme/spoke', null, '2026-11-01', '2026-11-30', denied), []);
  const down = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  assert.deepEqual(await githubReleases('acme/spoke', 'token', '2026-11-01', '2026-11-30', down), []);
});

test('the version in a release tag', () => {
  assert.equal(versionOf('v0.6.0'), '0.6.0');
  assert.equal(versionOf('sprint-review-v1.2.3-beta.1'), '1.2.3-beta.1');
  assert.equal(versionOf('spring-launch'), 'spring-launch');
});

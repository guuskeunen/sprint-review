import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { History } from '../../src/git/history.ts';
import { GitHubHistory, githubUrl, MAX_FILE_LOOKUPS, openHistory } from '../../src/git/remote.ts';
import { demoRepo, fakeGitHub } from '../helpers.ts';

const URL_ = 'https://github.com/acme/spoke';
const sprint = { kind: 'dates' as const, from: '2026-11-03', until: '2026-11-16' };
const ignore = ['^style\\('];

test('GitHub URLs are recognized with or without https, .git or a slash; anything else is a folder', () => {
  for (const u of ['https://github.com/acme/spoke', 'github.com/acme/spoke', 'http://www.github.com/acme/spoke.git', 'https://github.com/acme/spoke/']) assert.equal(githubUrl(u), URL_);
  for (const u of ['../spoke', 'https://gitlab.com/acme/spoke', 'https://github.com/acme', 'https://github.com/acme/spoke/tree/main']) assert.equal(githubUrl(u), null);
  assert.ok(openHistory(URL_, null) instanceof GitHubHistory);
  assert.ok(openHistory('.', null) instanceof History);
});

test('a date range reads the same commits through the API as from the checkout, and keeps file names only', async () => {
  const dir = demoRepo();
  const { fetch, calls } = fakeGitHub(dir);
  const remote = new GitHubHistory(URL_, null, fetch);
  const local = new History(dir);
  await remote.assertUsable(sprint);
  const theirs = await remote.commits(sprint, ['src/'], ignore, 3000);
  assert.deepEqual(theirs, local.commits(sprint, ['src/'], ignore, 3000));
  assert.ok(theirs.some((c) => !c.product) && !theirs.some((c) => c.subject.startsWith('style(')), 'product flags and ignore work as for a checkout');
  assert.ok(!JSON.stringify(theirs).includes('secret code'), 'patches are never kept');
  assert.ok(calls.every((c) => c.token === null), 'no token, no authorization header');
  assert.equal(await remote.fullHash(theirs[0]!.hash), local.fullHash(theirs[0]!.hash));
  assert.equal(remote.githubName(), 'acme/spoke');
});

test('a range of tags goes through compare, and the files a review reads come from the contents API', async () => {
  const dir = demoRepo();
  execFileSync('git', ['tag', 'v1', 'HEAD~5'], { cwd: dir });
  const remote = new GitHubHistory(URL_, 'tok', fakeGitHub(dir).fetch);
  const local = new History(dir);
  const refs = { kind: 'refs' as const, from: 'v1', to: 'HEAD' };
  assert.deepEqual(await remote.commits(refs, ['src/'], [], 3000), local.commits(refs, ['src/'], [], 3000));
  assert.deepEqual(await remote.commits(refs, [], [], 2), local.commits(refs, [], [], 2), 'the newest ones when capped');
  for (const range of [refs, sprint]) {
    assert.deepEqual(await remote.ends(range), local.ends(range));
    assert.deepEqual((await remote.changedPaths(range, 'e2e/__screenshots__')).sort(), local.changedPaths(range, 'e2e/__screenshots__').sort());
    assert.deepEqual(await remote.oldestInRange(range, 'e2e/__screenshots__/planner-desktop.png'), local.oldestInRange(range, 'e2e/__screenshots__/planner-desktop.png'));
  }
  const { end } = local.ends(sprint);
  assert.deepEqual(await remote.listFiles(end!, 'e2e/__screenshots__'), local.listFiles(end!, 'e2e/__screenshots__'));
  assert.deepEqual(await remote.show(end!, 'e2e/__screenshots__/repairs-phone.png'), local.show(end!, 'e2e/__screenshots__/repairs-phone.png'));
  assert.equal(await remote.show(end!, 'nope.md'), null);
  assert.deepEqual(await remote.milestones(end, 'ROADMAP.md'), local.milestones(end, 'ROADMAP.md'));
  assert.deepEqual(await remote.requests(end, 'ROADMAP.md'), local.requests(end, 'ROADMAP.md'));
  assert.equal(await remote.dayOf(end!), local.dayOf(end!));
  await assert.rejects(remote.commits({ kind: 'refs', from: 'v9', to: 'HEAD' }, [], [], 10), /No tag, branch or commit called "v9" in acme\/spoke/);
});

test('listings stop at a hard cap of pages, and file names are looked up for a capped number of commits', async () => {
  let lists = 0;
  let details = 0;
  const fake = (async (input: string) => {
    const url = new URL(input);
    if (url.pathname.endsWith('/commits')) {
      lists++;
      const page = Number(url.searchParams.get('page'));
      return Response.json(Array.from({ length: 100 }, (_, i) => ({ sha: `${String(page).padStart(4, '0')}${String(i).padStart(3, '0')}`.padEnd(40, 'a'), parents: [{ sha: 'x' }], commit: { message: `feat: change ${page}-${i}`, author: { date: '2026-11-10T10:00:00Z' } } })));
    }
    details++;
    return Response.json({ files: [{ filename: 'src/a.ts' }] });
  }) as unknown as typeof fetch;
  const remote = new GitHubHistory(URL_, null, fake);
  assert.equal((await remote.commits(sprint, [], [], 250)).length, 250);
  assert.equal(lists, 3, 'only the pages needed');
  lists = details = 0;
  const all = await new GitHubHistory(URL_, null, fake).commits(sprint, ['src/'], [], 100000);
  assert.equal(lists, 30, 'never more than 30 pages');
  assert.equal(all.length, 3000);
  assert.equal(details, MAX_FILE_LOOKUPS);
  assert.deepEqual(all.at(-1)!.files, [], 'past the cap a commit has no file list, and counts as product work');
});

test('API errors say what to do, and never hold the token', async () => {
  const token = 'ghp_secret123';
  const answer = (status: number, headers: Record<string, string> = {}) => (async () => new Response('{}', { status, headers })) as unknown as typeof fetch;
  const cases: [typeof fetch, RegExp][] = [
    [answer(404), /acme\/spoke: repo not found on GitHub, or the token lacks access/],
    [answer(401), /GitHub rejected the token for acme\/spoke \(401\)/],
    [answer(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Date.UTC(2026, 10, 28, 12, 0) / 1000) }), /rate limit is used up for acme\/spoke\. It resets at 12:00 UTC\./],
    [answer(429), /rate limit/],
    [answer(403), /needs read access to the repository's contents/],
    [answer(500), /answered 500/],
    [(async () => { throw new Error(`connect failed with Bearer ${token}`); }) as unknown as typeof fetch, /Could not reach the GitHub API for acme\/spoke/],
    [(async () => { throw Object.assign(new Error('aborted'), { name: 'TimeoutError' }); }) as unknown as typeof fetch, /no answer within 20 seconds/],
  ];
  for (const [fake, message] of cases) {
    const error = await new GitHubHistory(URL_, token, fake).assertUsable(sprint).then(() => null, (e: Error) => e);
    assert.match(error?.message ?? '', message);
    assert.ok(!error!.message.includes(token), `no token in: ${error!.message}`);
  }
  const noToken = await new GitHubHistory(URL_, null, answer(404)).assertUsable().catch((e: Error) => e.message);
  assert.match(String(noToken), /For a private repository, set GITHUB_TOKEN/);
  const sent: string[] = [];
  const ok = (async (_: string, init: RequestInit) => (sent.push((init.headers as Record<string, string>).authorization ?? ''), Response.json({}))) as unknown as typeof fetch;
  await new GitHubHistory(URL_, token, ok).assertUsable();
  assert.deepEqual(sent, [`Bearer ${token}`]);
});

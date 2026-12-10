import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { normalize } from '../../src/config.ts';
import { fairShare, mergeNewestFirst, readSprint, uniqueHashes, withContext } from '../../src/review/sprint.ts';
import { commitLog } from '../../src/ai/prompt.ts';
import type { Commit } from '../../src/types.ts';
import { backendRepo, demoRepo, fakeGitHub, n8nRepo } from '../helpers.ts';

const range = { kind: 'dates' as const, from: '2026-11-03', until: '2026-11-16' };
const commit = (hash: string, date: string, repo?: string): Commit => ({ hash, date, subject: `change ${hash}`, body: '', files: [], product: true, ...(repo ? { repo } : {}) });

test('limits.commits is shared fairly: an equal part each, and what one leaves goes to the others', () => {
  const list = (n: number, p: string) => Array.from({ length: n }, (_, i) => commit(`${p}${i}`, '2026-11-10'));
  assert.deepEqual(fairShare([list(10, 'a'), list(10, 'b')], 6).map((l) => l.length), [3, 3]);
  assert.deepEqual(fairShare([list(1, 'a'), list(10, 'b'), list(10, 'c')], 9).map((l) => l.length), [1, 4, 4]);
  assert.deepEqual(fairShare([list(2, 'a'), list(3, 'b')], 100).map((l) => l.length), [2, 3]);
  assert.deepEqual(fairShare([list(5, 'a'), list(5, 'b')], 3).map((l) => l.length), [2, 1], 'never more than the limit');
  assert.equal(fairShare([list(5, 'a')], 3)[0]![2]!.hash, 'a2', 'the newest ones');
});

test('lists merge newest first, each keeping its own order', () => {
  const a = [commit('a1', '2026-11-12'), commit('a2', '2026-11-05')];
  const b = [commit('b1', '2026-11-12'), commit('b2', '2026-11-10'), commit('b3', '2026-11-01')];
  assert.deepEqual(mergeNewestFirst([a, b]).map((c) => c.hash), ['a1', 'b1', 'b2', 'a2', 'b3']);
});

test('short hashes that start the same in two repositories get longer, so the writer can tell them apart', async () => {
  const full: Record<string, string> = { abcdef1: 'abcdef1234567890', 'abcdef1 ': 'abcdef1299999999' };
  const one = commit('abcdef1', '2026-11-10', 'Web');
  const two = { ...commit('abcdef1', '2026-11-10', 'Api') };
  const other = commit('1234567', '2026-11-09', 'Web');
  const out = await uniqueHashes([one, two, other], (c) => full[c === two ? 'abcdef1 ' : c.hash] ?? c.hash);
  assert.deepEqual(out.map((c) => c.hash), ['abcdef123', 'abcdef129', '1234567']);
});

test('several repositories: each with its own settings, marked by name, merged and fetched per repository', async (t) => {
  const web = demoRepo();
  const api = backendRepo();
  const config = normalize({ productPaths: ['src/'], repos: [{ repo: web, name: 'Web' }, { repo: api, name: 'Api', productPaths: ['api/'], ignore: ['^docs'] }] }, web);
  const sprint = await readSprint(config, range);
  assert.equal(sprint.sources.length, 2);
  assert.equal(sprint.history.label, web, 'the roadmap and screenshots come from the first');
  const apiCommits = sprint.commits.filter((c) => c.repo === 'Api');
  assert.deepEqual(apiCommits.map((c) => c.subject), ['feat(stock): parts stock per branch', 'feat(sms): send a text message when a repair is done'], "the second repository's ignore works");
  assert.ok(apiCommits.every((c) => c.product), "and its productPaths");
  assert.ok(sprint.commits.every((c) => c.repo === 'Web' || c.repo === 'Api'));
  assert.deepEqual(sprint.commits.map((c) => c.date), [...sprint.commits.map((c) => c.date)].sort().reverse(), 'newest first');
  assert.match(commitLog(sprint.commits), /^[0-9a-f]{7,} 2026-11-10 \[Api\] feat\(stock\)/m);
  assert.equal(sprint.truncated, false);

  const capped = await readSprint(normalize({ repos: [web, api], limits: { commits: 4 } }, web), range);
  assert.match(capped.sources[1]!.name!, /^sprint-review-backend-/, "a repository's name is its folder's by default");
  assert.deepEqual(capped.sources.map((s) => capped.commits.filter((c) => c.repo === s.name).length), [2, 2], 'two each');
  assert.equal(capped.truncated, true);

  // Pull requests per repository, from each one's origin remote. In CI, GITHUB_REPOSITORY names the
  // checked-out repository and rightly wins for the first one: this test is about the remotes.
  const ci = process.env.GITHUB_REPOSITORY;
  delete process.env.GITHUB_REPOSITORY;
  t.after(() => {
    if (ci !== undefined) process.env.GITHUB_REPOSITORY = ci;
  });
  execFileSync('git', ['-C', web, 'remote', 'add', 'origin', 'https://github.com/acme/web.git']);
  execFileSync('git', ['-C', api, 'remote', 'add', 'origin', 'git@github.com:acme/api.git']);
  const asked: string[] = [];
  const fake = (async (url: string) => (asked.push(String(url)), Response.json([]))) as unknown as typeof fetch;
  await withContext(sprint, { ...config, github: { ...config.github, pullRequests: 'on' }, issues: { ...config.issues, max: 0 } }, fake, () => {});
  assert.ok(asked.some((u) => u.includes('/repos/acme/web/')) && asked.some((u) => u.includes('/repos/acme/api/')));
  assert.ok(asked.filter((u) => u.includes('/repos/acme/api/')).every((u) => apiCommits.some((c) => u.includes(`/commits/${c.hash}/`))), 'each commit is looked up in its own repository');

  // A bare #3 is an issue of the commit's own repository.
  asked.length = 0;
  const fixing = { ...sprint, commits: sprint.commits.map((c) => ({ ...c, body: 'Fixes #3' })) };
  await withContext(fixing, { ...config, github: { ...config.github, pullRequests: 'off' }, issues: { ...config.issues, github: 'on' } }, fake, () => {});
  assert.ok(asked.includes('https://api.github.com/repos/acme/web/issues/3') && asked.includes('https://api.github.com/repos/acme/api/issues/3'), asked.join('\n'));
});

test('a repository URL is read through the GitHub API; tags work on one repository only', async () => {
  const dir = demoRepo();
  const { fetch } = fakeGitHub(dir);
  const remote = await readSprint(normalize({ repo: 'github.com/acme/spoke' }, dir), range, { fetch });
  assert.ok(remote.history.remote);
  assert.deepEqual(remote.commits, (await readSprint(normalize({}, dir), range)).commits);
  await assert.rejects(readSprint(normalize({ repos: [dir, backendRepo()] }, dir), { kind: 'refs', from: 'v1', to: 'HEAD' }), /works on one repository/);
  const onBranch = await readSprint(normalize({ repo: 'https://github.com/acme/spoke', sprint: { branch: 'main' } }, dir), range, { fetch });
  assert.equal(onBranch.range.kind === 'dates' && onBranch.range.at, 'main', 'sprint.branch is the branch on GitHub');
});

test('an n8n-only review: onlyPaths leaves out other work, and each workflow change is described', async () => {
  const dir = n8nRepo();
  const config = normalize({ onlyPaths: ['workflows/'], n8n: { workflows: ['workflows/'] } }, dir);
  const sprint = await readSprint(config, range);
  assert.deepEqual(sprint.commits.map((c) => c.subject), ['Deleted 1 workflow', 'Updated 2 workflows'], 'the web commit and the one that only moved nodes are left out');
  assert.equal(sprint.truncated, false, 'leaving them out is no cut');
  const [deleted, updated] = sprint.commits.map((c) => c.body);
  assert.equal(deleted, 'Removed n8n workflow "Lead intake".');
  assert.equal(
    updated,
    'n8n workflow "Invoice sync": turned on; added "Notify finance" (Slack); renamed "Every day" to "Every hour"; changed "Every hour" (Schedule Trigger: rule).\n' +
      'New n8n workflow "Lead intake": 2 nodes, "Form submitted" (Form Trigger), "Create contact" (Hubspot).',
  );
  assert.doesNotMatch(commitLog(sprint.commits), /SECRET-KEY/);

  const { fetch } = fakeGitHub(dir);
  const remote = await readSprint(normalize({ repo: 'github.com/acme/spoke', onlyPaths: ['workflows/'], n8n: { workflows: ['workflows/'] } }, dir), range, { fetch });
  assert.deepEqual(remote.commits, sprint.commits, 'the same through the GitHub API');

  const everything = await readSprint(normalize({}, dir), range);
  assert.equal(everything.commits.length, 4, 'without onlyPaths every commit is read');
  assert.equal(everything.commits.find((c) => c.subject === 'Updated 1 workflow')!.body, '', 'and without n8n.workflows nothing is added');
  const perRepo = await readSprint(normalize({ onlyPaths: ['src/'], repos: [{ repo: dir, name: 'Flows', onlyPaths: ['workflows/'] }, { repo: backendRepo(), name: 'Api' }] }, dir), range);
  assert.deepEqual(perRepo.commits.filter((c) => c.repo === 'Flows').length, 3, "a repository's own onlyPaths");
  assert.deepEqual(perRepo.commits.filter((c) => c.repo === 'Api').length, 0, 'the top-level one for the others');
});

test('pull requests on auto without a token are skipped out loud, and only for a repository on GitHub', async () => {
  const dir = demoRepo();
  const config = normalize({ issues: { max: 0 } }, dir);
  const sprint = await readSprint(config, range);
  const asked: string[] = [];
  const fake = (async (url: string) => (asked.push(String(url)), Response.json([]))) as unknown as typeof fetch;
  const steps = async (env: Record<string, string>, c = config) => {
    const said: string[] = [];
    await withContext(sprint, c, fake, (m) => said.push(m), env);
    return said;
  };
  const skipped = 'Pull requests skipped: no GITHUB_TOKEN or GH_TOKEN, so the writer sees commit messages only';
  assert.deepEqual(await steps({}), [], 'nothing to say for a repository that is not on GitHub');
  assert.deepEqual(await steps({ GITHUB_REPOSITORY: 'acme/spoke' }), [skipped], 'GITHUB_REPOSITORY puts it on GitHub');
  execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'https://github.com/acme/spoke.git']);
  assert.deepEqual(await steps({}), [skipped]);
  assert.deepEqual(asked, [], 'and GitHub is not asked');
  assert.equal((await steps({ GH_TOKEN: 'x' }))[0], 'Reading pull requests from acme/spoke');
  assert.deepEqual(await steps({}, normalize({ issues: { max: 0 }, github: { pullRequests: false } }, dir)), [], 'nothing when they are off');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../../src/config.ts';
import { doctorChecks, issueChecks } from '../../src/surfaces/doctor.ts';
import { demoRepo } from '../helpers.ts';

test('doctor counts playwright-core with the installed Chrome as Playwright, as capture does', async () => {
  const dir = demoRepo();
  const lines = await doctorChecks(normalize({ screenshots: { source: 'capture', pages: { app: '/' } } }, dir), dir, {});
  const line = lines.find((l) => /Playwright is installed/.test(l.text));
  assert.ok(line?.ok, `doctor says: ${line?.text} ${line?.fix ?? ''}`);
  assert.match(line.text, /playwright-core, with your Chrome/);
});

test('doctor says whether the model looks at the pictures, and where they go', async () => {
  const dir = demoRepo();
  const texts = async (extra: Record<string, unknown>) => (await doctorChecks(normalize({ screenshots: { source: 'git', dir: 'shots' }, ...extra }, dir), dir, {})).map((l) => l.text).join('\n');
  assert.match(await texts({}), /screenshots.check is on: .* they are sent to anthropic\. Set screenshots.check: false to keep them here/);
  assert.match(await texts({ model: { provider: 'ollama', name: 'qwen2.5vl' } }), /they stay on this machine$/m);
  const off = await doctorChecks(normalize({ screenshots: { source: 'git', dir: 'shots', check: false } }, dir), dir, {});
  assert.ok(off.some((l) => l.ok && /screenshots.check is off: the model chooses pictures by name only/.test(l.text)));
  assert.doesNotMatch((await doctorChecks(normalize({}, dir), dir, {})).map((l) => l.text).join('\n'), /screenshots.check/, 'nothing without screenshots');
});

test('doctor says which changelog it found and whether GitHub releases are read', async () => {
  const dir = demoRepo();
  const line = async (extra: Record<string, unknown>, env: Record<string, string> = {}) => (await doctorChecks(normalize(extra, dir), dir, env)).find((l) => l.text.startsWith('Release notes:'))?.text;
  assert.equal(await line({}), 'Release notes: no changelog (looked for CHANGELOG.md, CHANGES.md, HISTORY.md), GitHub releases off (no GITHUB_TOKEN)');
  assert.equal(await line({ changelog: 'ROADMAP.md' }, { GITHUB_TOKEN: 'x' }), 'Release notes: changelog ROADMAP.md, GitHub releases on');
  assert.equal(await line({ changelog: false, github: { releases: false } }, { GITHUB_TOKEN: 'x' }), 'Release notes: changelog off, GitHub releases off');
});

test('doctor says which trackers issues come from and whether their tokens are set, never their values', async () => {
  const dir = demoRepo();
  const check = (issues: unknown, env: NodeJS.ProcessEnv) => issueChecks(normalize({ issues }, dir), env);
  assert.deepEqual(check(undefined, {}), [], 'GitHub issues wait for a token, and Linear and Jira are off');
  const gh = check(undefined, { GITHUB_TOKEN: 'gh-secret' });
  assert.match(gh[0]!.text, /^Issues are read from GitHub, at most 30 a run; .* sent to anthropic$/);
  const missing = check({ github: true, linear: ['ENG'], jira: true }, {});
  assert.match(missing[0]!.text, /GitHub, Linear \(ENG\), Jira/);
  assert.deepEqual(missing.filter((l) => !l.ok).map((l) => l.text), ['GITHUB_TOKEN is set for GitHub issues', 'LINEAR_API_KEY is set for Linear issues', 'Jira access for issues: JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN are not set']);
  const set = check({ linear: true, jira: true }, { LINEAR_API_KEY: 'lin-secret', JIRA_BASE_URL: 'https://acme.atlassian.net', JIRA_EMAIL: 'me@acme.test', JIRA_API_TOKEN: 'jira-secret' });
  assert.ok(set.every((l) => l.ok));
  assert.doesNotMatch(JSON.stringify([gh, set]), /secret/);
  assert.deepEqual(check({ max: 0, linear: true }, {}), [], 'max 0 turns issues off');
  const all = await doctorChecks(normalize({ issues: { linear: true } }, dir), dir, {});
  assert.ok(all.some((l) => !l.ok && l.text === 'LINEAR_API_KEY is set for Linear issues'), 'doctor includes the issue lines');
});

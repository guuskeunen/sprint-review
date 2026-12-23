import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalize } from '../../src/config.ts';
import { doctorChecks, issueChecks, type DoctorLine } from '../../src/surfaces/doctor.ts';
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

test('doctor checks the kit of screenshots.generate, and says the code it sends goes to the model', async () => {
  const dir = demoRepo();
  const generate = { kit: 'src/app.ts', scripts: 'gen', command: 'x', output: 'out' };
  const found = (await doctorChecks(normalize({ screenshots: { generate } }, dir), dir, {})).find((l) => /screenshots.generate/.test(l.text));
  assert.ok(found?.ok);
  assert.match(found.text, /src\/app\.ts: .* sent to anthropic/);
  const missing = (await doctorChecks(normalize({ screenshots: { generate: { ...generate, kit: 'nope.ts' } } }, dir), dir, {})).find((l) => /screenshots.generate/.test(l.text));
  assert.equal(missing?.ok, false);
  assert.match(missing!.fix ?? '', /kit/);
});

test('doctor warns when the kit of screenshots.generate logs in to a site that is not this machine', async () => {
  const dir = demoRepo();
  const generate = { kit: 'kit.ts', scripts: 'gen', command: 'x', output: 'out' };
  const line = async (kit: string) => {
    writeFileSync(join(dir, 'kit.ts'), kit);
    return (await doctorChecks(normalize({ screenshots: { generate } }, dir), dir, {})).find((l) => /logs in to/.test(l.text));
  };
  const live = await line("await page.goto('https://demo.acme.io/login'); await page.fill('#password', process.env.PW!)\n");
  assert.ok(live?.ok && live.warning, 'a warning, not a failure');
  assert.match(live.text, /demo\.acme\.io, not this machine/);
  assert.match(live.fix ?? '', /interact: look[\s\S]*deny/);
  assert.equal(await line("await page.goto('http://localhost:3000/login')\n"), undefined);
});

test('doctor says which changelog it found and whether GitHub releases are read', async () => {
  const dir = demoRepo();
  const line = async (extra: Record<string, unknown>, env: Record<string, string> = {}) => (await doctorChecks(normalize(extra, dir), dir, env)).find((l) => l.text.startsWith('Release notes:'))?.text;
  assert.equal(await line({}), 'Release notes: no changelog (looked for CHANGELOG.md, CHANGES.md, HISTORY.md), GitHub releases off (no GITHUB_TOKEN)');
  assert.equal(await line({ changelog: 'ROADMAP.md' }, { GITHUB_TOKEN: 'x' }), 'Release notes: changelog ROADMAP.md, GitHub releases on');
  assert.equal(await line({ changelog: false, github: { releases: false } }, { GITHUB_TOKEN: 'x' }), 'Release notes: changelog off, GitHub releases off');
});

/** Gemini behind a fake fetch: the free model list, and chat calls answered by `answer`, which sees the tool and whether a picture came. */
function fakeGemini(answer: (tool: string, picture: boolean) => { status?: number; body: unknown }) {
  const calls: { tool: string; picture: boolean }[] = [];
  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    if (String(url).endsWith('/models')) return Response.json({ data: [{ id: 'models/gemini-3.6-flash' }] });
    const body = JSON.parse(String(init?.body)) as { tools: { function: { name: string } }[]; messages: { content: unknown }[] };
    const tool = body.tools[0]!.function.name;
    const picture = JSON.stringify(body.messages).includes('image_url');
    calls.push({ tool, picture });
    const { status = 200, body: out } = answer(tool, picture);
    return new Response(JSON.stringify(out), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { calls, fetchImpl };
}

const toolAnswer = (tool: string, args: Record<string, unknown>) => ({
  body: { model: 'gemini-3.6-flash', choices: [{ message: { tool_calls: [{ function: { name: tool, arguments: JSON.stringify(args) } }] } }], usage: { prompt_tokens: 80, completion_tokens: 6 } },
});
const geminiConfig = (dir: string, extra: Record<string, unknown> = {}) => normalize({ model: { provider: 'gemini', name: 'gemini-3.6-flash', fallback: 'gemini-3.5-flash-lite' }, ...extra }, dir);
const ENV = { GEMINI_API_KEY: 'test-key' };
const liveLines = (lines: DoctorLine[]) => lines.filter((l) => l.text.startsWith('Live check'));

test('doctor makes no model call without live', async () => {
  const dir = demoRepo();
  const gemini = fakeGemini((tool) => toolAnswer(tool, { ok: true }));
  const lines = await doctorChecks(geminiConfig(dir, { screenshots: { source: 'git', dir: 'shots' } }), dir, ENV, gemini.fetchImpl);
  assert.equal(gemini.calls.length, 0);
  assert.deepEqual(liveLines(lines), []);
});

test('doctor --live proves the model answers through the tool and reads images, with the time and cost', async () => {
  const dir = demoRepo();
  const gemini = fakeGemini((tool) => toolAnswer(tool, tool === 'picture_color' ? { color: 'red' } : { ok: true }));
  const lines = liveLines(await doctorChecks(geminiConfig(dir, { screenshots: { source: 'git', dir: 'shots' } }), dir, ENV, gemini.fetchImpl, { live: true }));
  assert.deepEqual(gemini.calls, [{ tool: 'setup_check', picture: false }, { tool: 'picture_color', picture: true }]);
  assert.ok(lines.every((l) => l.ok), JSON.stringify(lines));
  assert.match(lines[0]!.text, /^Live check: gemini-3\.6-flash answers through the tool \(\d+\.\d s, cost <\$0\.01\)$/);
  assert.match(lines[1]!.text, /reads images/);
  // Without screenshots, or with screenshots.check off, one call is enough.
  const off = fakeGemini((tool) => toolAnswer(tool, { ok: true }));
  await doctorChecks(geminiConfig(dir, { screenshots: { source: 'git', dir: 'shots', check: false } }), dir, ENV, off.fetchImpl, { live: true });
  assert.equal(off.calls.length, 1);
});

test('doctor --live names an unknown model id, and does not hide it behind the fallback', async () => {
  const dir = demoRepo();
  const gemini = fakeGemini(() => ({ status: 404, body: [{ error: { code: 404, message: 'models/gemini-3.6-flash is not found for API version v1beta', status: 'NOT_FOUND' } }] }));
  const [line, ...rest] = liveLines(await doctorChecks(geminiConfig(dir), dir, ENV, gemini.fetchImpl, { live: true }));
  assert.equal(gemini.calls.length, 1, 'only the configured model is asked');
  assert.equal(rest.length, 0);
  assert.equal(line!.ok, false);
  assert.match(line!.text, /doesn't know the model gemini-3\.6-flash/);
  assert.match(line!.fix!, /model\.name.*-preview/);
});

test('doctor --live says when the key is rejected', async () => {
  const dir = demoRepo();
  const gemini = fakeGemini(() => ({ status: 400, body: [{ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }] }));
  const [line] = liveLines(await doctorChecks(geminiConfig(dir), dir, ENV, gemini.fetchImpl, { live: true }));
  assert.equal(line!.ok, false);
  assert.match(line!.text, /key was rejected/);
  assert.match(line!.fix!, /GEMINI_API_KEY/);
});

test('doctor --live says when the model does not read images', async () => {
  const dir = demoRepo();
  const gemini = fakeGemini((tool, picture) => (picture ? { status: 400, body: { error: { message: 'This model does not support image input.' } } } : toolAnswer(tool, { ok: true })));
  const lines = liveLines(await doctorChecks(geminiConfig(dir, { screenshots: { source: 'git', dir: 'shots' } }), dir, ENV, gemini.fetchImpl, { live: true }));
  assert.equal(lines.length, 2);
  assert.equal(lines[0]!.ok, true);
  assert.equal(lines[1]!.ok, false);
  assert.match(lines[1]!.text, /could not read a picture/);
  assert.match(lines[1]!.fix!, /reads images, or set screenshots\.check: false/);
  // A model that answers but makes up the color can't see the picture either.
  const blind = fakeGemini((tool) => toolAnswer(tool, tool === 'picture_color' ? { color: 'white' } : { ok: true }));
  const [, guess] = liveLines(await doctorChecks(geminiConfig(dir, { screenshots: { source: 'git', dir: 'shots' } }), dir, ENV, blind.fetchImpl, { live: true }));
  assert.equal(guess!.ok, false);
  assert.match(guess!.text, /called a red picture white/);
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

test('doctor warns when pull requests on auto will be skipped for want of a token, without failing', async () => {
  const dir = demoRepo();
  const prLine = async (env: Record<string, string>, extra: Record<string, unknown> = {}) => (await doctorChecks(normalize(extra, dir), dir, env)).find((l) => /pull requests/i.test(l.text));
  assert.equal(await prLine({}), undefined, 'nothing for a repository that is not on GitHub');
  execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'https://github.com/acme/spoke.git']);
  const skipped = await prLine({});
  assert.equal(skipped?.text, 'Pull requests: skipped, no GITHUB_TOKEN or GH_TOKEN, so the writer sees commit messages only');
  assert.equal(skipped.ok, true, 'a warning, not a failure');
  assert.equal(skipped.warning, true);
  assert.match(skipped.fix!, /gh auth token/);
  assert.deepEqual(await prLine({ GH_TOKEN: 'x' }), { ok: true, text: 'Pull requests: read from acme/spoke' });
  assert.equal(await prLine({}, { github: { pullRequests: false } }), undefined, 'nothing when they are off');
  assert.deepEqual(await prLine({}, { github: { pullRequests: true } }), { ok: false, text: 'GITHUB_TOKEN is set for pull requests', fix: 'Export GITHUB_TOKEN or GH_TOKEN (gh auth token prints one), or set github.pullRequests: auto.' });
});

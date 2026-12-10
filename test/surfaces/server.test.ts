import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { basename, dirname } from 'node:path';
import { startServer, repoOf, requestConfig } from '../../src/surfaces/server.ts';
import { demoRepo, fakeGitHub, FakeModel } from '../helpers.ts';
import { readSprint } from '../../src/review/sprint.ts';
import { openHistory } from '../../src/git/remote.ts';

const TOKEN = 'test-token-123';
const body = (repo: string, extra: Record<string, unknown> = {}) => ({ repo, since: '2026-11-03', until: '2026-11-16', config: { product: { name: 'Spoke', description: 'a bike repair app' } }, ...extra });

async function withServer(run: (call: (path: string, init?: RequestInit) => Promise<Response>, repo: string) => Promise<void>, options: { token?: string | null } = {}) {
  const dir = demoRepo();
  const token = options.token === undefined ? TOKEN : options.token;
  const server = await startServer({ port: 0, host: '127.0.0.1', token, configFile: null, reposRoot: dirname(dir), model: () => new FakeModel(), fetch: (async () => new Response('{}', { status: 404 })) as typeof fetch });
  const call = (path: string, init: RequestInit = {}) => fetch(new URL(path, server.url), { ...init, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers as Record<string, string> | undefined) } });
  try {
    await run(call, basename(dir));
  } finally {
    await server.close();
  }
}

test('a POST with a repository and a range gives the review, and its deck and summary as files', async () => {
  await withServer(async (call, repo) => {
    const res = await call('/reviews', { method: 'POST', body: JSON.stringify(body(repo)) });
    assert.equal(res.status, 200);
    const job = (await res.json()) as { id: string; status: string; review: { headline: string; themes: unknown[]; markdown: string }; files: Record<string, string> };
    assert.equal(job.status, 'done');
    assert.equal(job.review.headline, 'The front desk sees a whole customer on one page');
    assert.ok(job.review.themes.length > 0);
    assert.match(job.review.markdown, /^# Sprint review/);
    const deck = await call(job.files.deck!);
    assert.equal(deck.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.match(await deck.text(), /data-ref="headline"/);
    assert.equal((await call(job.files.markdown!)).status, 200);
    assert.equal((await call(`/reviews/${job.id}`)).status, 200, 'and it can be read again');
  });
});

test('with ?wait=false the answer comes at once, and the review can be read when it is done', async () => {
  await withServer(async (call, repo) => {
    const res = await call('/reviews?wait=false', { method: 'POST', body: JSON.stringify(body(repo)) });
    assert.equal(res.status, 202);
    const { id, self } = (await res.json()) as { id: string; self: string };
    let status = '';
    for (let i = 0; i < 100 && status !== 'done'; i++) {
      status = ((await (await call(self)).json()) as { status: string }).status;
      if (status !== 'done') await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(status, 'done');
    assert.equal((await call(`/reviews/${id}/review.json`)).status, 200);
  });
});

test('every call but /health needs the token, and no token means this computer only', async () => {
  await withServer(async (call, repo) => {
    assert.equal((await fetch(new URL('/health', (await call('/health')).url))).status, 200);
    const res = await call('/reviews', { method: 'POST', body: JSON.stringify(body(repo)), headers: { authorization: 'Bearer wrong' } });
    assert.equal(res.status, 401);
    assert.match(((await res.json()) as { error: string }).error, /SPRINT_REVIEW_TOKEN/);
  });
  await assert.rejects(startServer({ port: 0, host: '0.0.0.0', token: null, configFile: null, reposRoot: null }), /Set SPRINT_REVIEW_TOKEN/);
});

test('without a token, other websites in the browser can\'t start or read a review', async () => {
  await withServer(async (call, repo) => {
    const review = JSON.stringify(body(repo));
    const { port } = new URL((await call('/health')).url);
    // DNS rebinding: a foreign name that points at 127.0.0.1. fetch() can't set Host, so ask with node:http.
    const asHost = (host: string) =>
      new Promise<number>((ok, fail) => {
        const req = request({ host: '127.0.0.1', port, path: '/reviews', method: 'POST', headers: { host, 'content-type': 'application/json' } }, (res) => {
          res.resume();
          ok(res.statusCode!);
        });
        req.on('error', fail);
        req.end(review);
      });
    assert.equal(await asHost(`evil.example:${port}`), 403, 'a foreign Host');
    assert.equal(await asHost('127.0.0.1:1'), 403, 'another port');
    assert.equal((await call('/reviews', { method: 'POST', body: review, headers: { origin: 'https://evil.example' } })).status, 403, 'a foreign Origin');
    assert.equal((await call('/reviews', { method: 'POST', body: review, headers: { 'content-type': 'text/plain' } })).status, 415, 'a simple cross-site form or fetch');
    assert.equal((await call('/reviews', { method: 'POST', headers: { 'content-type': 'text/plain' } })).status, 415, 'even with no body');
    assert.equal((await call('/reviews', { method: 'POST', body: review, headers: { origin: `http://127.0.0.1:${port}` } })).status, 200, 'its own origin is fine');
    assert.equal((await call('/reviews', { method: 'POST', body: review })).status, 200, 'a JSON request from this computer works');
  }, { token: null });
});

test('a request names a repository inside the repos folder or on GitHub, never a path elsewhere', () => {
  const root = dirname(demoRepo());
  assert.throws(() => repoOf('../etc', root), /inside the server's repos folder/);
  assert.throws(() => repoOf('/etc', root), /inside the server's repos folder/);
  assert.throws(() => repoOf('nope-not-here', root), /No repository/);
  assert.equal(repoOf('github.com/acme/shop', null), 'https://github.com/acme/shop');
  assert.throws(() => repoOf('some-folder', null), /reads no local repositories/);
});

test('a request tells the sprint, but cannot change the model, keys or what is fetched', () => {
  const options = { configFile: null, reposRoot: null };
  assert.throws(() => requestConfig({ config: { model: { provider: 'openai' } } }, options), /may set only .* not model/);
  assert.throws(() => requestConfig({ config: { screenshots: { source: 'capture' } } }, options), /not screenshots/);
  assert.throws(() => requestConfig({ config: { brand: { from: 'http://169.254.169.254' } } }, options), /not brand/);
  assert.equal(requestConfig({ config: { language: 'Dutch', product: { name: 'Spoke' } } }, options).language, 'Dutch');
  assert.throws(() => requestConfig({ config: { language: 42 } }, options), (e: Error & { status?: number }) => e.status === 400);
});

test('clear answers for bad input and for a sprint without commits', async () => {
  await withServer(async (call, repo) => {
    const bad = await call('/reviews', { method: 'POST', body: '{not json' });
    assert.equal(bad.status, 400);
    const date = await call('/reviews', { method: 'POST', body: JSON.stringify(body(repo, { since: 'last week' })) });
    assert.equal(date.status, 400);
    const empty = await call('/reviews', { method: 'POST', body: JSON.stringify(body(repo, { since: '2020-01-01', until: '2020-01-14' })) });
    assert.equal(empty.status, 422);
    assert.match(((await empty.json()) as { error: string }).error, /No commits found/);
    assert.equal((await call('/reviews/00000000-0000-0000-0000-000000000000')).status, 404);
  });
});

test('a GitHub URL in a request is a repository read through the API, with no clone on the server', async () => {
  const config = requestConfig(body('github.com/acme/spoke'), { configFile: null, reposRoot: null });
  assert.equal(config.repo, 'https://github.com/acme/spoke');
  assert.ok(openHistory(config.repo, null).remote);
  const { fetch, calls } = fakeGitHub(demoRepo());
  const sprint = await readSprint(config, { kind: 'dates', from: '2026-11-03', until: '2026-11-16' }, { fetch });
  assert.ok(sprint.history.remote);
  assert.ok(sprint.commits.some((c) => c.subject.startsWith('feat(customers)')));
  assert.ok(calls.length > 0 && calls.every((c) => c.url.startsWith('https://api.github.com/repos/acme/spoke')));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ModelRequest } from '../../src/ai/model.ts';
import { googleCredentials, GoogleToken } from '../../src/ai/google-auth.ts';
import { clientFor, vertexBaseUrl } from '../../src/ai/providers.ts';
import { priceOf } from '../../src/ai/costs.ts';
import { normalize } from '../../src/config.ts';
import { doctorChecks } from '../../src/surfaces/doctor.ts';
import { demoRepo } from '../helpers.ts';

const request: ModelRequest = { system: 'sys', messages: ['a'], tool: { name: 'presentation', description: 'Deliver it.', input_schema: { type: 'object' } }, maxTokens: 100 };
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

function keyFile(extra: Record<string, unknown> = {}): string {
  const file = join(mkdtempSync(join(tmpdir(), 'vertex-')), 'key.json');
  writeFileSync(file, JSON.stringify({ type: 'service_account', project_id: 'acme-prod', client_email: 'deck@acme-prod.iam.gserviceaccount.com', private_key: pem, token_uri: 'https://oauth2.googleapis.com/token', ...extra }));
  return file;
}

const b64 = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

/** Google's token endpoint and Vertex's chat endpoint, recorded. Each token lives `lifetime` seconds. */
function google(lifetime = 3600) {
  const tokens: URLSearchParams[] = [];
  const chats: { url: string; authorization: string; body: any }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    if (String(url).startsWith('https://oauth2.googleapis.com/token')) {
      const form = new URLSearchParams(String(init.body));
      tokens.push(form);
      return Response.json({ access_token: `ya29.token-${tokens.length}`, expires_in: lifetime, token_type: 'Bearer' });
    }
    chats.push({ url: String(url), authorization: (init.headers as Record<string, string>).authorization!, body: JSON.parse(String(init.body)) });
    return Response.json({ model: 'google/gemini-3.8-flash', usage: { prompt_tokens: 3, completion_tokens: 2 }, choices: [{ message: { tool_calls: [{ function: { name: 'presentation', arguments: '{}' } }] } }] });
  }) as unknown as typeof fetch;
  return { tokens, chats, impl };
}

test('Vertex AI: the host follows the location', () => {
  assert.equal(vertexBaseUrl('acme-prod', 'global'), 'https://aiplatform.googleapis.com/v1/projects/acme-prod/locations/global/endpoints/openapi');
  assert.equal(vertexBaseUrl('acme-prod', 'eu'), 'https://aiplatform.eu.rep.googleapis.com/v1/projects/acme-prod/locations/eu/endpoints/openapi');
  assert.equal(vertexBaseUrl('acme-prod', 'us'), 'https://aiplatform.us.rep.googleapis.com/v1/projects/acme-prod/locations/us/endpoints/openapi');
  assert.equal(vertexBaseUrl('acme-prod', 'europe-west4'), 'https://europe-west4-aiplatform.googleapis.com/v1/projects/acme-prod/locations/europe-west4/endpoints/openapi');
});

test('Vertex AI signs in with a service account key alone, and asks for the model by its Gemini name', async () => {
  const g = google();
  const config = normalize({ model: { provider: 'vertex', name: 'gemini-3.8-flash', location: 'eu' } }, '/tmp').model;
  const answer = await clientFor(config, { GOOGLE_APPLICATION_CREDENTIALS: keyFile() }, g.impl).ask(request);
  assert.equal(g.chats[0]!.url, 'https://aiplatform.eu.rep.googleapis.com/v1/projects/acme-prod/locations/eu/endpoints/openapi/chat/completions', 'the project comes from the key');
  assert.equal(g.chats[0]!.authorization, 'Bearer ya29.token-1');
  assert.equal(g.chats[0]!.body.model, 'google/gemini-3.8-flash');
  assert.equal(g.chats[0]!.body.tool_choice, 'required');
  assert.equal(g.chats[0]!.body.reasoning_effort, 'low');
  // The token request is a JWT signed with the key, for the cloud-platform scope.
  const form = g.tokens[0]!;
  assert.equal(form.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
  const [head, claims, signature] = form.get('assertion')!.split('.');
  assert.equal(b64(head!).alg, 'RS256');
  assert.equal(b64(claims!).iss, 'deck@acme-prod.iam.gserviceaccount.com');
  assert.equal(b64(claims!).aud, 'https://oauth2.googleapis.com/token');
  assert.equal(b64(claims!).scope, 'https://www.googleapis.com/auth/cloud-platform');
  assert.ok(createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(publicKey, Buffer.from(signature!, 'base64url')));
  assert.ok(priceOf(config, answer.model, '2026-11-21'), 'a Vertex answer is priced by its Gemini name');
});

test('Vertex AI keeps a token while it lasts and gets a new one before it runs out', async () => {
  const g = google(3600);
  let now = 0;
  const token = new GoogleToken(googleCredentials({ GOOGLE_APPLICATION_CREDENTIALS: keyFile() }), g.impl, () => now);
  assert.equal(await token.get(), 'ya29.token-1');
  now = 30 * 60_000;
  assert.equal(await token.get(), 'ya29.token-1', 'half an hour in, the same token');
  now = 56 * 60_000;
  assert.equal(await token.get(), 'ya29.token-2', 'close to the hour, a fresh one');
  await Promise.all([token.get(), token.get()]);
  assert.equal(g.tokens.length, 2, 'calls at the same time share one token');
});

test('Vertex AI reads gcloud application default credentials, and the project from the config or environment', async () => {
  const home = mkdtempSync(join(tmpdir(), 'home-'));
  mkdirSync(join(home, '.config', 'gcloud'), { recursive: true });
  writeFileSync(join(home, '.config', 'gcloud', 'application_default_credentials.json'), JSON.stringify({ type: 'authorized_user', client_id: 'cid', client_secret: 'cs', refresh_token: 'rt' }));
  const g = google();
  const config = normalize({ model: { provider: 'vertex', name: 'gemini-3.8-flash', project: 'acme-dev' } }, '/tmp').model;
  await clientFor(config, { HOME: home }, g.impl).ask(request);
  assert.equal(g.tokens[0]!.get('grant_type'), 'refresh_token');
  assert.equal(g.tokens[0]!.get('refresh_token'), 'rt');
  assert.match(g.chats[0]!.url, /^https:\/\/aiplatform\.googleapis\.com\/v1\/projects\/acme-dev\/locations\/global\//, 'global by default');
  const fromEnv = google();
  await clientFor(normalize({ model: { provider: 'vertex', name: 'gemini-3.8-flash' } }, '/tmp').model, { HOME: home, GOOGLE_CLOUD_PROJECT: 'acme-env', GOOGLE_CLOUD_LOCATION: 'us-central1' }, fromEnv.impl).ask(request);
  assert.match(fromEnv.chats[0]!.url, /^https:\/\/us-central1-aiplatform\.googleapis\.com\/v1\/projects\/acme-env\/locations\/us-central1\//);
});

test('a model Vertex AI does not offer in the location says so, with the way out', async () => {
  const notHere = (async (url: string) => String(url).includes('oauth2')
    ? Response.json({ access_token: 't', expires_in: 3600 })
    : new Response('[{"error":{"code":404,"message":"Publisher Model `gemini-3.1-pro-preview` was not found","status":"NOT_FOUND"}}]', { status: 404 })) as unknown as typeof fetch;
  const dir = demoRepo();
  const config = normalize({ model: { provider: 'vertex', name: 'gemini-3.1-pro-preview', location: 'eu' } }, dir);
  const lines = await doctorChecks(config, dir, { GOOGLE_APPLICATION_CREDENTIALS: keyFile() }, notHere, { live: true });
  const live = lines.find((l) => /Live check/.test(l.text));
  assert.equal(live?.ok, false);
  assert.match(live!.text, /gemini-3\.1-pro-preview.*location eu/);
  assert.match(live!.fix ?? '', /model\.location: global/);
});

test('Vertex AI says what is missing: credentials, a project, a usable key type', () => {
  const empty = mkdtempSync(join(tmpdir(), 'home-'));
  const config = normalize({ model: { provider: 'vertex', name: 'gemini-3.8-flash' } }, '/tmp').model;
  assert.throws(() => clientFor(config, { HOME: empty }), /GOOGLE_APPLICATION_CREDENTIALS/);
  assert.throws(() => clientFor(config, { GOOGLE_APPLICATION_CREDENTIALS: keyFile({ project_id: undefined }) }), /model\.project/);
  assert.throws(() => clientFor(config, { GOOGLE_APPLICATION_CREDENTIALS: keyFile({ type: 'external_account' }) }), /external_account/);
  assert.throws(() => normalize({ model: { provider: 'vertex', name: 'g', location: 'eu west' } }, '/tmp'), /model\.location/);
  assert.throws(() => normalize({ model: { provider: 'vertex', name: 'g', baseUrl: 'https://x.example' } }, '/tmp'), /baseUrl is not used for vertex/);
  assert.throws(() => normalize({ model: { provider: 'gemini', name: 'g', location: 'eu' } }, '/tmp'), /only for vertex/);
});

test('doctor signs in to Vertex AI for free and names the account, project and location', async () => {
  const dir = demoRepo();
  const g = google();
  const lines = await doctorChecks(normalize({ model: { provider: 'vertex', name: 'gemini-3.8-flash', location: 'eu' } }, dir), dir, { GOOGLE_APPLICATION_CREDENTIALS: keyFile() }, g.impl);
  const line = lines.find((l) => /Vertex AI/.test(l.text));
  assert.ok(line?.ok, `doctor says: ${line?.text} ${line?.fix ?? ''}`);
  assert.match(line.text, /deck@acme-prod\.iam\.gserviceaccount\.com.*acme-prod.*eu/);
  assert.equal(g.chats.length, 0, 'no model call without --live');
  const missing = (await doctorChecks(normalize({ model: { provider: 'vertex', name: 'gemini-3.8-flash' } }, dir), dir, { HOME: dir }, g.impl)).find((l) => /Vertex AI|Google/.test(l.text));
  assert.equal(missing?.ok, false);
  assert.match(missing!.fix ?? '', /GOOGLE_APPLICATION_CREDENTIALS/);
});

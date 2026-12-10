import { pointText } from '../types.ts';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';
import YAML from 'yaml';
import { ConfigError, normalize, type Config } from '../config.ts';
import { generate, NothingToReview, rangeFor } from '../review/generate.ts';
import { writeOutputs, type Written } from '../review/output.ts';
import { GitError } from '../git/history.ts';
import { ModelError, type ModelClient } from '../ai/model.ts';
import { clientFor } from '../ai/providers.ts';
import { withBrand } from '../brand/google-fonts.ts';

/**
 * sprint-review as a web service, for tools that call other tools over HTTP (n8n, Make, Zapier,
 * Power Automate, a cron job with curl): POST a repository and a range, get the review back.
 * It runs the same generate() as the CLI. The server's own config and environment decide the
 * model, its key, screenshots and brand; a request only says which repository, which range, and
 * how to tell it (product, audience, language).
 */

export interface ServeOptions {
  port: number;
  host: string;
  /** Required unless the server only listens on this computer: requests send it as a Bearer token. */
  token: string | null;
  /** The server's config file; null for the defaults. */
  configFile: string | null;
  /** Local repositories a request may name, by folder name inside this folder. */
  reposRoot: string | null;
  /** Reviews that run at the same time; more wait in line. */
  parallel?: number;
  /** For tests: the model and the fetch the runs use. */
  model?: (config: Config) => ModelClient;
  fetch?: typeof fetch;
  log?: (line: string) => void;
}

export interface RunningServer {
  url: string;
  server: Server;
  close(): Promise<void>;
}

interface Job {
  id: string;
  status: 'waiting' | 'running' | 'done' | 'failed';
  created: number;
  steps: string[];
  dir: string;
  files?: Written;
  result?: Record<string, unknown>;
  error?: { status: number; message: string };
  done: Promise<void>;
}

/** The keys a request may set in the config: how to tell the sprint, never what to call or send. */
const REQUEST_KEYS = ['product', 'organization', 'audience', 'language', 'goal', 'presenter', 'productPaths', 'ignore', 'sprint'] as const;
const MAX_BODY = 64 * 1024;
/** Jobs waiting beyond the ones running: more gets 429. */
const MAX_WAITING = 10;
/** Finished jobs are kept this long, then removed with their files. */
const KEEP_MS = 24 * 3600_000;
const MAX_JOBS = 100;

export class RequestError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Starts the server. Refuses to listen beyond this computer without a token. */
export async function startServer(options: ServeOptions): Promise<RunningServer> {
  if (!options.token && !isLoopbackHost(options.host)) {
    throw new ConfigError(`Set SPRINT_REVIEW_TOKEN before listening on ${options.host}: anyone who can reach the server could otherwise spend your model credits. Or listen on 127.0.0.1 only.`);
  }
  const jobs = new Map<string, Job>();
  const queue = lineOf(options.parallel ?? 1);
  const work = join(tmpdir(), `sprint-review-serve-${process.pid}`);
  const log = options.log ?? (() => {});
  const server = createServer((req, res) => {
    handle(req, res, { options, jobs, queue, work, log }).catch((e: unknown) => {
      const status = e instanceof RequestError ? e.status : 500;
      if (status === 500) log(`error: ${(e as Error).message}`);
      json(res, status, { error: status === 500 ? 'Something went wrong on the server; its log says what.' : (e as Error).message });
    });
  });
  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(options.port, options.host, () => ok());
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : options.port;
  const sweep = setInterval(() => forgetOld(jobs), 3600_000);
  sweep.unref();
  return {
    url: `http://${options.host.includes(':') ? `[${options.host}]` : options.host}:${port}/`,
    server,
    close: async () => {
      clearInterval(sweep);
      await new Promise<void>((ok) => {
        server.close(() => ok());
        server.closeAllConnections();
      });
      rmSync(work, { recursive: true, force: true });
    },
  };
}

interface Ctx {
  options: ServeOptions;
  jobs: Map<string, Job>;
  queue: Line;
  work: string;
  log: (line: string) => void;
}

async function handle(req: IncomingMessage, res: ServerResponse, ctx: Ctx): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (!ctx.options.token) {
    // No token: only this computer may ask, and not a website open in its browser (a cross-site
    // request, or a foreign name pointed at 127.0.0.1). Such a page can't send a JSON content type without CORS, which this server never allows.
    const port = req.socket.localPort ?? 0;
    if (!isOwnAddress(req.headers.host ?? '', port)) throw new RequestError(403, 'Wrong host: without SPRINT_REVIEW_TOKEN the server answers only requests to this computer.');
    if (req.headers.origin !== undefined && !isOwnAddress(req.headers.origin, port)) throw new RequestError(403, 'Requests from other websites are refused.');
    if ((req.method === 'POST' || req.method === 'PUT') && !/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) throw new RequestError(415, 'Send the request as JSON, with Content-Type: application/json.');
  }
  if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { ok: true });
  if (!authorized(req, ctx.options.token)) throw new RequestError(401, 'Send the server token as Authorization: Bearer <SPRINT_REVIEW_TOKEN>.');
  if (req.method === 'POST' && url.pathname === '/reviews') return startReview(req, res, url, ctx);
  const m = /^\/reviews\/([0-9a-f-]{36})(?:\/(deck\.html|review\.md|review\.json|checks\.md|deck\.pptx))?$/.exec(url.pathname);
  if (req.method === 'GET' && m) {
    const job = ctx.jobs.get(m[1]!);
    if (!job) throw new RequestError(404, 'No review with this id: it may be older than a day.');
    if (!m[2]) return json(res, 200, describe(job));
    return sendFile(res, job, m[2]);
  }
  throw new RequestError(404, 'Not found. POST /reviews starts a review; GET /reviews/<id> shows it.');
}

/** POST /reviews: with ?wait=false the answer is 202 at once; otherwise it comes when the review is done. */
async function startReview(req: IncomingMessage, res: ServerResponse, url: URL, ctx: Ctx): Promise<void> {
  if (ctx.queue.waiting() >= MAX_WAITING) throw new RequestError(429, 'Too many reviews waiting. Try again in a few minutes.');
  const body = await readBody(req);
  const config = requestConfig(body, ctx.options);
  const range = rangeOf(body, config);
  const job = newJob(ctx);
  job.done = ctx.queue.run(() => runJob(job, config, range, ctx));
  ctx.log(`review ${job.id} queued for ${config.product.name}`);
  if (url.searchParams.get('wait') === 'false') return json(res, 202, describe(job));
  await job.done;
  json(res, job.status === 'done' ? 200 : (job.error?.status ?? 500), describe(job));
}

async function runJob(job: Job, base: Config, range: ReturnType<typeof rangeFor>, ctx: Ctx): Promise<void> {
  job.status = 'running';
  try {
    const config = await withBrand(base, ctx.options.fetch);
    const model = ctx.options.model ? ctx.options.model(config) : clientFor(config.model);
    const result = await generate(config, { model, range, fetch: ctx.options.fetch, onStep: (s) => job.steps.push(s) });
    job.files = await writeOutputs(result.review, config, job.dir);
    const r = result.review;
    job.result = {
      title: r.title,
      period: r.period,
      from: r.from,
      until: r.until,
      headline: r.headline,
      themes: r.themes.map((t) => ({ title: t.title, effect: t.effect, points: t.points.map(pointText) })),
      alsoShipped: r.alsoShipped ?? [],
      underTheHood: r.underTheHood.map((h) => h.text),
      questions: r.questions,
      checks: r.checks,
      markdown: readFileSync(job.files.markdown ?? job.files.checks, 'utf8'),
      usage: result.usage,
      cost: result.cost,
      models: result.models,
    };
    job.status = 'done';
    ctx.log(`review ${job.id} done: ${r.themes.length} themes`);
  } catch (e) {
    job.status = 'failed';
    job.error = failure(e);
    ctx.log(`review ${job.id} failed: ${job.error.message}`);
  }
}

/** What went wrong, said for the caller; anything unexpected stays in the server's log. */
function failure(e: unknown): { status: number; message: string } {
  const message = (e as Error).message;
  if (e instanceof NothingToReview) return { status: 422, message };
  if (e instanceof ConfigError || e instanceof GitError || e instanceof RequestError) return { status: e instanceof RequestError ? e.status : 400, message };
  if (e instanceof ModelError) return { status: 502, message };
  return { status: 500, message: 'The review failed on the server; its log says why.' };
}

/** The server's config with what the request may change, checked like any config. */
export function requestConfig(body: Record<string, unknown>, options: Pick<ServeOptions, 'configFile' | 'reposRoot'>): Config {
  const raw = options.configFile ? readConfigFile(options.configFile) : {};
  const own = body.config === undefined ? {} : body.config;
  if (typeof own !== 'object' || own === null || Array.isArray(own)) throw new RequestError(400, 'config must be an object.');
  const refused = Object.keys(own).filter((k) => !(REQUEST_KEYS as readonly string[]).includes(k));
  if (refused.length) throw new RequestError(400, `A request may set only ${REQUEST_KEYS.join(', ')} in config, not ${refused.join(', ')}: the rest is the server's own config.`);
  const root = options.configFile ? resolve(options.configFile, '..') : process.cwd();
  const merged: Record<string, unknown> = { ...raw, ...own };
  if (body.repo !== undefined) merged.repo = repoOf(body.repo, options.reposRoot);
  else if (options.reposRoot) throw new RequestError(400, 'Name the repository: "repo" is a folder in the server\'s repos folder, or a GitHub URL.');
  try {
    return normalize(merged, root);
  } catch (e) {
    throw e instanceof ConfigError ? new RequestError(400, e.message) : e;
  }
}

/** A GitHub URL as given; otherwise a folder name inside the repos folder, never a path elsewhere. */
export function repoOf(value: unknown, reposRoot: string | null): string {
  if (typeof value !== 'string' || !value.trim()) throw new RequestError(400, 'repo must be text: a folder name or a GitHub URL.');
  const repo = value.trim();
  if (/^(https:\/\/)?github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(repo)) return repo.startsWith('https://') ? repo : `https://${repo}`;
  if (!reposRoot) throw new RequestError(400, 'This server reads no local repositories: start it with --repos <folder>, or send a GitHub URL.');
  const dir = resolve(reposRoot, repo);
  const inside = relative(resolve(reposRoot), dir);
  if (!inside || inside.startsWith('..') || isAbsolute(inside) || isAbsolute(repo)) throw new RequestError(400, 'repo must be a folder inside the server\'s repos folder.');
  if (!existsSync(dir)) throw new RequestError(404, `No repository "${repo}" in the server's repos folder.`);
  return dir;
}

function rangeOf(body: Record<string, unknown>, config: Config): ReturnType<typeof rangeFor> {
  const text = (k: string) => {
    const v = body[k];
    if (v !== undefined && typeof v !== 'string') throw new RequestError(400, `${k} must be text.`);
    return v;
  };
  try {
    return rangeFor({ since: text('since'), until: text('until'), from: text('from'), to: text('to') }, config.sprint.days);
  } catch (e) {
    throw new RequestError(400, (e as Error).message);
  }
}

function readConfigFile(file: string): Record<string, unknown> {
  const text = readFileSync(file, 'utf8');
  const raw = extname(file) === '.json' ? JSON.parse(text) : YAML.parse(text);
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

function newJob(ctx: Ctx): Job {
  forgetOld(ctx.jobs);
  const id = randomUUID();
  const dir = join(ctx.work, id);
  mkdirSync(dir, { recursive: true });
  const job: Job = { id, status: 'waiting', created: Date.now(), steps: [], dir, done: Promise.resolve() };
  ctx.jobs.set(id, job);
  return job;
}

/** What GET /reviews/<id> answers: the status, and when done the review and links to its files. */
function describe(job: Job): Record<string, unknown> {
  const base = `/reviews/${job.id}`;
  const links = job.files
    ? Object.fromEntries(
        Object.entries({ deck: 'deck.html', markdown: 'review.md', review: 'review.json', checks: 'checks.md', pptx: 'deck.pptx' })
          .filter(([k]) => (k === 'markdown' ? job.files!.markdown : k === 'pptx' ? job.files!.pptx : true))
          .map(([k, f]) => [k, `${base}/${f}`]),
      )
    : undefined;
  return { id: job.id, status: job.status, steps: job.steps, ...(job.result ? { review: job.result, files: links } : {}), ...(job.error ? { error: job.error.message } : {}), self: base };
}

const TYPES: Record<string, string> = { 'deck.html': 'text/html; charset=utf-8', 'review.md': 'text/markdown; charset=utf-8', 'checks.md': 'text/markdown; charset=utf-8', 'review.json': 'application/json', 'deck.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };

function sendFile(res: ServerResponse, job: Job, name: string): void {
  if (job.status !== 'done' || !job.files) throw new RequestError(409, `The review is ${job.status}, so it has no files yet.`);
  const file = join(job.dir, name);
  if (!existsSync(file)) throw new RequestError(404, `This review has no ${name}${name === 'deck.pptx' ? ': install pptxgenjs on the server' : ''}.`);
  res.writeHead(200, { 'content-type': TYPES[name]!, 'content-disposition': `${name === 'deck.html' ? 'inline' : 'attachment'}; filename="${name}"`, 'x-content-type-options': 'nosniff' });
  res.end(readFileSync(file));
}

function forgetOld(jobs: Map<string, Job>): void {
  const old = [...jobs.values()].filter((j) => (j.status === 'done' || j.status === 'failed') && Date.now() - j.created > KEEP_MS);
  const extra = [...jobs.values()].filter((j) => j.status === 'done' || j.status === 'failed').slice(0, Math.max(0, jobs.size - MAX_JOBS));
  for (const j of new Set([...old, ...extra])) {
    rmSync(j.dir, { recursive: true, force: true });
    jobs.delete(j.id);
  }
}

function authorized(req: IncomingMessage, token: string | null): boolean {
  if (!token) return true;
  const given = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host === '::1' || /^127\./.test(host);
}

/** Whether a Host or Origin header names this computer at this port, over http. */
export function isOwnAddress(value: string, port: number): boolean {
  try {
    const url = new URL(value.includes('://') ? value : `http://${value}`);
    return url.protocol === 'http:' && isLoopbackHost(url.hostname.replace(/^\[|\]$/g, '')) && Number(url.port || 80) === port;
  } catch {
    return false;
  }
}

function json(res: ServerResponse, status: number, value: unknown): void {
  if (res.headersSent) return void res.end();
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(value, null, 2));
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((ok, fail) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        fail(new RequestError(413, 'The request is too large.'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) return ok({});
      try {
        const v = JSON.parse(text) as unknown;
        if (!v || typeof v !== 'object' || Array.isArray(v)) return fail(new RequestError(400, 'Send a JSON object.'));
        ok(v as Record<string, unknown>);
      } catch {
        fail(new RequestError(400, 'The request is not JSON.'));
      }
    });
    req.on('error', fail);
  });
}

interface Line {
  run(task: () => Promise<void>): Promise<void>;
  waiting(): number;
}

/** At most `n` tasks at a time; the others wait in order. */
function lineOf(n: number): Line {
  let running = 0;
  const waiting: (() => void)[] = [];
  const next = () => {
    if (running >= n) return;
    const go = waiting.shift();
    if (go) go();
  };
  return {
    waiting: () => waiting.length,
    run: (task) =>
      new Promise<void>((done) => {
        waiting.push(() => {
          running++;
          task().finally(() => {
            running--;
            done();
            next();
          });
        });
        next();
      }),
  };
}

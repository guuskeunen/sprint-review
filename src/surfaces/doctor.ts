import { BROWSER_FIX, browserProblem, loadPlaywright } from '../screens/capture.ts';
import { kitLogsInElsewhere } from '../screens/generated.ts';
import { sprintRange } from '../review/generate.ts';
import { missedWork, sourcesOf } from '../review/sprint.ts';
import { existsSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import type { Config, TrackerConfig } from '../config.ts';
import { githubRepo, githubToken } from '../git/github.ts';
import { jiraAccess } from '../issues/jira.ts';
import { History, localDay, pathsTouched, type RepoHistory } from '../git/history.ts';
import type { Commit } from '../types.ts';
import { findChangelog } from '../git/releases.ts';
import { bedrockAuth, clientFor, isLocal, keyEnvFor, PRESETS, vertexTarget } from '../ai/providers.ts';
import { GoogleToken } from '../ai/google-auth.ts';
import { ModelError, refusesTools, type ModelClient, type ModelRequest } from '../ai/model.ts';
import { forModel } from '../ai/pictures.ts';
import { dollars, priceOf } from '../ai/costs.ts';
import sharp from 'sharp';
import { brandFromWebsite, isWebsite } from '../brand/website.ts';

export interface DoctorLine {
  ok: boolean;
  /** Fine to run, but worth knowing: shown with its fix, and does not fail doctor. */
  warning?: boolean;
  text: string;
  fix?: string;
}

export interface DoctorOptions {
  /** Also make one or two tiny model calls (a fraction of a cent), to prove the model answers. */
  live?: boolean;
}

/** Everything that has to be right before generate can work, as a list the CLI and the MCP server both show. */
export async function doctorChecks(config: Config, cwd = process.cwd(), env = process.env, fetchImpl: typeof fetch = fetch, options: DoctorOptions = {}): Promise<DoctorLine[]> {
  const lines: DoctorLine[] = [];
  const add = (ok: boolean, text: string, fix?: string) => lines.push({ ok, text, ...(ok || !fix ? {} : { fix }) });
  // The sprint a review would cover now, in every repository: a shallow clone that reaches back far enough is fine.
  const token = githubToken(env);
  let sources: ReturnType<typeof sourcesOf> = [];
  try {
    sources = sourcesOf(config, sprintRange(config.sprint.days), { token, fetch: fetchImpl });
  } catch (e) {
    add(false, (e as Error).message);
  }
  for (const { history, range, name, productPaths, ignore } of sources) {
    try {
      await history.assertUsable(range);
      const at = range.kind === 'dates' && range.at ? `, sprint read on ${range.at}` : '';
      const where = history.remote ? `${history.label} through the GitHub API${token ? '' : ' (no GITHUB_TOKEN: public repositories only, with a low rate limit)'}` : relative(cwd, history.label) || '.';
      add(true, `Git history readable in ${name ? `${name}, ` : ''}${where}${at}`);
      // Release notes come from the first repository only.
      if (history === sources[0]!.history) add(true, await releaseNotesLine(config, history, history.remote ? ((await history.ends(range)).end ?? 'HEAD') : range.kind === 'dates' ? (range.at ?? 'HEAD') : 'HEAD', env));
      const missed = history instanceof History ? missedWork(range, config, history) : null;
      if (missed) add(false, missed.replace(/ Pass --to.*$/, ''), 'Set sprint.branch in the config, or pass --to with that branch.');
      if (history instanceof History) {
        const product = productLine(await history.commits(range, productPaths, ignore, config.limits.commits, config.nonProductTypes), productPaths);
        if (product) lines.push(product);
      }
    } catch (e) {
      add(false, (e as Error).message, history.remote ? 'Check the repository URL, and that GITHUB_TOKEN can read its contents.' : 'Run inside a git repository, or set repo in the config.');
    }
  }
  const s = config.screenshots;
  if (s.source === 'folder') add(existsSync(resolve(config.root, s.before)) && existsSync(resolve(config.root, s.after)), 'Screenshot folders exist', 'Check screenshots.before and screenshots.after.');
  if (s.source === 'capture') {
    // The same check capture makes: playwright-core with the installed Chrome counts too.
    const found = await loadPlaywright();
    add(found !== null, `Playwright is installed for screenshots${found?.core ? ' (playwright-core, with your Chrome)' : ''}`, 'npm install --save-dev playwright-core (uses your installed Chrome), or playwright && npx playwright install --with-deps chromium');
    // Installed is not started: a CI runner without the browser or its libraries fails only here.
    if (found) {
      const problem = await browserProblem();
      add(!problem, problem ? `The browser for screenshots does not start: ${problem}` : 'The browser for screenshots starts', `${BROWSER_FIX}.`);
    }
  }
  if (s.source !== 'none' && s.generate) {
    const kit = s.generate.kit;
    const to = isLocal(config.model.provider) ? 'stay on this machine' : `are sent to ${config.model.provider}`;
    add(existsSync(resolve(config.root, kit)), `screenshots.generate reads ${kit}: it and the changed frontend files of themes without a picture ${to}`, `Check screenshots.generate.kit: the kit file the close-up scripts import (${kit} does not exist).`);
    const live = kitLogsInElsewhere(config.root, kit, s.generate.scripts);
    if (live) lines.push({ ok: true, warning: true, text: `screenshots.generate: the kit logs in to ${live}, not this machine, so the scripts the model writes can change data there`, fix: 'Mock the app\'s API with made-up data in the kit. With a live site, set screenshots.generate.interact: look and list the pages to stay out of in screenshots.generate.deny. See docs/screenshots.md.' });
  }
  if (s.source !== 'none') {
    const where = isLocal(config.model.provider) ? 'they stay on this machine' : `they are sent to ${config.model.provider}`;
    add(true, s.check
      ? `screenshots.check is on: ${config.model.name} looks at the pictures, so ${where}${isLocal(config.model.provider) ? '' : '. Set screenshots.check: false to keep them here'}`
      : `screenshots.check is off: the model chooses pictures by name only. Set it to true to let it look (${where})`);
  }
  if (config.output.pptx === true) {
    let pptx = false;
    try {
      await import('pptxgenjs' as string);
      pptx = true;
    } catch {}
    add(pptx, 'pptxgenjs is installed for PowerPoint export', 'npm install --save-dev pptxgenjs');
  }
  if (config.brand.logo && !config.brand.logo.startsWith('data:')) add(existsSync(resolve(config.root, config.brand.logo)), 'Logo file exists', `Check brand.logo: ${config.brand.logo}`);
  if (isWebsite(config.brand.from)) {
    let found: string | null = null;
    try {
      const site = await brandFromWebsite(config.brand.from, fetchImpl);
      found = [site.color && `color ${site.color}`, site.logo && 'logo', (site.fonts.heading || site.fonts.body) && `fonts ${[site.fonts.heading, site.fonts.body].filter(Boolean).join(', ')}`].filter(Boolean).join(', ') || 'nothing';
    } catch {}
    add(found !== null && found !== 'nothing', `Brand website read${found ? `: ${found}` : ''}`, `Check brand.from: ${config.brand.from}, or set brand.color and brand.logo yourself`);
  } else if (config.brand.from) add(existsSync(resolve(config.root, config.brand.from)), 'Brand presentation exists', `Check brand.from: ${config.brand.from}`);
  // Not an error, but an unbranded deck is easy to miss until it's on the screen.
  if (!config.brand.from && !config.brand.color && !config.brand.logo) add(true, 'No brand set: the deck has the default look. Set brand.from to your website for your logo, color and fonts.');
  const provider = config.model.provider;
  if (isLocal(provider)) {
    const base = config.model.baseUrl ?? PRESETS[provider as 'ollama' | 'lmstudio'].baseUrl!;
    let models: string[] | null = null;
    try {
      const res = await fetchImpl(`${base.replace(/\/+$/, '')}/models`, { signal: AbortSignal.timeout(3000) });
      const data = (await res.json()) as { data?: { id?: string }[] };
      models = (data.data ?? []).map((m) => m.id ?? '').filter(Boolean);
    } catch {}
    add(models !== null, `${provider === 'ollama' ? 'Ollama' : 'LM Studio'} answers at ${base}`, provider === 'ollama' ? 'Start it with: ollama serve' : 'Start the local server in LM Studio (Developer tab).');
    if (models) add(models.includes(config.model.name), `Model ${config.model.name} is available`, provider === 'ollama' ? `ollama pull ${config.model.name}` : 'Load the model in LM Studio.');
    if (provider === 'ollama') add(true, 'Tip: give Ollama a large context window, e.g. OLLAMA_CONTEXT_LENGTH=32768 ollama serve');
  } else if (provider === 'bedrock') {
    const auth = bedrockAuth(env);
    add(auth.kind !== 'none', auth.kind === 'token' ? 'Bedrock API key is set' : 'AWS credentials are set', 'export AWS_BEARER_TOKEN_BEDROCK=... (a Bedrock API key), or AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY');
    add(!!(config.model.region ?? env.AWS_REGION ?? env.AWS_DEFAULT_REGION), 'AWS region is set', 'export AWS_REGION=us-east-1, or set model.region');
  } else if (provider === 'vertex') {
    lines.push(await vertexSignIn(config, env, fetchImpl));
  } else {
    const keyEnv = keyEnvFor(provider)!;
    add(!!env[keyEnv], `${keyEnv} is set`, provider === 'anthropic' ? 'Create a key at https://console.anthropic.com and export ANTHROPIC_API_KEY=...' : `export ${keyEnv}=...`);
    // Set is not working: ask the API about the model, which is free, so a wrong or old key shows here and not mid-run.
    if (env[keyEnv]) {
      if (provider === 'anthropic') lines.push(await anthropicKey(env[keyEnv]!, config.model.name, fetchImpl));
      else if (provider === 'openai' || provider === 'openrouter' || provider === 'gemini' || provider === 'mistral') {
        lines.push(await compatibleKey(provider, config.model.baseUrl ?? PRESETS[provider].baseUrl!, env[keyEnv]!, config.model.name, fetchImpl));
      }
    }
  }
  if (options.live) lines.push(...(await liveChecks(config, env, fetchImpl)));
  if (config.slack) add(!!env.SLACK_WEBHOOK_URL, 'SLACK_WEBHOOK_URL is set', 'Create an incoming webhook in Slack and export SLACK_WEBHOOK_URL=...');
  const prs = pullRequestLine(config, sources[0]?.history ?? null, env);
  if (prs) lines.push(prs);
  lines.push(...issueChecks(config, env));
  const major = Number(process.versions.node.split('.')[0]);
  add(major >= 22, `Node ${process.versions.node}`, 'sprint-review needs Node 22 or newer.');
  return lines;
}

/** Below this share of product commits in a sprint of at least PRODUCT_MIN commits, productPaths probably misses a folder. */
const PRODUCT_SHARE = 0.2;
const PRODUCT_MIN = 5;

/**
 * A warning when few of the sprint's commits touch productPaths: a folder may be missing from it,
 * and a range with none of them makes a deck without themes. Says where the commits went instead.
 */
function productLine(commits: Commit[], productPaths: string[]): DoctorLine | null {
  if (!productPaths.length || commits.length < PRODUCT_MIN) return null;
  const product = commits.filter((c) => c.product).length;
  if (product / commits.length >= PRODUCT_SHARE) return null;
  const touched = pathsTouched(commits.filter((c) => !c.product), productPaths);
  return {
    ok: true,
    warning: true,
    text: `${product} of the ${commits.length} commits of this sprint touch productPaths (${productPaths.join(', ')}); a range without any makes a deck without themes`,
    fix: `If product code lives elsewhere, add its folder to productPaths. The other commits changed (files per folder): ${touched.join(', ')}.`,
  };
}

/** Whether pull requests are read, as generate would: auto without a token skips them, which is worth a warning. */
function pullRequestLine(config: Config, history: RepoHistory | null, env: NodeJS.ProcessEnv): DoctorLine | null {
  const setting = config.github.pullRequests;
  const token = githubToken(env);
  if (setting === 'on' && !token) return { ok: false, text: 'GITHUB_TOKEN is set for pull requests', fix: 'Export GITHUB_TOKEN or GH_TOKEN (gh auth token prints one), or set github.pullRequests: auto.' };
  const repo = setting === 'off' || !history ? null : githubRepo(history, config.github.repo, env);
  if (!repo) return null;
  if (token) return { ok: true, text: `Pull requests: read from ${repo}` };
  return { ok: true, warning: true, text: 'Pull requests: skipped, no GITHUB_TOKEN or GH_TOKEN, so the writer sees commit messages only', fix: 'export GH_TOKEN=$(gh auth token), or any token that can read the repository. Set github.pullRequests: false to leave them out on purpose.' };
}

/** Where release notes come from: the changelog file found, and whether GitHub releases are read. */
async function releaseNotesLine(config: Config, history: RepoHistory, revision: string, env: NodeJS.ProcessEnv): Promise<string> {
  const file = await findChangelog(history, revision, config.changelog);
  const changelog = config.changelog === null ? 'changelog off' : file ? `changelog ${file}` : `no changelog (looked for ${config.changelog.join(', ')})`;
  const token = githubToken(env);
  const g = config.github.releases;
  const releases = g === 'off' ? 'GitHub releases off' : g === 'on' || token ? 'GitHub releases on' : 'GitHub releases off (no GITHUB_TOKEN)';
  return `Release notes: ${changelog}, ${releases}`;
}

/** Which trackers issues are read from, and whether each has its token. Only presence: the trackers are not asked. */
export function issueChecks(config: Config, env = process.env): DoctorLine[] {
  const i = config.issues;
  if (i.max === 0) return [];
  const token = githubToken(env);
  const prefixes = (t: TrackerConfig) => (t.prefixes.length ? ` (${t.prefixes.join(', ')})` : '');
  const on = [
    i.github === 'on' || (i.github === 'auto' && token) ? 'GitHub' : '',
    i.linear.on ? `Linear${prefixes(i.linear)}` : '',
    i.jira.on ? `Jira${prefixes(i.jira)}` : '',
  ].filter(Boolean);
  const lines: DoctorLine[] = [];
  if (on.length) {
    const where = isLocal(config.model.provider) ? 'it stays on this machine' : `it is sent to ${config.model.provider}`;
    lines.push({ ok: true, text: `Issues are read from ${on.join(', ')}, at most ${i.max} a run; their titles and descriptions go to the writer, so ${where}` });
  }
  if (i.github === 'on' && !token) lines.push({ ok: false, text: 'GITHUB_TOKEN is set for GitHub issues', fix: 'Export GITHUB_TOKEN (public repositories work without one, at 60 requests an hour), or set issues.github: auto.' });
  if (i.linear.on) lines.push(env.LINEAR_API_KEY ? { ok: true, text: 'LINEAR_API_KEY is set for Linear issues' } : { ok: false, text: 'LINEAR_API_KEY is set for Linear issues', fix: 'Create a personal API key in Linear (Settings, Security & access) and export LINEAR_API_KEY=..., or set issues.linear: false.' });
  if (i.jira.on) {
    const { problem } = jiraAccess(env);
    lines.push(problem ? { ok: false, text: `Jira access for issues: ${problem}`, fix: 'export JIRA_BASE_URL=https://<site>.atlassian.net JIRA_EMAIL=... JIRA_API_TOKEN=... (an API token from id.atlassian.com), or set issues.jira: false.' } : { ok: true, text: 'JIRA_BASE_URL, JIRA_EMAIL and JIRA_API_TOKEN are set for Jira issues' });
  }
  return lines;
}

/** Whether Anthropic takes the key and knows the model: one free request, no tokens. */
async function anthropicKey(key: string, model: string, fetchImpl: typeof fetch): Promise<DoctorLine> {
  try {
    const res = await fetchImpl(`https://api.anthropic.com/v1/models/${encodeURIComponent(model)}`, { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(8000) });
    if (res.ok) return { ok: true, text: `Anthropic accepts the key and knows ${model}` };
    if (res.status === 401 || res.status === 403) return { ok: false, text: 'Anthropic rejects ANTHROPIC_API_KEY', fix: 'The key is wrong, revoked or from another workspace: create one at https://console.anthropic.com. An MCP server reads the key from the environment it was started in; restart the client after changing it.' };
    if (res.status === 404) return { ok: false, text: `Anthropic doesn't know the model ${model}`, fix: 'Check model.name in the config.' };
    return { ok: false, text: `Anthropic answered ${res.status} when checking the key`, fix: 'Try again in a minute; https://status.anthropic.com shows outages.' };
  } catch {
    return { ok: false, text: 'Anthropic could not be reached to check the key', fix: 'Check the network. A VPN or proxy that blocks api.anthropic.com also stops a review.' };
  }
}

/**
 * Whether an OpenAI-compatible provider takes the key and lists the model: the model list costs
 * nothing. OpenRouter lists its models to anyone, so its key is checked at /key. Azure (an address
 * per deployment) and Bedrock (signed requests) are left at "is set".
 */
async function compatibleKey(provider: 'openai' | 'openrouter' | 'gemini' | 'mistral', base: string, key: string, model: string, fetchImpl: typeof fetch): Promise<DoctorLine> {
  const label = PRESETS[provider].label ?? provider;
  const url = base.replace(/\/+$/, '');
  const get = (path: string) => fetchImpl(`${url}${path}`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) });
  try {
    if (provider === 'openrouter') {
      const res = await get('/key');
      if (res.status === 401 || res.status === 403) return rejected(label, PRESETS[provider].keyEnv!);
      if (!res.ok) return { ok: false, text: `${label} answered ${res.status} when checking the key`, fix: 'Try again in a minute.' };
    }
    const res = await get('/models');
    if (res.status === 401 || res.status === 403) return rejected(label, PRESETS[provider].keyEnv!);
    if (!res.ok) return { ok: false, text: `${label} answered ${res.status} when checking the key`, fix: 'Try again in a minute.' };
    const data = (await res.json()) as { data?: { id?: string }[] };
    const ids = (data.data ?? []).map((m) => (m.id ?? '').replace(/^models\//, ''));
    if (ids.length && !ids.includes(model.replace(/^models\//, ''))) return { ok: false, text: `${label} doesn't list the model ${model}`, fix: 'Check model.name in the config.' };
    return { ok: true, text: `${label} accepts the key and knows ${model}` };
  } catch {
    return { ok: false, text: `${label} could not be reached to check the key`, fix: `Check the network. A VPN or proxy that blocks ${new URL(url).host} also stops a review.` };
  }
}

/**
 * Whether Google signs the account in, which costs nothing, and where the calls will go. Whether
 * the model answers in that location takes a call: doctor --live makes it.
 */
async function vertexSignIn(config: Config, env: NodeJS.ProcessEnv, fetchImpl: typeof fetch): Promise<DoctorLine> {
  let target: ReturnType<typeof vertexTarget>;
  try {
    target = vertexTarget(config.model, env);
  } catch (e) {
    return { ok: false, text: 'Vertex AI: Google credentials and project are set', fix: (e as Error).message };
  }
  const { credentials, project, location } = target;
  try {
    await new GoogleToken(credentials, fetchImpl).get();
  } catch (e) {
    return { ok: false, text: `Vertex AI: Google doesn't sign in ${credentials.account}`, fix: (e as Error).message };
  }
  return { ok: true, text: `Vertex AI: signed in as ${credentials.account}, project ${project}, location ${location}. doctor --live checks that ${config.model.name} answers there` };
}

function rejected(label: string, keyEnv: string): DoctorLine {
  return { ok: false, text: `${label} rejects ${keyEnv}`, fix: 'The key is wrong, revoked or from another account. An MCP server reads the key from the environment it was started in (or the key you gave the Claude Code plugin); restart the client after changing it.' };
}

/** The test answers are a few words; the limit leaves room for a thinking model's short thought. */
const LIVE_TOKENS = 512;

const PING_TOOL = {
  name: 'setup_check',
  description: 'Confirms that the model answers through a tool.',
  input_schema: { type: 'object', properties: { ok: { type: 'boolean', description: 'Always true.' } }, required: ['ok'], additionalProperties: false },
};

const COLORS = ['red', 'green', 'blue', 'white', 'black'];
const COLOR_TOOL = {
  name: 'picture_color',
  description: 'The color that fills the picture.',
  input_schema: { type: 'object', properties: { color: { type: 'string', enum: COLORS } }, required: ['color'], additionalProperties: false },
};

/**
 * doctor --live: the calls a real run makes, as small as they get. One tool call proves the model
 * id, the key and tool calls; with screenshots.check on, one 64x64 picture proves the model reads
 * images. The configured model only, without the fallback, so a wrong id can't hide behind it.
 */
async function liveChecks(config: Config, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): Promise<DoctorLine[]> {
  const name = config.model.name;
  const free = isLocal(config.model.provider);
  let client: ModelClient;
  try {
    client = clientFor({ ...config.model, fallback: null }, env, fetchImpl);
  } catch (e) {
    return [{ ok: false, text: `Live check: ${name} could not be called`, fix: (e as Error).message }];
  }
  const lines: DoctorLine[] = [];
  const ask = async (request: Omit<ModelRequest, 'maxTokens' | 'system'>) => {
    const started = Date.now();
    const answer = await client.ask({ system: 'You check that a tool works. Answer through the tool, in as few tokens as you can.', maxTokens: LIVE_TOKENS, ...request });
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const price = free ? null : priceOf(config.model, answer.model, localDay());
    const cost = free ? 'free' : price ? `cost ${dollars((answer.usage.input * price.input + answer.usage.output * price.output) / 1_000_000)}` : 'a fraction of a cent';
    return { answer, how: `${seconds} s, ${cost}` };
  };
  try {
    const { answer, how } = await ask({ tool: PING_TOOL, messages: ['Call the tool with ok set to true.'] });
    if (answer.toolInput?.ok === undefined) {
      lines.push({ ok: false, text: `Live check: ${name} answered, but not through the tool (${how})`, fix: 'Use a model that supports tool calls (function calling), or set model.mode: json.' });
      return lines;
    }
    lines.push({ ok: true, text: `Live check: ${answer.model} answers through the tool (${how})` });
  } catch (e) {
    lines.push(liveFailure(config, e, 'tool', env));
    return lines;
  }
  if (config.screenshots.source === 'none' || !config.screenshots.check) return lines;
  const notImages = 'Use a model that reads images, or set screenshots.check: false to let it choose pictures by name only.';
  try {
    const red = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#ff0000' } }).png().toBuffer();
    const { answer, how } = await ask({ tool: COLOR_TOOL, images: [await forModel(red)], messages: ['Which color fills this picture?'] });
    const color = answer.toolInput?.color;
    lines.push(color === 'red'
      ? { ok: true, text: `Live check: ${answer.model} reads images (${how})` }
      : { ok: false, text: `Live check: ${answer.model} called a red picture ${typeof color === 'string' ? color : 'nothing'}: it doesn't seem to read images (${how})`, fix: notImages });
  } catch (e) {
    lines.push(liveFailure(config, e, 'image', env));
  }
  return lines;
}

/** What a failed live call means, in the words of the fix: the status and text the clients put in their errors. */
function liveFailure(config: Config, e: unknown, call: 'tool' | 'image', env: NodeJS.ProcessEnv): DoctorLine {
  const message = e instanceof Error ? e.message : String(e);
  const status = Number(/ API (\d{3})/.exec(message)?.[1] ?? 0);
  const name = config.model.name;
  const keyEnv = keyEnvFor(config.model.provider);
  const short = message.replace(/\s+/g, ' ').slice(0, 200);
  const vertex = config.model.provider === 'vertex';
  if (vertex && status === 403) {
    return { ok: false, text: `Live check: Vertex AI refused the call (${short})`, fix: 'Give the service account the Vertex AI User role in the project, and check that the Vertex AI API is on (APIs & Services in the Google Cloud console).' };
  }
  if (vertex && status === 404) {
    const where = config.model.location ?? (env.GOOGLE_CLOUD_LOCATION?.trim() || 'global');
    return { ok: false, text: `Live check: Vertex AI doesn't offer ${name} in location ${where}`, fix: `Not every model is offered in every location (in eu, Gemini Pro models are not). Use a model the location has, such as a Flash model, or set model.location: global if your data may leave the region. Check model.project too.` };
  }
  if (status === 401 || status === 403 || /invalid.{0,10}api.?key|api key not valid|API_KEY_INVALID|unauthorized/i.test(message)) {
    return { ok: false, text: `Live check: the key was rejected (${short})`, fix: `Check ${keyEnv ?? 'the credentials'}: the key is wrong, revoked or from another account. An MCP server reads the key from the environment it was started in; restart the client after changing it.` };
  }
  if (status === 404 || /model.{0,40}(not found|does not exist|not exist|unknown|invalid)|(unknown|invalid) model|model_not_found/i.test(message)) {
    return { ok: false, text: `Live check: the provider doesn't know the model ${name}`, fix: 'Check model.name in the config: use the exact id the provider lists (a preview model often ends in -preview, such as gemini-3.1-pro-preview).' };
  }
  if (status === 429 || /rate.?limit|quota|RESOURCE_EXHAUSTED/i.test(message)) {
    return { ok: false, text: `Live check: rate limit or quota reached for ${name}`, fix: 'Wait a minute and try again. If it stays, check the plan, billing or quota of the account behind the key.' };
  }
  if (call === 'image') {
    return { ok: false, text: `Live check: ${name} could not read a picture (${short})`, fix: 'Use a model that reads images, or set screenshots.check: false to let it choose pictures by name only.' };
  }
  if (refusesTools(message)) {
    return { ok: false, text: `Live check: ${name} takes no tool calls`, fix: 'Use a model that supports tool calls (function calling), or set model.mode: json.' };
  }
  if (e instanceof ModelError && /cut off/.test(message)) {
    return { ok: true, text: `Live check: ${name} answers, but thought past ${LIVE_TOKENS} tokens before calling the tool; real runs get model.maxTokens` };
  }
  return { ok: false, text: `Live check: ${name} failed (${short})`, fix: 'Check the network and the provider\'s status page, then run doctor --live again.' };
}

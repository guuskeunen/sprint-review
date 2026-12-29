#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ConfigError, configTemplate, findConfigFile, loadConfig, normalize, type Config } from './config.ts';
import { generate, NothingToReview, rangeFor } from './review/generate.ts';
import { readSprint, withContext } from './review/sprint.ts';
import { githubToken } from './git/github.ts';
import { GitError, localDay, type Range } from './git/history.ts';
import { ModelError } from './ai/model.ts';
import { clientFor, isLocal } from './ai/providers.ts';
import { resultOf, writeOutputs, writtenFiles } from './review/output.ts';
import { doctorChecks } from './surfaces/doctor.ts';
import { startEditor, validReview } from './surfaces/editor.ts';
import { serveMcp } from './surfaces/mcp.ts';
import { startServer } from './surfaces/server.ts';
import { capture, CaptureError } from './screens/capture.ts';
import { takeLocal } from './screens/local.ts';
import { postToSlack } from './surfaces/slack.ts';
import { PptxError } from './deck/pptx.ts';
import { withBrand } from './brand/google-fonts.ts';
import { askSetup, brandSummary, configText, guessName, guessWebsite, type SetupAnswers } from './surfaces/setup.ts';
import { createInterface } from 'node:readline/promises';
import { costLine, dollars, pastCosts, priceOf, recordRun } from './ai/costs.ts';
import { fitLog, writerSystem } from './ai/prompt.ts';
import { ICONS } from './deck/icons-data.ts';
import { WriterError } from './ai/writer.ts';
import type { Review } from './types.ts';

const pkg = JSON.parse(readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8')) as { version: string };
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code: string) => (s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = c('1');
const dim = c('2');
const green = c('32');
const red = c('31');
const yellow = c('33');
const orange = c('38;5;208');

const HELP = `${bold('sprint-review')} ${dim(`v${pkg.version}`)}
Turn a sprint's git history into a sprint review deck that anyone can follow.

${bold('Usage')}
  sprint-review <command> [options]

${bold('Commands')}
  generate        Write the review for a sprint (default command)
  init            Create sprint-review.config.yml in this folder: asks for your product and website
  render <file>   Rebuild the deck from an edited review.json
  edit <file>     Edit a review.json in your browser, with the deck beside it
  capture         Take today's screenshots: the pages in the config, and screenshots.local
  doctor          Check that everything is set up (--live: also try the model)
  mcp             Run as an MCP server (for Claude Code, Cursor and others)
  serve           Run as a web service: POST /reviews (for n8n, Make, Zapier, cron)
  icons           List the icons themes can use

${bold('Options for generate')}
  --since <date>    First day of the sprint (YYYY-MM-DD)
  --until <date>    Last day of the sprint (default: today)
  --from <ref>      Start at a tag or commit instead of a date
  --to <ref>        End at a tag or commit, or with dates the branch to read
                    (default: sprint.branch, else HEAD)
  --out <dir>       Where to write (default: sprint-reviews/<date>)
  --pptx            Write deck.pptx (by default when pptxgenjs is installed)
  --slack           Post the summary to SLACK_WEBHOOK_URL
  --deck-url <url>  Link to the published deck, for the Slack message
  --dry-run         Show what would be sent to the AI, without calling it
  --require-screenshots
                    Fail when the screenshots set up in the config were not taken,
                    or there are none for the deck (screenshots.required)
  --no-edit         Don't open the deck and start the editor afterwards (never in CI or without a terminal)
  -c, --config      Path to the config file
  -q, --quiet       Only print the paths of what was written
  --json            Print the result as JSON

${bold('Options for doctor')}
  --live            Also make one tiny model call (two with screenshots.check), to prove the
                    model id, the key, tool calls and images work. Costs a fraction of a cent

${bold('Options for init')}
  --website <url>      Your website, for the deck's logo, color and fonts
  --description <text> What the product is and who uses it
  --preset <audience>  business, executives, customers or team
  --force              Replace an existing config
  In a terminal, init asks for these; elsewhere it takes the options and guesses the rest.

${bold('Options for serve')}
  --port <n>         Port to listen on (default: 8080, or PORT)
  --host <host>      Address to listen on (default: 127.0.0.1; 0.0.0.0 in Docker)
  --repos <folder>   Local repositories a request may name by folder name
  --parallel <n>     Reviews at the same time (default: 1)
  -c, --config       The server's config: model, screenshots, brand
  Needs SPRINT_REVIEW_TOKEN unless it listens on 127.0.0.1. See docs/server.md.

${bold('Environment')}
  ANTHROPIC_API_KEY   Your Anthropic API key. Other providers (model.provider in the config):
                      OPENAI_API_KEY, OPENROUTER_API_KEY, GEMINI_API_KEY, MISTRAL_API_KEY,
                      AZURE_OPENAI_API_KEY, AWS_BEARER_TOKEN_BEDROCK; none for ollama or lmstudio
  GOOGLE_APPLICATION_CREDENTIALS
                      For vertex: a service account key file (or gcloud's login)
  GITHUB_TOKEN        Optional: adds pull request descriptions as context
  SLACK_WEBHOOK_URL   Optional: where --slack posts
  SPRINT_REVIEW_TOKEN For serve: the token requests send as Authorization: Bearer <token>

Docs: https://github.com/guuskeunen/sprint-review#readme`;

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      since: { type: 'string' },
      until: { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      out: { type: 'string' },
      pptx: { type: 'boolean' },
      slack: { type: 'boolean' },
      'deck-url': { type: 'string' },
      port: { type: 'string' },
      config: { type: 'string', short: 'c' },
      host: { type: 'string' },
      repos: { type: 'string' },
      parallel: { type: 'string' },
      'dry-run': { type: 'boolean' },
      'require-screenshots': { type: 'boolean' },
      'no-edit': { type: 'boolean' },
      quiet: { type: 'boolean', short: 'q' },
      json: { type: 'boolean' },
      live: { type: 'boolean' },
      force: { type: 'boolean' },
      preset: { type: 'string' },
      website: { type: 'string' },
      description: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
  if (values.version) return out(pkg.version), 0;
  const command = positionals[0] ?? 'generate';
  if (values.help || command === 'help') return out(HELP), 0;

  switch (command) {
    case 'init':
      return init(values);
    case 'icons':
      return icons();
    case 'doctor':
      return doctor(values.config, values.live);
    case 'render':
      return rerender(positionals[1], values.config, values.pptx);
    case 'edit':
      return edit(positionals[1], values.config, values.port);
    case 'capture':
      return shoot(values.config);
    case 'mcp':
      serveMcp();
      return new Promise<number>(() => {});
    case 'serve':
      return serve(values);
    case 'generate':
      return run(values);
    default:
      err(`Unknown command "${command}". Run ${bold('sprint-review --help')} to see what it can do.`);
      return 2;
  }
}

type Flags = { 'no-edit'?: boolean; since?: string; until?: string; from?: string; to?: string; out?: string; config?: string; 'dry-run'?: boolean; 'require-screenshots'?: boolean; quiet?: boolean; json?: boolean; pptx?: boolean; slack?: boolean; 'deck-url'?: string };

async function run(flags: Flags): Promise<number> {
  let config = await withBrand(configOrDefaults(flags.config));
  if (flags['require-screenshots']) {
    if (config.screenshots.source === 'none') throw new ConfigError('--require-screenshots needs screenshots in the config: there are none to require.');
    config = { ...config, screenshots: { ...config.screenshots, required: true } };
  }
  const range = rangeFrom(flags, config);
  const quiet = flags.quiet || flags.json;

  if (flags['dry-run']) return await dryRun(config, range);

  const model = clientFor(config.model);
  if (!quiet) out(`${orange('●')} ${bold('sprint-review')} ${dim(`v${pkg.version}`)}\n`);
  const started = Date.now();
  const result = await generate(config, { model, range, onStep: quiet ? undefined : (m) => out(`  ${dim('›')} ${m}`) });

  const dir = resolve(config.root, flags.out ?? join(config.output.dir, result.review.until));
  const written = await writeOutputs(result.review, config, dir, { pptx: flags.pptx ? true : undefined });
  const files = writtenFiles(written);

  let slack: string | null = null;
  if (flags.slack || config.slack) {
    const hook = process.env.SLACK_WEBHOOK_URL;
    if (!hook) slack = 'SLACK_WEBHOOK_URL is not set: nothing posted';
    else {
      try {
        await postToSlack(hook, result.review, flags['deck-url'] ?? process.env.SPRINT_REVIEW_DECK_URL ?? null);
        slack = 'posted';
      } catch (e) {
        slack = (e as Error).message;
      }
    }
  }

  const ledger = recordRun(config, result);

  if (flags.json) {
    out(JSON.stringify({ ...resultOf(written, result.review), usage: result.usage, cost: { ...result.cost, models: result.models, ledger: ledger.file, totalUsd: ledger.usd, runs: ledger.runs }, ...(slack ? { slack } : {}) }, null, 2));
    return 0;
  }
  if (flags.quiet) {
    out(Object.values(files).join('\n'));
    return 0;
  }
  const rel = shown;
  const warnings = result.review.checks.filter((x) => x.kind === 'warning').length;
  out(`\n${green('✓')} ${bold(`${result.review.themes.length} themes`)}, ${result.review.screens.length} before-and-after slides, ${result.review.checks.length} checks ${dim(`(${((Date.now() - started) / 1000).toFixed(0)}s, ${(result.usage.input + result.usage.output).toLocaleString('en-US')} tokens)`)}\n`);
  out(`  ${bold('Deck')}     ${rel(files.deck!)}`);
  out(`  ${bold('Content')}  ${rel(files.review!)} ${dim('edit this, then run sprint-review render')}`);
  out(`  ${bold('Checks')}   ${rel(files.checks!)}${warnings ? yellow(` ${warnings} to look at`) : ''}`);
  if (files.markdown) out(`  ${bold('Summary')}  ${rel(files.markdown)}`);
  if (files.pptx) out(`  ${bold('PowerPoint')} ${rel(files.pptx)}`);
  if (slack) out(`  ${bold('Slack')}    ${slack === 'posted' ? green('posted') : yellow(slack)}`);
  out(`  ${bold('Cost')}     ${costLine(result, ledger)} ${dim(rel(ledger.file))}`);
  if (!config.brand.color && !config.brand.logo && !config.brand.from) out(`\n  ${yellow('!')} ${dim('The deck has the default look. Set brand.from to your website for your logo, color and fonts.')}`);
  // In a terminal the deck opens, with Download (PDF, PowerPoint) to share it and Edit, which opens the
  // editor that keeps running here: click a text to change it, saving rebuilds the deck.
  if (process.stdout.isTTY && !process.env.CI && !flags['no-edit']) {
    out('');
    return edit(files.review, flags.config, undefined, files.deck);
  }
  out(`\n  ${dim('Change anything:')} sprint-review edit ${rel(files.review!)}`);
  out('');
  return 0;
}

async function dryRun(config: Config, asked: Range): Promise<number> {
  // Through the GitHub API for a repository URL: reading commits sends nothing to a model.
  out(`${bold('Dry run')} ${dim('no model is called')}\n`);
  const sprint = await readSprint(config, asked, { token: githubToken() });
  const { range, missed, sources } = sprint;
  // Pull requests and issues too, as generate reads them: free, and they count toward the estimate.
  const commits = await withContext(sprint, config, fetch, (m) => out(`  ${dim('›')} ${m}`));
  const prompt = writerSystem(config);
  const log = fitLog(commits, config.model.maxInputChars).log;
  const tokens = Math.round((prompt.length + log.length) / 3.5) + 3000;
  out('');
  out(`${bold('Range')}     ${range.kind === 'dates' ? `${range.from} to ${range.until} on ${range.at ?? (sources[0]!.history.remote ? 'the default branch' : 'HEAD')}` : `${range.from}..${range.to}`}`);
  if (sources.length > 1 || sources[0]!.history.remote) out(`${bold('Repos')}     ${sources.map((s) => (s.name ? `${s.name} (${s.history.label})` : s.history.label)).join(', ')}`);
  if (missed) out(`${orange('Warning')}   ${missed}`);
  out(`${bold('Commits')}   ${commits.length} (${commits.filter((x) => x.product).length} touch product code)`);
  out(`${bold('Model')}     ${config.model.name} ${dim(`via ${config.model.provider}`)}${config.model.fallback ? dim(` (fallback ${config.model.fallback})`) : ''}`);
  out(`${bold('Estimate')}  about ${tokens.toLocaleString('en-US')} input tokens for the writer and the reader`);
  const price = priceOf(config.model, config.model.name, localDay());
  // The writer and the reader both read the commits (and a revision reads the draft again), so the
  // input counts about twice. Output grows with the sprint: about 600 tokens a product commit, at
  // most 30,000 (a sprint of 42 product commits wrote 25,000), and a third of that at least.
  const most = Math.min(30000, 4000 + 600 * commits.filter((x) => x.product).length);
  if (price) out(`${bold('Cost')}      about ${dollars((2 * tokens * price.input + (most / 3) * price.output) / 1e6)} to ${dollars((2 * tokens * price.input + most * price.output) / 1e6)} ${dim(price.source === 'config' ? '(model.price)' : '(list price)')}`);
  else out(`${bold('Cost')}      ${dim('unknown for this provider: set model.price to see it')}`);
  const g = config.screenshots.source === 'none' ? null : config.screenshots.generate;
  if (g?.onReview) {
    // One call per theme still without a picture, at most the slides that can show one, and one retry each.
    const n = g.replace ? config.limits.themes : Math.min(config.limits.themes, config.limits.themeScreens);
    out(`${bold('Close-ups')} one call naming their pages, up to ${n} script${n === 1 ? '' : 's'} written and up to ${n} rewritten, ${n * 2 + 1} calls at most, with ${g.command} run up to three times ${dim('(screenshots.generate, for a sprint that ends today)')}`);
  }
  const past = pastCosts(config);
  if (past.length) out(`${bold('Last runs')} ${past.map((usd) => dollars(usd)).join(', ')} ${dim(`(${shown(resolve(config.root, config.output.dir, 'costs.csv'))})`)}`);
  out('');
  for (const cm of commits.slice(0, 40)) out(`  ${dim(cm.hash)} ${cm.repo ? dim(`[${cm.repo}] `) : ''}${cm.subject}${cm.product ? '' : dim(' [no product code]')}`);
  if (commits.length > 40) out(dim(`  … and ${commits.length - 40} more`));
  return 0;
}

async function rerender(file: string | undefined, configPath: string | undefined, pptx: boolean | undefined): Promise<number> {
  if (!file) {
    err('Give the path of a review.json: sprint-review render sprint-reviews/2026-11-10/review.json');
    return 2;
  }
  const path = resolve(file);
  if (!existsSync(path)) {
    err(`No file at ${file}. Give the review.json in a review's folder, such as sprint-reviews/2026-11-10/review.json.`);
    return 2;
  }
  let review: Review;
  try {
    review = validReview(JSON.parse(readFileSync(path, 'utf8')));
  } catch (e) {
    err(`${file}: ${(e as Error).message}`);
    return 2;
  }
  // The review's own project: its config is found from the review's folder, wherever render runs.
  const config = await withBrand(configOrDefaults(configPath, dirname(path)), fetch, (m) => err(m));
  const written = await writeOutputs(review, config, dirname(path), { pptx: pptx ? true : undefined });
  out(`${green('✓')} Rebuilt ${shown(written.deck)}${written.pptx ? ` and ${shown(written.pptx)}` : ''}`);
  return 0;
}

/** Runs the editor until Ctrl+C. It opens the editor, or with `deck` that deck, whose Edit button opens the editor. */
async function edit(file: string | undefined, configPath: string | undefined, port: string | undefined, deck?: string): Promise<number> {
  if (!file) {
    err('Give the path of a review.json: sprint-review edit sprint-reviews/2026-11-10/review.json');
    return 2;
  }
  const config = await withBrand(configOrDefaults(configPath), fetch, (m) => err(m));
  let editor: Awaited<ReturnType<typeof startEditor>>;
  try {
    editor = await startEditor(resolve(file), config, port ? Number(port) : 4321);
  } catch (e) {
    if (!deck || (e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
    // An editor from an earlier review holds the port: the deck still opens, to download and present.
    openBrowser(pathToFileURL(deck).href);
    out(`${orange('●')} ${bold('Deck')} opened in your browser ${dim('· Download shares it as a PDF or PowerPoint')}`);
    out(dim(`  The editor's port is taken by another editor. To edit: stop it, then run sprint-review edit ${shown(file)}`));
    return 0;
  }
  if (deck) {
    openBrowser(pathToFileURL(deck).href);
    out(`${orange('●')} ${bold('Deck')} opened in your browser ${dim('· Download shares it as a PDF or PowerPoint · Edit opens the editor')}`);
    out(dim(`  Editor running at ${editor.url}. Save rebuilds the deck. Ctrl+C stops the editor.`));
  } else {
    out(`${orange('●')} ${bold('Editor')} running at ${bold(editor.url)}`);
    out(dim('  Save rebuilds deck.html next to the review. Ctrl+C stops the editor.'));
    openBrowser(editor.url);
  }
  return new Promise<number>((done) => process.on('SIGINT', () => editor.close().then(() => done(0))));
}

async function shoot(configPath: string | undefined): Promise<number> {
  const config = configOrDefaults(configPath);
  const s = config.screenshots;
  const local = s.source === 'none' ? null : s.local;
  if (s.source !== 'capture' && !local && s.source !== 'none' && s.generate) {
    err('screenshots.generate writes its close-ups while a review is made, for the themes it finds: make a review to take them. capture takes screenshots.pages and screenshots.local.');
    return 2;
  }
  if (s.source !== 'capture' && !local) {
    err('capture needs screenshots.source: capture with the pages to photograph, or screenshots.local with the command that takes them. See docs/screenshots.md.');
    return 2;
  }
  const step = (m: string) => out(`  ${dim('›')} ${m}`);
  if (s.source === 'capture') {
    const files = await capture(s.capture, config.root, undefined, step);
    out(`${green('✓')} ${files.length} screenshot${files.length === 1 ? '' : 's'} in ${shown(dirname(files[0] ?? s.capture.dir)) || '.'}`);
  }
  if (local) {
    const files = await takeLocal(local, config.root, undefined, step);
    out(`${green('✓')} ${files.length} local screenshot${files.length === 1 ? '' : 's'} in ${shown(dirname(files[0] ?? local.dir)) || '.'}`);
  }
  return 0;
}

function openBrowser(url: string): void {
  if (process.env.CI || !process.stdout.isTTY) return;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  import('node:child_process').then(({ spawn }) => {
    try {
      spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
    } catch {}
  });
}

async function doctor(configPath: string | undefined, live = false): Promise<number> {
  out(`${bold('sprint-review doctor')}\n`);
  const show = (good: boolean, text: string, fix?: string, warning = false) => out(`${warning ? yellow('!') : good ? green('✓') : red('✗')} ${text}${(!good || warning) && fix ? `\n    ${dim(fix)}` : ''}`);
  let config: Config;
  try {
    config = configOrDefaults(configPath);
    show(true, configPath || findConfigFile() ? `Config read from ${shown(config.root) || '.'}` : 'No config file: using defaults');
  } catch (e) {
    show(false, (e as Error).message);
    return 1;
  }
  if (live) out(dim(`--live: one or two tiny calls to ${config.model.name}${isLocal(config.model.provider) ? '' : ', a fraction of a cent'}.`));
  const lines = await doctorChecks(config, process.cwd(), process.env, fetch, { live });
  for (const l of lines) show(l.ok, l.text, l.fix, l.warning);
  const ok = lines.every((l) => l.ok);
  const next = live ? '' : ` ${dim('To try the model too, run sprint-review doctor --live (a fraction of a cent).')}`;
  out(ok ? `\n${green('All set.')} Run ${bold('sprint-review generate')}.${next}` : `\n${yellow('Fix the items above, then run doctor again.')}`);
  return ok ? 0 : 1;
}

function icons(): number {
  const keys = Object.entries(ICONS);
  const width = Math.max(...keys.map(([k]) => k.length));
  for (const [k, v] of keys) out(`  ${k.padEnd(width)}  ${dim(v.label)}`);
  return 0;
}

async function init(flags: { force?: boolean; preset?: string; website?: string; description?: string }): Promise<number> {
  const file = resolve('sprint-review.config.yml');
  if (existsSync(file) && !flags.force) {
    err(`${basename(file)} already exists. Use --force to replace it.`);
    return 1;
  }
  const template = configTemplate();
  const start: SetupAnswers = {
    name: guessName(process.cwd()),
    description: flags.description ?? '',
    website: flags.website ?? guessWebsite(process.cwd()),
    audience: flags.preset ?? 'business',
  };
  let answers = start;
  if (process.stdin.isTTY && process.stdout.isTTY && !process.env.CI) {
    out(`${bold('Set up sprint-review')} ${dim('Enter keeps the value in brackets.')}\n`);
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      answers = await askSetup((q, d) => rl.question(`${q}${d ? dim(` [${d}]`) : ''}: `).then((a) => a || d), start, out);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') throw e;
      err('Setup stopped: nothing was written.');
      return 1;
    } finally {
      rl.close();
    }
  } else if (start.website) {
    const found = await brandSummary(start.website);
    out(found ? `Found on ${start.website}: ${found}` : `${yellow('!')} Could not read a brand from ${start.website}; check brand.from in the config.`);
  }
  writeFileSync(file, configText(template, answers));
  out(`\n${green('✓')} Created ${basename(file)}\n`);
  const steps = [
    !answers.description && 'Fill in the product description',
    !answers.website && 'Set brand.from to your website, for your logo, color and fonts',
    'export ANTHROPIC_API_KEY=...',
    `${bold('npx @guuskeunen/sprint-review doctor --live')} to check the setup and try the model once (a fraction of a cent)`,
    `${bold('npx @guuskeunen/sprint-review')} to write the review`,
  ].filter(Boolean);
  out(`Next:\n${steps.map((x, i) => `  ${i + 1}. ${x}`).join('\n')}`);
  return 0;
}

/** sprint-review serve: the web service, until it is stopped. */
async function serve(flags: { port?: string; host?: string; repos?: string; parallel?: string; config?: string }): Promise<number> {
  const port = Number(flags.port ?? process.env.PORT ?? 8080);
  const parallel = Number(flags.parallel ?? 1);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new ConfigError('--port must be a port number.');
  if (!Number.isInteger(parallel) || parallel < 1 || parallel > 8) throw new ConfigError('--parallel must be 1 to 8.');
  const configFile = flags.config ? resolve(flags.config) : findConfigFile(process.cwd());
  const reposRoot = flags.repos ? resolve(flags.repos) : null;
  if (reposRoot && !existsSync(reposRoot)) throw new ConfigError(`--repos ${reposRoot} does not exist.`);
  // A missing model key would fail every request: say so now, before anyone calls.
  clientFor((configFile ? loadConfig(configFile) : configOrDefaults(undefined)).model);
  const host = flags.host ?? process.env.HOST ?? '127.0.0.1';
  const running = await startServer({ port, host, token: process.env.SPRINT_REVIEW_TOKEN || null, configFile, reposRoot, parallel, log: (l) => out(`  ${dim('›')} ${l}`) });
  out(`${orange('●')} ${bold('sprint-review')} ${dim(`v${pkg.version}`)} serving on ${running.url}`);
  out(dim(`  config: ${configFile ?? 'defaults'} · repos: ${reposRoot ?? 'GitHub URLs only'} · token: ${process.env.SPRINT_REVIEW_TOKEN ? 'required' : 'none (this computer only)'}`));
  const stop = () => void running.close().then(() => process.exit(0));
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  return new Promise<number>(() => {});
}

/** Works without a config: sensible defaults, the product named after the folder or package.json. */
/** The config given, else the one found from `from` upward in the repository (the current folder, or a review's folder). */
function configOrDefaults(path: string | undefined, from = process.cwd()): Config {
  if (path) return loadConfig(path);
  const found = findConfigFile(from);
  if (found) return loadConfig(found);
  return normalize({ product: { name: guessName(process.cwd()) } }, process.cwd());
}

function rangeFrom(flags: Flags, config: Config): Range {
  try {
    return rangeFor(flags, config.sprint.days, (option) => `--${option}`);
  } catch (e) {
    throw new ConfigError((e as Error).message);
  }
}

function out(s: string): void {
  process.stdout.write(s + '\n');
}
function err(s: string): void {
  process.stderr.write(`${red('error')} ${s}\n`);
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (e: unknown) => {
    // A mistyped option is the user's to fix, not a crash: no stack trace, a pointer to the options.
    const badOption = e instanceof Error && 'code' in e && String(e.code).startsWith('ERR_PARSE_ARGS');
    const known = badOption || e instanceof ConfigError || e instanceof GitError || e instanceof ModelError || e instanceof WriterError || e instanceof NothingToReview || e instanceof CaptureError || e instanceof PptxError;
    err(badOption ? `${(e as Error).message.split('. ')[0]}. Run sprint-review --help to see the options.` : e instanceof Error ? e.message : String(e));
    if (!known && e instanceof Error && e.stack) process.stderr.write(dim(e.stack) + '\n');
    process.exit(1);
  },
);

/** A path as the user can follow it: relative to where they are, absolute when it lies outside. */
function shown(p: string): string {
  const r = relative(process.cwd(), p);
  return r === '' ? '.' : r.startsWith('..') || isAbsolute(r) ? p : r;
}

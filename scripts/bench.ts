// Runs the quality benchmark. Usage:
//   node scripts/bench.ts                       # the configured default (Claude), needs ANTHROPIC_API_KEY
//   node scripts/bench.ts --provider ollama --model qwen3:32b
//   node scripts/bench.ts --cases bike-shop,cli-library
//   node scripts/bench.ts --echo                # no API: checks the harness itself
//   node scripts/bench.ts --baseline            # only the baseline: the git log pasted into a chat
//   node scripts/bench.ts --compare             # sprint-review and the baseline side by side, then what each delivers
//   node scripts/bench.ts --pictures            # the picture benchmark (screenshots.check), needs Chrome
//   node scripts/bench.ts --judge [--repos excalidraw,outline] [--prs] [--setup list,budget,meeting] [--yes]
//                                               # the blind judge on real repositories (bench/real/): prints the cost, runs with --yes
//   node scripts/bench.ts --whole-job [--cases bike-shop-screens,excalidraw] [--judge-provider gemini --judge-model ...] [--yes]
//                                               # the whole job: sprint-review's deck against one made by hand in a chat, judged from slide pictures
//   node scripts/bench.ts --whole-job [--out <dir>] [--repeat 2] --yes
//                                               # keeps the decks in bench/runs/<date>-whole-job-<label>/ (or --out); --repeat runs each way again
//   node scripts/bench.ts --whole-job --from bench/runs/<run> --judge-provider gemini --judge-model gemini-3.1-pro-preview [--yes]
//                                               # judges a saved run again with another model, without making the decks again
//   node scripts/bench.ts --judge --judge-provider gemini [--judge-model gemini-3.1-pro-preview]
//                                               # another model judges; the writer's own by default
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { baselineReport, compareReport, EchoModel, isFatal, loadCases, report, runBaseline, runCase, type BaselineResult, type Comparison, type Score } from '../bench/bench.ts';
import { loadPictureCases, pictureReport, runPictureCase, type PictureScore } from '../bench/pictures.ts';
import { loadRealCases } from '../bench/judge.ts';
import { parseSetups } from '../bench/judge-prompts.ts';
import { runJudge } from '../bench/judge-run.ts';
import { runWholeJob, WholeJobEcho } from '../bench/whole-job.ts';
import { runRejudge } from '../bench/whole-job-saved.ts';
import { basename, resolve } from 'node:path';
import { launchOptions, loadPlaywright } from '../src/screens/capture.ts';
import { localDay } from '../src/git/history.ts';
import { normalize } from '../src/config.ts';
import { clientFor } from '../src/ai/providers.ts';
import type { ModelClient } from '../src/ai/model.ts';

const { values } = parseArgs({ options: { provider: { type: 'string' }, model: { type: 'string' }, cases: { type: 'string' }, echo: { type: 'boolean' }, pictures: { type: 'boolean' }, baseline: { type: 'boolean' }, compare: { type: 'boolean' }, judge: { type: 'boolean' }, 'whole-job': { type: 'boolean' }, repos: { type: 'string' }, prs: { type: 'boolean' }, setup: { type: 'string' }, 'judge-provider': { type: 'string' }, 'judge-model': { type: 'string' }, yes: { type: 'boolean' }, label: { type: 'string' }, out: { type: 'string' }, from: { type: 'string' }, repeat: { type: 'string' } } });
const modelConfig: Record<string, unknown> = { ...(values.provider ? { provider: values.provider } : {}), ...(values.model ? { name: values.model } : {}), fallback: null };
const resolved = normalize({ model: modelConfig }, process.cwd()).model;
// The judge and the whole job without --yes only read GitHub and print the estimate: no key needed, and no model is asked.
const gated = (values.judge || values['whole-job']) && !values.yes;
const notAsked: ModelClient = { ask: async () => { throw new Error('The model is not asked without --yes.'); } };
const model: ModelClient = values.echo ? (values['whole-job'] ? new WholeJobEcho(new EchoModel()) : new EchoModel()) : gated ? notAsked : clientFor(resolved);
// Another judge: its own provider and model, the writer's provider when only the model is named.
const judgeProvider = values['judge-provider'] ?? (values['judge-model'] ? values.provider : undefined);
const judgeConfig = values['judge-provider'] || values['judge-model'] ? normalize({ model: { ...(judgeProvider ? { provider: judgeProvider } : {}), ...(values['judge-model'] ? { name: values['judge-model'] } : {}), fallback: null } }, process.cwd()).model : null;
const judge = judgeConfig ? { model: values.echo ? new EchoModel() : values.yes ? clientFor(judgeConfig) : notAsked, config: judgeConfig } : undefined;
const rejudgedBy = judgeConfig ?? resolved;
const label = values.label ?? (values.echo ? 'echo (harness check)' : values.from ? `${basename(resolve(values.from))} judged again by ${rejudgedBy.provider} ${rejudgedBy.name}` : `${resolved.provider} ${resolved.name}${judgeConfig ? ` judged by ${judgeConfig.provider} ${judgeConfig.name}` : ''}`);
const names = values.cases ? values.cases.split(',') : [];
const kind = values['whole-job'] ? 'whole-job-' : values.judge ? 'judge-' : values.pictures ? 'pictures-' : values.compare ? 'compare-' : values.baseline ? 'baseline-' : '';
let md: string;
try {
  md = values['whole-job'] ? await wholeJobBench() : values.judge ? await judgeBench() : values.pictures ? await pictureBench() : values.compare ? await compareBench() : values.baseline ? await baselineBench() : await textBench();
} catch (e) {
  // A rejected key or used-up credits: say so once, and save no report of zeros.
  if (!isFatal(e)) throw e;
  process.stderr.write(`\nStopped: ${(e as Error).message.split('\n')[0]}\nNothing was saved.\n`);
  process.exit(1);
}
process.stdout.write(md);
if (!values.echo) {
  const dir = fileURLToPath(new URL('../bench/results/', import.meta.url));
  mkdirSync(dir, { recursive: true });
  // A second run on the same day gets its own file: an earlier report is never overwritten.
  const base = `${dir}${localDay()}-${kind}${label.replace(/[^\w.-]+/g, '-')}`;
  let file = `${base}.md`;
  for (let n = 2; existsSync(file); n++) file = `${base}-${n}.md`;
  writeFileSync(file, md);
  process.stderr.write(`\nSaved ${file}\n`);
}

async function textBench(): Promise<string> {
  const scores: Score[] = [];
  for (const c of loadCases(names)) {
    process.stderr.write(`› ${c.name}… `);
    const started = Date.now();
    const { score } = await runCase(c, model, modelConfig);
    process.stderr.write(`${score.total}/100 (${((Date.now() - started) / 1000).toFixed(0)}s)\n`);
    scores.push(score);
  }
  return report(scores, label);
}

async function baselineBench(): Promise<string> {
  const results: BaselineResult[] = [];
  for (const c of loadCases(names)) {
    process.stderr.write(`› ${c.name} (asked directly)… `);
    const started = Date.now();
    const result = await runBaseline(c, model, modelConfig);
    results.push(result);
    // A case with pull requests is also asked with them pasted, as a diligent person would.
    const pasted = c.github ? await runBaseline(c, model, modelConfig, { pullRequests: true }) : null;
    if (pasted) results.push(pasted);
    process.stderr.write(`${result.score.total}/100${pasted ? `, with PRs pasted ${pasted.score.total}/100` : ''} (${((Date.now() - started) / 1000).toFixed(0)}s)\n`);
  }
  return baselineReport(results, `${label}, asked directly`);
}

async function compareBench(): Promise<string> {
  const rows: Comparison[] = [];
  for (const c of loadCases(names)) {
    process.stderr.write(`› ${c.name}… `);
    const started = Date.now();
    const { score: pipeline, got } = await runCase(c, model, modelConfig);
    const baseline = await runBaseline(c, model, modelConfig);
    const pasted = c.github ? await runBaseline(c, model, modelConfig, { pullRequests: true }) : undefined;
    process.stderr.write(`sprint-review ${pipeline.total}/100, asked directly ${baseline.score.total}/100${pasted ? `, with PRs pasted ${pasted.score.total}/100` : ''} (${((Date.now() - started) / 1000).toFixed(0)}s)\n`);
    rows.push({ pipeline, got, baseline, ...(pasted ? { pasted } : {}) });
  }
  return compareReport(rows, label);
}

/** The blind judge: reads the repositories first (GitHub only), prints the estimate, and asks the model only with --yes. */
async function judgeBench(): Promise<string> {
  const cases = loadRealCases(values.repos ? values.repos.split(',') : []);
  if (!cases.length) throw new Error(`No real repositories called ${values.repos} in bench/real/.`);
  const { report, message } = await runJudge(cases, model, modelConfig, { echo: !!values.echo, yes: !!values.yes, prs: !!values.prs, setups: parseSetups(values.setup), judge, label, progress: (m) => process.stderr.write(m) });
  if (!report) {
    process.stderr.write(`${message}\n`);
    process.exit(1);
  }
  return report;
}

/** The whole job: the cases with screenshots and a brand, and the real repositories; prints the estimate, and asks the model only with --yes. */
async function wholeJobBench(): Promise<string> {
  if (values.from) return rejudgeBench(values.from);
  const repeat = values.repeat ? Number(values.repeat) : 1;
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 5) throw new Error(`--repeat takes a whole number from 1 to 5, not ${values.repeat}.`);
  const samples = loadCases().filter((c) => c.config.screenshots && c.config.brand && (!names.length || names.includes(c.name)));
  const reals = loadRealCases().filter((c) => !names.length || names.includes(c.name));
  if (!samples.length && !reals.length) throw new Error(`No whole-job cases called ${values.cases}: the cases with screenshots and a brand in bench/cases/, and the repositories in bench/real/.`);
  // Another provider starts from its own default model, unless --judge-model names one.
  const judgeModelConfig = { ...(values['judge-provider'] ? { provider: values['judge-provider'], fallback: null } : modelConfig), ...(values['judge-model'] ? { name: values['judge-model'] } : {}) };
  const judgeConfig = values['judge-provider'] || values['judge-model'] ? normalize({ model: judgeModelConfig }, process.cwd()) : null;
  const judge = judgeConfig ? { config: judgeConfig, model: values.echo ? model : gated ? notAsked : clientFor(judgeConfig.model) } : undefined;
  const { report, message } = await runWholeJob({ samples, reals }, model, modelConfig, { echo: !!values.echo, yes: !!values.yes, label, repeat, ...(values.out ? { save: resolve(values.out) } : {}), ...(judge ? { judge } : {}), progress: (m) => process.stderr.write(m) });
  if (!report) {
    process.stderr.write(`${message}\n`);
    process.exit(1);
  }
  return report;
}

/** --whole-job --from: only the judge, on a saved run's decks; prints the estimate, and asks the model only with --yes. */
async function rejudgeBench(folder: string): Promise<string> {
  const judgeModelConfig = { ...(values['judge-provider'] ? { provider: values['judge-provider'], fallback: null } : modelConfig), ...(values['judge-model'] ? { name: values['judge-model'] } : {}) };
  const config = normalize({ model: judgeModelConfig }, process.cwd());
  const judgeModel: ModelClient = values.echo ? model : gated ? notAsked : clientFor(config.model);
  const { report, message } = await runRejudge(resolve(folder), { model: judgeModel, config }, { echo: !!values.echo, yes: !!values.yes, label, progress: (m) => process.stderr.write(m) });
  if (!report) {
    process.stderr.write(`${message}\n`);
    process.exit(1);
  }
  return report;
}

/** The mock screens are rendered in the same browser screenshots are taken with. */
async function pictureBench(): Promise<string> {
  const found = await loadPlaywright();
  if (!found) throw new Error('The picture benchmark renders its screens with Playwright: npm install --save-dev playwright-core');
  const browser = (await found.chromium.launch(launchOptions(found.core))) as unknown as import('playwright-core').Browser;
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const render = async (html: string) => {
    await page.setContent(html);
    const png = await page.screenshot({ fullPage: true });
    // Where the change is, as fractions of the whole page: what a close-up must cover.
    const change = await page.evaluate(() => {
      const el = document.querySelector('[data-change]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const W = document.documentElement.scrollWidth;
      const H = document.documentElement.scrollHeight;
      return { x: r.left / W, y: r.top / H, w: r.width / W, h: r.height / H };
    });
    return { png, change };
  };
  const scores: PictureScore[] = [];
  try {
    for (const c of loadPictureCases(names)) {
      process.stderr.write(`› ${c.name}… `);
      const started = Date.now();
      const score = await runPictureCase(c, model, render, modelConfig);
      process.stderr.write(`${score.total}/100 (${((Date.now() - started) / 1000).toFixed(0)}s)\n`);
      scores.push(score);
    }
  } finally {
    await browser.close();
  }
  return pictureReport(scores, label);
}

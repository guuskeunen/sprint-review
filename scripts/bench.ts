// Runs the quality benchmark. Usage:
//   node scripts/bench.ts                       # the configured default (Claude), needs ANTHROPIC_API_KEY
//   node scripts/bench.ts --provider ollama --model qwen3:32b
//   node scripts/bench.ts --cases bike-shop,cli-library
//   node scripts/bench.ts --echo                # no API: checks the harness itself
//   node scripts/bench.ts --baseline            # only the baseline: the git log pasted into a chat
//   node scripts/bench.ts --compare             # sprint-review and the baseline side by side, then what each delivers
//   node scripts/bench.ts --pictures            # the picture benchmark (screenshots.check), needs Chrome
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { baselineReport, compareReport, EchoModel, isFatal, loadCases, report, runBaseline, runCase, type BaselineResult, type Comparison, type Score } from '../bench/bench.ts';
import { loadPictureCases, pictureReport, runPictureCase, type PictureScore } from '../bench/pictures.ts';
import { launchOptions, loadPlaywright } from '../src/screens/capture.ts';
import { normalize } from '../src/config.ts';
import { clientFor } from '../src/ai/providers.ts';

const { values } = parseArgs({ options: { provider: { type: 'string' }, model: { type: 'string' }, cases: { type: 'string' }, echo: { type: 'boolean' }, pictures: { type: 'boolean' }, baseline: { type: 'boolean' }, compare: { type: 'boolean' }, label: { type: 'string' } } });
const modelConfig: Record<string, unknown> = { ...(values.provider ? { provider: values.provider } : {}), ...(values.model ? { name: values.model } : {}), fallback: null };
const resolved = normalize({ model: modelConfig }, process.cwd()).model;
const model = values.echo ? new EchoModel() : clientFor(resolved);
const label = values.label ?? (values.echo ? 'echo (harness check)' : `${resolved.provider} ${resolved.name}`);
const names = values.cases ? values.cases.split(',') : [];
const kind = values.pictures ? 'pictures-' : values.compare ? 'compare-' : values.baseline ? 'baseline-' : '';
let md: string;
try {
  md = values.pictures ? await pictureBench() : values.compare ? await compareBench() : values.baseline ? await baselineBench() : await textBench();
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
  const base = `${dir}${new Date().toISOString().slice(0, 10)}-${kind}${label.replace(/[^\w.-]+/g, '-')}`;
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

/**
 * Judging a whole-job run again, without making its decks again: `--whole-job --from <folder>`.
 * A run keeps every case in a folder of its own (bench/runs/<date>-whole-job-<label>/<case>/):
 * both decks' HTML, the slide pictures the judge saw, the case's screenshots and manifest.json,
 * which holds the evidence, the deck records the delivery score is measured on and the effort.
 * This loads those folders, asks only the judge, in both orders, and writes the same report: the
 * verdict of the new judge, and the delivery score measured again from the saved records.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Config } from '../src/config.ts';
import { metered, priceOf } from '../src/ai/costs.ts';
import type { ModelClient } from '../src/ai/model.ts';
import { deliveryOf } from './delivery.ts';
import { estimateLine, judgeGate, type Estimate } from './judge-cost.ts';
import { measuresOf, type CapturedDeck } from './whole-job-capture.ts';
import {
  brandList,
  brandOf,
  BY_HAND,
  deliveryCase,
  IMAGE_TOKENS,
  judgeWholeOnce,
  SIZES,
  usdOf,
  WAYS,
  wayInput,
  wholeJobReport,
  wholeOutcome,
  type Evidence,
  type Manifest,
  type Way,
  type WayResult,
  type WholeResult,
} from './whole-job.ts';

/** One saved case, loaded: what the judge gets, and the run's result without a verdict. */
export interface SavedCase {
  dir: string;
  manifest: Manifest;
  evidence: Evidence;
  result: WholeResult;
}

/** The case folders of a run: the folder itself when it holds manifest.json, else its folders that do. */
export function savedCaseDirs(folder: string): string[] {
  if (existsSync(join(folder, 'manifest.json'))) return [folder];
  if (!existsSync(folder)) throw new Error(`No such folder: ${folder}`);
  const dirs = readdirSync(folder)
    .sort()
    .map((d) => join(folder, d))
    .filter((d) => statSync(d).isDirectory() && existsSync(join(d, 'manifest.json')));
  if (!dirs.length) throw new Error(`No manifest.json in ${folder} or its folders: point --from at the folder a --whole-job run printed.`);
  return dirs;
}

/** A saved case as the judge and the report take it. The judge answers with `judgeConfig`'s room. */
export async function loadSaved(dir: string, judgeConfig: Config): Promise<SavedCase> {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest;
  if (manifest.version !== 1) throw new Error(`${dir}/manifest.json: version ${String(manifest.version)} is not one this harness reads.`);
  const brand = manifest.brand ? await brandOf({ ...(manifest.brand.color ? { color: manifest.brand.color } : {}), ...(manifest.brand.logo ? { logo: manifest.brand.logo } : {}), fonts: { ...(manifest.brand.fonts.heading ? { heading: manifest.brand.fonts.heading } : {}), ...(manifest.brand.fonts.body ? { body: manifest.brand.fonts.body } : {}) } }) : null;
  const byId = new Map(manifest.screens.map((s) => [s.id, s]));
  const screens = manifest.attached.map((id) => {
    const s = byId.get(id);
    if (!s) throw new Error(`${dir}/manifest.json: the attached screenshot ${id} is not among its screens.`);
    return { key: s.key, name: s.name, png: readFileSync(join(dir, s.file)) };
  });
  const evidence: Evidence = { product: manifest.product, log: manifest.evidence.log, prs: manifest.evidence.prs, screens, brand, config: judgeConfig };
  const ways: Partial<Record<Way, WayResult>> = {};
  for (const way of WAYS) {
    const w = manifest.ways[way];
    if (!w) continue;
    const deck: CapturedDeck | null = w.deck
      ? {
          rule: w.deck.rule,
          selector: w.deck.selector,
          total: w.deck.total,
          unreached: w.deck.unreached,
          slides: w.slides.map((file, i) => {
            const s = w.deck!.slides[i];
            return { png: readFileSync(join(dir, file)), overflow: s?.overflow ?? false, smallText: s?.smallText ?? false, images: s?.images ?? [], pictures: [], brand: s?.brand ?? null, logo: s?.logo ?? null, lines: s?.lines ?? [] };
          }),
        }
      : null;
    ways[way] = {
      deck,
      measures: deck ? measuresOf(deck) : null,
      record: w.deck,
      seconds: w.seconds,
      calls: w.calls,
      usd: w.usd,
      ...(w.verified ? { verified: w.verified } : {}),
      ...(w.formats ? { formats: w.formats } : {}),
      ...(w.runs ? { runs: w.runs } : {}),
      ...(w.repeatUsd !== undefined ? { repeatUsd: w.repeatUsd } : {}),
      ...(w.pictures ? { pictures: w.pictures } : {}),
      ...(w.cut ? { cut: w.cut } : {}),
      ...(w.error ? { error: w.error } : {}),
    };
  }
  const measured = deliveryCase({ hashes: manifest.hashes, sources: manifest.sources, pairs: manifest.pairs, brand, screenFiles: manifest.screens });
  const result: WholeResult = {
    job: { name: manifest.case, kind: manifest.kind, commits: manifest.commits, drift: manifest.drift, range: manifest.range, prs: manifest.evidence.prs ? manifest.evidence.prs.split('\n\n---\n\n').length : 0, screens: screens.length, brand: brandList(brand) },
    ways,
    orders: [],
    outcome: null,
    steps: manifest.steps,
    judgeUsd: null,
    delivery: Object.fromEntries(WAYS.map((w) => [w, deliveryOf(measured, wayInput(w, ways[w], manifest.steps[w]))])),
    saved: dir,
  };
  return { dir, manifest, evidence, result };
}

/** What judging the saved cases again costs: two calls per case with both decks, the evidence text and its pictures. */
export function estimateRejudge(saved: SavedCase[], judgeConfig: Config, on = new Date().toISOString().slice(0, 10)): Estimate {
  let calls = 0;
  let input = 0;
  let output = 0;
  for (const s of saved) {
    if (!judgeable(s)) continue;
    const slides = WAYS.reduce((n, w) => n + (s.result.ways[w]?.deck?.slides.length ?? 0), 0);
    const pictures = (s.evidence.brand?.logo ? 1 : 0) + s.evidence.screens.length + slides;
    calls += 2;
    input += 2 * (Math.ceil((s.evidence.log.length + s.evidence.prs.length + SIZES.judgeText) / 4) + pictures * IMAGE_TOKENS);
    output += 2 * SIZES.judgeOut;
  }
  const p = priceOf(judgeConfig.model, judgeConfig.model.name, on);
  return { calls, input, output, usd: p ? (input * p.input + output * p.output) / 1_000_000 : null, model: judgeConfig.model.name };
}

const judgeable = (s: SavedCase) => WAYS.every((w) => s.result.ways[w]?.deck?.slides.length);

export interface RejudgeOptions {
  echo: boolean;
  yes: boolean;
  label: string;
  progress?: (m: string) => void;
}

/** --from: load the saved cases, estimate, then only the judge in both orders, and the same report. */
export async function runRejudge(folder: string, judge: { model: ModelClient; config: Config }, options: RejudgeOptions): Promise<{ report: string | null; message: string }> {
  const step = options.progress ?? (() => {});
  const saved: SavedCase[] = [];
  for (const dir of savedCaseDirs(folder)) saved.push(await loadSaved(dir, judge.config));
  step(`Loaded ${saved.length} saved case${saved.length === 1 ? '' : 's'} from ${folder}: ${saved.map((s) => s.manifest.case).join(', ')}\n`);
  const estimate = estimateRejudge(saved, judge.config);
  const gate = judgeGate(options, estimate);
  if (!gate.run) return { report: null, message: gate.message };
  step(`${gate.message}\n`);
  for (const s of saved) {
    if (!judgeable(s)) {
      step(`› ${s.manifest.case}: not judged, a way has no deck\n`);
      continue;
    }
    step(`› ${s.manifest.case}: the judge in both orders… `);
    const meter = metered(judge.model);
    const decks = { 'sprint-review': s.result.ways['sprint-review']!.deck!, [BY_HAND]: s.result.ways[BY_HAND]!.deck! } as Record<Way, CapturedDeck>;
    s.result.orders = [await judgeWholeOnce(meter, s.evidence, decks, 'sprint-review', BY_HAND), await judgeWholeOnce(meter, s.evidence, decks, BY_HAND, 'sprint-review')];
    s.result.outcome = wholeOutcome(s.result.orders);
    s.result.judgeUsd = usdOf(meter.calls, judge.config);
    step(`${s.result.outcome}\n`);
  }
  const spent = saved.map((s) => s.result.judgeUsd ?? 0);
  const cost = options.echo
    ? undefined
    : `Judged again from ${folder}, without making the decks again: the slides are the saved ones, the delivery score is measured again from the saved records, and the effort is the first run's. Spent on the judge: ${saved.some((s) => s.result.judgeUsd === null && s.result.orders.length) ? 'unknown (no price for the model)' : `about $${spent.reduce((n, x) => n + x, 0).toFixed(2)}`}; estimated before: ${estimateLine(estimate)}`;
  return { report: wholeJobReport(saved.map((s) => s.result), options.label, cost), message: gate.message };
}

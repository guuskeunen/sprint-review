/** A whole judge run: read every repository (GitHub only), estimate, then judge in every chosen setup, unless the gate says no. */
import { costOf, metered } from '../src/ai/costs.ts';
import type { ModelClient } from '../src/ai/model.ts';
import { judgeCase, prepare, realConfig, type Judge, type JudgeResult, type Prepared, type RealCase } from './judge.ts';
import { estimateJudge, estimateLine, judgeGate } from './judge-cost.ts';
import { SETUP_NAMES, type SetupName } from './judge-prompts.ts';
import { judgeReport } from './judge-report.ts';

export interface RunOptions {
  echo: boolean;
  yes: boolean;
  prs?: boolean;
  /** The setups to judge in; all three when not given. */
  setups?: SetupName[];
  /** Another model as the judge; the writer's own when not given. */
  judge?: Judge;
  label: string;
  progress?: (m: string) => void;
  fetch?: typeof fetch;
}

export async function runJudge(cases: RealCase[], model: ModelClient, modelConfig: Record<string, unknown>, options: RunOptions): Promise<{ report: string | null; message: string }> {
  const step = options.progress ?? (() => {});
  const setups = options.setups ?? [...SETUP_NAMES];
  // The days of a range are UTC days, as pinned: a run on another machine reads the same commits.
  process.env.TZ = 'UTC';
  const prepared: Prepared[] = [];
  for (const rc of cases) {
    step(`› ${rc.name}: reading ${rc.repo} through the GitHub API… `);
    const p = await prepare(rc, modelConfig, options.fetch);
    step(`${p.commits.length} commits${p.drift ? ` (not as pinned: ${p.drift})` : ''}\n`);
    prepared.push(p);
  }
  const config = prepared[0]?.config ?? realConfig(cases[0]!, modelConfig);
  const estimate = () => estimateJudge(prepared, config, { prs: options.prs, setups, judge: options.judge?.config });
  const gate = judgeGate(options, estimate());
  if (!gate.run) return { report: null, message: gate.message };
  step(`${gate.message}\n`);
  const meter = metered(model);
  const judgeMeter = options.judge ? metered(options.judge.model) : meter;
  const results: JudgeResult[] = [];
  for (const p of prepared) {
    step(`› ${p.rc.name}: both ways, then the judge in both orders (${setups.join(', ')})… `);
    const r = await judgeCase(p, meter, { prs: options.prs, setups, judge: { model: judgeMeter, config: options.judge?.config ?? p.config.model } });
    step(`${r.error ? `failed: ${r.error}` : r.pairs.map((x) => `${x.setup}: ${x.outcome} against ${x.other}`).join(', ')}\n`);
    results.push(r);
  }
  const on = new Date().toISOString().slice(0, 10);
  const spent = options.echo ? undefined : [costOf(meter.calls, config.model, on), ...(options.judge ? [costOf(judgeMeter.calls, options.judge.config, on)] : [])];
  const calls = meter.calls.length + (options.judge ? judgeMeter.calls.length : 0);
  const usd = spent?.every((s) => s.usd !== null) ? spent.reduce((n, s) => n + s.usd!, 0) : null;
  const cost = spent ? `Spent: ${usd === null ? `unknown (no price for ${spent.flatMap((s) => s.unpriced).join(', ')})` : `about $${usd.toFixed(2)}`} in ${calls} calls; estimated before the run: ${estimateLine(estimate())}` : undefined;
  const judgeName = options.judge && (options.judge.config.provider !== config.model.provider || options.judge.config.name !== config.model.name) ? `${options.judge.config.provider} ${options.judge.config.name}` : undefined;
  return { report: judgeReport(results, options.label, cost, judgeName), message: gate.message };
}

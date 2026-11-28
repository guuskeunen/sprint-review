/** What a judge run will cost, before paying: the calls it makes and their rough tokens, at list prices. */
import type { Config, ModelConfig } from '../src/config.ts';
import { priceOf } from '../src/ai/costs.ts';
import { waysOf, type JudgeOptions, type Prepared } from './judge.ts';
import { SETUP_NAMES } from './judge-prompts.ts';

/** Rough tokens of a text: four characters each. */
const tokens = (chars: number) => Math.ceil(chars / 4);

/** Rough sizes of the parts of a run that the input doesn't fix: system prompts, decks and answers. */
const SIZES = { writerSystem: 8000, writerOut: 3000, deck: 3000, readerSystem: 2500, readerOut: 500, reviseOut: 800, directOut: 1500, judgeOut: 1000 };

export interface Estimate {
  calls: number;
  input: number;
  output: number;
  /** null when a model has no known price (set model.price). */
  usd: number | null;
  model: string;
  /** When another model judges: its calls and name (they are counted in the totals too). */
  judge?: { calls: number; model: string };
}

/** Calls and tokens on one model. */
interface Bucket {
  calls: number;
  input: number;
  output: number;
}

const priced = (b: Bucket, config: ModelConfig, on: string) => {
  const price = priceOf(config, config.name, on);
  return price ? (b.input * price.input + b.output * price.output) / 1_000_000 : null;
};

/**
 * The calls a judge run makes and their rough tokens, priced with the model's list price: per
 * repository the writer, its reader, one rewrite and the reader on the final slides; each direct
 * ask and its reader (the plain ones for `list` and `meeting`, which share them, and one more for
 * `budget`); and two judge calls per pair in each setup. An estimate: the writer's answers and
 * the rewrite vary, and cached input costs less.
 */
export function estimateJudge(prepared: Prepared[], config: Config, options: Omit<JudgeOptions, 'judge'> & { judge?: ModelConfig } = {}, on = new Date().toISOString().slice(0, 10)): Estimate {
  const setups = options.setups ?? [...SETUP_NAMES];
  const writer: Bucket = { calls: 0, input: 0, output: 0 };
  const judge: Bucket = { calls: 0, input: 0, output: 0 };
  const call = (b: Bucket, inChars: number, out: number) => {
    b.calls += 1;
    b.input += tokens(inChars);
    b.output += out;
  };
  const reader = () => call(writer, SIZES.deck + SIZES.readerSystem, SIZES.readerOut);
  for (const p of prepared) {
    call(writer, p.writerLog.length + SIZES.writerSystem, SIZES.writerOut);
    reader();
    call(writer, SIZES.deck + SIZES.writerSystem, SIZES.reviseOut);
    reader();
    const evidence = p.log.length + p.prs.length;
    const judged = () => call(judge, evidence + 2 * SIZES.deck + 2500, SIZES.judgeOut);
    const { plain, budget } = waysOf(p, options);
    const asked = (pasted: boolean, extra: number) => {
      call(writer, Math.min(p.log.length + (pasted ? p.prs.length : 0), p.config.model.maxInputChars) + 700 + extra, SIZES.directOut);
      reader();
    };
    for (const way of plain) asked(way === 'asked directly + PRs pasted', 0);
    if (budget) asked(budget === 'asked directly + PRs pasted, same budget', 400);
    // Two judge calls per pair: both orders.
    for (const setup of setups) {
      for (let pairs = setup === 'budget' ? 1 : plain.length; pairs > 0; pairs--) {
        judged();
        judged();
      }
    }
  }
  const judgeConfig = options.judge ?? config.model;
  const other = judgeConfig.provider !== config.model.provider || judgeConfig.name !== config.model.name;
  const [w, j] = [priced(writer, config.model, on), priced(judge, judgeConfig, on)];
  return {
    calls: writer.calls + judge.calls,
    input: writer.input + judge.input,
    output: writer.output + judge.output,
    usd: w === null || j === null ? null : w + j,
    model: config.model.name,
    ...(other ? { judge: { calls: judge.calls, model: judgeConfig.name } } : {}),
  };
}

export function estimateLine(e: Estimate): string {
  return `${e.calls} calls, about ${e.input.toLocaleString('en-US')} input and ${e.output.toLocaleString('en-US')} output tokens with ${e.model}${e.judge ? ` (the ${e.judge.calls} judge calls with ${e.judge.model})` : ''}: ${e.usd === null ? 'no known price for this model (set model.price)' : `about $${e.usd.toFixed(2)}`}.`;
}

/** Whether a judge run may start: with --echo it costs nothing; a live run needs --yes after the estimate. */
export function judgeGate(options: { echo: boolean; yes: boolean }, estimate: Estimate): { run: boolean; message: string } {
  if (options.echo) return { run: true, message: 'No model (--echo): no cost.' };
  if (!options.yes) return { run: false, message: `Estimated cost: ${estimateLine(estimate)}\nNothing was sent to the model. Run again with --yes to spend it.` };
  return { run: true, message: `Estimated cost: ${estimateLine(estimate)}` };
}

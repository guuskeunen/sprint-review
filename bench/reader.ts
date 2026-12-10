/**
 * The same second reader for every way. sprint-review's writer has a reader that flags the lines
 * its audience would get stuck on; the benchmark runs that very reader (readSlides in
 * src/ai/writer.ts, the same prompt and the same reading_report tool) on the final slides of each
 * way, after sprint-review's rewrite and on the direct answer as it came back. What each way
 * ships is read; what it ships is scored the same.
 */
import { readSlides } from '../src/ai/writer.ts';
import type { Config } from '../src/config.ts';
import type { ModelClient } from '../src/ai/model.ts';
import { pointText, type Review, type WrittenReview } from '../src/types.ts';
import { isFatal } from './bench.ts';

export interface Read {
  /** The lines the reader got stuck on, each with why. */
  stumbles: string[];
  /** The reader gave no answer: counted as one stumble, as the pipeline's own "Not proofread" warning is. */
  failed?: string;
}

/** A finished review as the reader reads it: every line on the slides, nothing else. */
export function writtenOf(review: Review): WrittenReview {
  return {
    headline: review.headline,
    summaryNotes: null,
    themes: review.themes.map((t) => ({ title: t.title, icon: t.icon, screen: null, device: t.device, value: t.value, effect: t.effect, points: t.points.map(pointText), notes: null })),
    underTheHood: review.underTheHood,
    alsoShipped: review.alsoShipped ?? [],
    questions: review.questions,
    screenCaptions: Object.fromEntries(review.screens.filter((s) => s.caption).map((s) => [s.name, s.caption!])),
    roadmap: [],
    answered: [],
    forAudience: review.forAudience ?? [],
    checks: [],
  };
}

/** The reader on a review's final slides. A failed read is noted; a rejected key stops the run. */
export async function readFinal(model: ModelClient, config: Config, review: Review): Promise<Read> {
  try {
    const { flagged } = await readSlides(model, config, writtenOf(review));
    return { stumbles: flagged.map((f) => (f.why ? `${f.text} (${f.why})` : f.text)) };
  } catch (e) {
    if (isFatal(e)) throw e;
    return { stumbles: [], failed: (e as Error).message.split('\n')[0] ?? 'no answer' };
  }
}

/** Of the 10 points for a clear read, what one stumble costs. */
export const STUMBLE_POINTS = 2.5;

/** The 10 points for lines the reader stumbles over: 2.5 off per stumble, a failed read counts as one. */
export function readPoints(read: Read): number {
  return Math.max(0, 10 - STUMBLE_POINTS * (read.stumbles.length + (read.failed ? 1 : 0)));
}

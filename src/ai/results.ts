import type { Check, WrittenReview } from '../types.ts';

/**
 * Business results nobody measured. A sprint's commits, pull requests and issues say what changed,
 * not what it did for churn or revenue; a line like "this sprint cut churn by half" there is a
 * hope, or a request to whoever writes the review. On a slide in front of management it becomes a
 * claim. So a result with a size attached (a number, "by half", "doubled") never goes on a slide; naming the metric
 * itself ("managers see churn per month") is fine.
 */

const METRIC = String.raw`(?:churn|revenue|turnover|profit|margin|conversions?|conversion rate|retention|sales|sign-?ups|bookings|orders|MRR|ARR|NPS|satisfaction|support tickets|tickets|costs?)`;
const CHANGE = String.raw`(?:\d+(?:[.,]\d+)?\s*(?:%|percent|x\b|times)|\bby (?:half|a third|a quarter|\d)|\bhalved\b|\bdoubled\b|\btripled\b|\btwice\b)`;
/** A metric and a change in the same sentence, in either order. */
const CLAIM = new RegExp(String.raw`\b${METRIC}\b[^.;]*${CHANGE}|${CHANGE}[^.;]*\b${METRIC}\b`, 'i');

/** Whether a text states a business result with a size. Exported for tests. */
export function unmeasuredResult(text: string): boolean {
  return CLAIM.test(text);
}

/**
 * The review without such results: a point, title or headline that states one is dropped, a
 * sentence of speaker notes is left out, and each is logged with why.
 */
export function withoutUnmeasured(w: WrittenReview): WrittenReview {
  const checks: Check[] = [];
  const reason = 'States a business result (such as churn or revenue) that nothing in the sprint measures. Show it from your own numbers (usage) instead.';
  const keep = (text: string | null): string | null => {
    if (text === null || !unmeasuredResult(text)) return text;
    checks.push({ kind: 'dropped', text, reason });
    return null;
  };
  const sentences = (text: string | null): string | null => {
    if (text === null) return null;
    const parts = text.split(/(?<=[.?])\s+/);
    const kept = parts.filter((s) => keep(s) !== null);
    return kept.length === parts.length ? text : kept.join(' ') || null;
  };
  const themes = w.themes
    .map((t) => ({ ...t, effect: keep(t.effect), points: t.points.filter((p) => keep(p) !== null), notes: sentences(t.notes) }))
    .filter((t) => keep(t.title) !== null && t.points.length > 0);
  return {
    ...w,
    headline: keep(w.headline),
    summaryNotes: sentences(w.summaryNotes),
    themes,
    underTheHood: w.underTheHood.filter((h) => keep(h.text) !== null),
    alsoShipped: w.alsoShipped.filter((a) => keep(a) !== null),
    questions: w.questions.filter((q) => keep(q) !== null),
    screenCaptions: Object.fromEntries(Object.entries(w.screenCaptions).filter(([, c]) => keep(c) !== null)),
    answered: w.answered.filter((a) => keep(a.text) !== null),
    forAudience: w.forAudience.map((g) => ({ ...g, lines: g.lines.filter((l) => keep(l) !== null) })).filter((g) => g.lines.length),
    checks: [...w.checks, ...checks],
  };
}

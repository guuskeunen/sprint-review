import type { Check, WrittenReview } from '../types.ts';

/**
 * Business results nobody measured. A sprint's commits, pull requests and issues say what changed,
 * not what it did for churn or revenue; a line like "this sprint cut churn by half" there is a
 * hope, or a request to whoever writes the review. On a slide in front of management it becomes a
 * claim. So a metric that moved by a size (a number, "by half", "doubled") never goes on a slide; naming the metric
 * itself ("managers see churn per month") or a number that is part of the feature ("orders show the 21% VAT") is fine.
 */

const METRIC = String.raw`(?:churn|revenue|turnover|profit|margin|conversions?|conversion rate|retention|sales|sign-?ups|bookings|orders|MRR|ARR|NPS|satisfaction|support tickets|tickets|costs?)`;
const CHANGE = String.raw`(?:\d+(?:[.,]\d+)?\s*(?:%|percent|x\b|times)|\bby (?:half|a third|a quarter|\d)|\bhalved\b|\bdoubled\b|\btripled\b|\btwice\b)`;
/**
 * A word that says the metric moved. Without one, a number next to a metric is part of the feature
 * ("orders show the 21% VAT", "the orders list loads twice as fast"), not a result.
 */
const MOVED = String.raw`\b(?:cut|cuts|reduc(?:e|ed|es)|drop(?:s|ped)?|fell|fall(?:s|en)?|lower(?:ed|s)?|rais(?:e|ed|es)|increas(?:e|ed|es)|grew|grow(?:s|n)?|rose|ris(?:e|en|es)|up(?!\s+to\b)|down|boost(?:s|ed)?|improv(?:e|ed|es)|sav(?:e|ed|es)|halved|doubled|tripled|decreas(?:e|ed|es)|declin(?:e|ed|es)|jump(?:s|ed)?|climb(?:s|ed)?|more|fewer|less|higher|as (?:many|much))\b`;
const metric = new RegExp(String.raw`\b${METRIC}\b`, 'i');
const change = new RegExp(CHANGE, 'i');
const moved = new RegExp(MOVED, 'i');

/** Whether a text states a business result with a size: one clause names a metric, a size and that it moved. Exported for tests. */
export function unmeasuredResult(text: string): boolean {
  return text.split(/[.;](?!\d)/).some((clause) => metric.test(clause) && change.test(clause) && moved.test(clause));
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

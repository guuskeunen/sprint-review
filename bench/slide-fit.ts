/**
 * Fits on a slide: how the front slides read as slides, measured the same way for every way of
 * making them. Words per point and the points past sprint-review's own limit, titles past the
 * title limit, code terms (file names, paths, identifiers, function calls) and ticket or pull
 * request numbers in the headline, the theme titles and the points. Reported, never scored:
 * sprint-review enforces the word limits and strips ticket numbers in code, so a score here would
 * count its own rules twice (see docs/benchmark.md).
 */
import { EFFECT_WORDS_MAX, POINT_WORDS_MAX, TITLE_WORDS_MAX } from '../src/ai/writer.ts';
import { pointText, type Review } from '../src/types.ts';
import type { Comparison } from './bench.ts';

export interface SlideFit {
  /** Theme points on the front slides. */
  points: number;
  /** Mean words per point, one decimal. */
  wordsPerPoint: number;
  /** Points with more words than POINT_WORDS_MAX, as written. */
  pointsOver: string[];
  /** Theme titles past TITLE_WORDS_MAX words, and a headline past EFFECT_WORDS_MAX. */
  titlesOver: string[];
  /** Code on a front slide: file names, paths, camelCase or snake_case names, function calls, `code`. */
  codeTerms: string[];
  /** Ticket and pull request numbers on a front slide: #123, ABC-123. */
  refs: string[];
}

export const NO_FIT: SlideFit = { points: 0, wordsPerPoint: 0, pointsOver: [], titlesOver: [], codeTerms: [], refs: [] };

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

const EXTENSIONS = 'tsx?|jsx?|mjs|cjs|py|go|rs|java|kt|swift|rb|php|cs|cpp|c|h|ex|exs|heex|vue|svelte|css|scss|html?|json|ya?ml|toml|lock|md|mdx|sql|sh|env|xml|gradle|tf|txt|csv';
/** A file name: name.ext. "Node.js" and "Next.js" are product names, not files: a capitalized word before .js is left alone. */
const FILE = new RegExp(String.raw`(?<![\w/.-])(?![A-Z][a-z]+\.js\b)[\w-]+(?:\.[\w-]+)*\.(?:${EXTENSIONS})\b`, 'g');
/** A path: lowercase segments joined by a slash, such as src/checkout or packages/excalidraw/. */
const PATH = /(?<![\w/.:-])\.{0,2}\/?[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)+\/?/g;
/** Pairs with a slash that are prose, not paths: and/or, 24/7, €5/month. */
const PROSE_SLASH = /^(and\/or|either\/or|w\/o|n\/a|km\/h|24\/7|[\d.]+\/(month|year|day|week|hour|user|seat|mo|yr)s?)$/i;
/**
 * A path, not two words with a slash between them ("light/dark", "copy/paste"): two slashes or
 * more, a slash at an end, or a segment with a dot, underscore, dash or digit. "src/checkout"
 * alone passes as prose: lenient on purpose, so this undercounts.
 */
const isPath = (p: string) => !PROSE_SLASH.test(p) && /[a-z]/.test(p) && ((p.match(/\//g) ?? []).length >= 2 || /^\.{0,2}\/|\/$/.test(p) || p.split('/').some((seg) => /[._\d-]/.test(seg)));
/** camelCase starts lowercase with at least two letters (useEffect, minimapEnabled), so iPhone and eBay are not code. */
const CAMEL = /(?<![\w-])[a-z]{2,}[A-Z][a-z0-9]+[A-Za-z0-9]*\b/g;
const SNAKE = /(?<![\w-])[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g;
/** A function call: a name right before parentheses, generate() or fix(editor). "user(s)" is prose. */
const CALL = /(?<![\w-])[A-Za-z_][\w.]*\((?!s\))[^()\s]{0,30}\)/g;
const BACKTICKS = /`[^`\n]+`/g;
/** #123, or a ticket key such as ABC-123 (the same shape the writer strips). */
const REF = /(?<![\w&])#\d+\b|\b[A-Z][A-Z0-9]+-\d+\b/g;

/**
 * The code terms in one line of slide text, each once. Each kind is taken out of the text once
 * found, so parseTicket() is one term, not also parseTicket, and a path is not also a file name.
 */
export function codeTerms(text: string): string[] {
  let rest = text.replace(/https?:\/\/\S+/g, ' ');
  const found: string[] = [];
  const take = (re: RegExp, keep: (m: string) => boolean = () => true) => {
    for (const m of rest.match(re) ?? []) if (keep(m)) found.push(m);
    rest = rest.replace(re, (m) => (keep(m) ? ' ' : m));
  };
  take(BACKTICKS);
  take(CALL);
  take(PATH, isPath);
  take(FILE);
  take(CAMEL);
  take(SNAKE);
  return [...new Set(found)];
}

/** Ticket and pull request numbers in one line of slide text. */
export function refsIn(text: string): string[] {
  return [...new Set(text.match(REF) ?? [])];
}

/** The lines with more words than POINT_WORDS_MAX: the same limit as the points of slideFit, for lines read off a rendered slide. */
export function linesOver(lines: string[]): string[] {
  return lines.filter((l) => words(l) > POINT_WORDS_MAX);
}

/** The fit of a review's front slides: the headline, the theme titles and the points. */
export function slideFit(review: Review): SlideFit {
  const points = review.themes.flatMap((t) => t.points.map(pointText));
  const titles = review.themes.map((t) => t.title).filter(Boolean);
  const front = [review.headline ?? '', ...titles, ...points].filter(Boolean);
  return {
    points: points.length,
    wordsPerPoint: points.length ? Math.round((points.reduce((n, p) => n + words(p), 0) / points.length) * 10) / 10 : 0,
    pointsOver: points.filter((p) => words(p) > POINT_WORDS_MAX),
    titlesOver: [...titles.filter((t) => words(t) > TITLE_WORDS_MAX), ...(review.headline && words(review.headline) > EFFECT_WORDS_MAX ? [review.headline] : [])],
    codeTerms: [...new Set(front.flatMap(codeTerms))],
    refs: [...new Set(front.flatMap(refsIn))],
  };
}

/** One row of the fit table. */
export function fitRow(name: string, way: string, fit: SlideFit | null): string {
  if (!fit) return `|${name ? ` ${name} ` : ' '}| ${way} | failed | | | | |`;
  return `|${name ? ` ${name} ` : ' '}| ${way} | ${fit.wordsPerPoint} | ${fit.pointsOver.length}/${fit.points} | ${fit.titlesOver.length} | ${fit.codeTerms.length} | ${fit.refs.length} |`;
}

export const FIT_HEADER = [
  `| Case | Way | Words/point | Points over ${POINT_WORDS_MAX} words | Titles over the limit | Code terms | Ticket/PR numbers |`,
  '|---|---|---|---|---|---|---|',
];

/** What a fit row counted, listed so a reader can judge it: the long points, titles, code terms and numbers. */
export function fitNotes(way: string, fit: SlideFit | null): string[] {
  if (!fit) return [];
  return [
    ...fit.pointsOver.map((p) => `- ${way}, over ${POINT_WORDS_MAX} words: "${p}"`),
    ...fit.titlesOver.map((t) => `- ${way}, title over the limit: "${t}"`),
    ...(fit.codeTerms.length ? [`- ${way}, code terms: ${fit.codeTerms.map((t) => `\`${t.replace(/`/g, '')}\``).join(', ')}`] : []),
    ...(fit.refs.length ? [`- ${way}, ticket/PR numbers: ${fit.refs.join(', ')}`] : []),
  ];
}

/** The "Fits on a slide" table: measured the same way on every way's front slides, never scored. */
export function fitTable(rows: Comparison[]): string {
  const lines = [
    '## Fits on a slide',
    '',
    'Measured on the front slides (the headline, the theme titles and the points) of every way the same way. Not part of the score: sprint-review keeps to its word limits and strips ticket numbers in code, so it is low on most of these by construction.',
    '',
    ...FIT_HEADER,
    ...rows.flatMap((r) => [fitRow(r.pipeline.case, 'sprint-review', r.pipeline.error ? null : r.pipeline.fit), fitRow('', r.baseline.way, r.baseline.review ? r.baseline.score.fit : null), ...(r.pasted ? [fitRow('', r.pasted.way, r.pasted.review ? r.pasted.score.fit : null)] : [])]),
    '',
  ];
  for (const r of rows) {
    const notes = [...fitNotes('sprint-review', r.pipeline.error ? null : r.pipeline.fit), ...fitNotes(r.baseline.way, r.baseline.review ? r.baseline.score.fit : null), ...(r.pasted ? fitNotes(r.pasted.way, r.pasted.review ? r.pasted.score.fit : null) : [])];
    if (notes.length) lines.push(`### ${r.pipeline.case}: what does not fit`, '', ...notes, '');
  }
  return lines.join('\n').trimEnd();
}

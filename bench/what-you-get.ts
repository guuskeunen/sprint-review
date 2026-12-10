/**
 * What each way delivers besides the words, measured on every run rather than assumed: points
 * tied to a commit, pictures that fit, before and after slides, the brand, the files, and the
 * steps a person takes. Reported in its own table under the scores and never added to them.
 */
import { clean } from '../src/ai/writer.ts';
import type { Written } from '../src/review/output.ts';
import { pointText, type Review } from '../src/types.ts';
import { covers, type BenchCase, type Comparison, type DirectWay } from './bench.ts';

/** One answer of the model during a run: which tool it filled in, and with what. */
export interface Recorded {
  tool: string;
  input: Record<string, unknown> | null;
}

/** What a chat can't give at all: said as such, rather than scored as 0. */
export const NOT_AVAILABLE = 'not available';

export interface WhatYouGet {
  way: 'sprint-review' | DirectWay;
  /** Points on the theme slides that cite a commit of the sprint. */
  traced: { tied: number; points: number };
  /** Themes with a picture, and how many of those pictures fit the theme; null when the case has no screenshots. */
  pictures: { fit: number; shown: number; wrong: string[] } | null | typeof NOT_AVAILABLE;
  /** The screens that changed visibly that got a before and after slide; null when the case has no screenshots. */
  beforeAfter: { found: string[]; expected: string[] } | null | typeof NOT_AVAILABLE;
  /** The parts of the case's brand (color, logo, fonts) the deck uses; null when the case sets none. */
  brand: { applied: string[]; missing: string[] } | null | typeof NOT_AVAILABLE;
  formats: string[];
  /** The steps a person takes to get from the sprint to slides they can show. */
  steps: { count: number; list: string[] };
}

/** The writer's answer, the run's files and the sprint's commits: what sprint-review's column is measured on. */
export interface PipelineRun {
  html: string;
  files: Written;
  recorded: Recorded[];
  hashes: string[];
  replace: Record<string, string>;
}

const objects = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
const cites = (hash: unknown, hashes: string[]) => typeof hash === 'string' && /^[0-9a-f]{7,40}$/i.test(hash.trim()) && hashes.some((h) => h.startsWith(hash.trim().toLowerCase()));

/** Whether a line's own text holds a hash of a sprint commit: how a line counts as tied when nothing cites. */
export const holdsHash = (text: string, hashes: string[]) => (text.match(/\b[0-9a-f]{7,40}\b/gi) ?? []).some((h) => cites(h, hashes));

/**
 * The commits the writer named per line, by the line as the checks cleaned it: the headline, the
 * theme points, also shipped and under the hood of every answer the writer gave.
 */
function citations(recorded: Recorded[], replace: Record<string, string>): Map<string, unknown[]> {
  const cited = new Map<string, unknown[]>();
  for (const answer of recorded.filter((r) => r.tool === 'presentation')) {
    const input = answer.input ?? {};
    const headline = input.headline && typeof input.headline === 'object' ? [input.headline as Record<string, unknown>] : [];
    for (const p of [...headline, ...objects(input.themes).flatMap((t) => objects(t.points)), ...objects(input.also_shipped), ...objects(input.under_the_hood)]) {
      // The limit is the field's own; a line that passed it is cleaned the same with any larger limit.
      const text = clean(p.text, 1000, replace);
      if (text) cited.set(text, [...(cited.get(text) ?? []), ...(Array.isArray(p.commits) ? p.commits : [])]);
    }
  }
  return cited;
}

/** Whether each line was tied to a sprint commit by the writer: found back in its answer, or in the line the second reader's rewrite replaced. */
function tiedBy(review: Review, recorded: Recorded[], hashes: string[], replace: Record<string, string>): (line: string) => boolean {
  const cited = citations(recorded, replace);
  // A rewrite after the second reader is logged as "original → rewritten".
  const before = new Map(review.checks.filter((k) => k.kind === 'corrected' && k.text.includes(' → ')).map((k) => [k.text.split(' → ')[1]!, k.text.split(' → ')[0]!]));
  return (line) => (cited.get(line) ?? cited.get(before.get(line) ?? '') ?? []).some((h) => cites(h, hashes));
}

/**
 * The theme points of the deck that the writer tied to a commit of the sprint: each point is
 * found back in the writer's answer (as the checks cleaned it, or before the rewrite that changed
 * it) and counts when one of the commits it named is in the sprint.
 */
export function tracedPoints(review: Review, recorded: Recorded[], hashes: string[], replace: Record<string, string> = {}): { tied: number; points: number } {
  const tied = tiedBy(review, recorded, hashes, replace);
  const points = review.themes.flatMap((t) => t.points.map(pointText));
  return { tied: points.filter(tied).length, points: points.length };
}

/** The same for every text line of the deck: the headline, the theme points, also shipped and under the hood. */
export function verifiedLines(review: Review, recorded: Recorded[], hashes: string[], replace: Record<string, string> = {}): { tied: number; lines: number } {
  const tied = tiedBy(review, recorded, hashes, replace);
  const lines = [review.headline ?? '', ...review.themes.flatMap((t) => t.points.map(pointText)), ...(review.alsoShipped ?? []), ...review.underTheHood.map((h) => h.text)].filter(Boolean);
  return { tied: lines.filter(tied).length, lines: lines.length };
}

/** The files and parts a sprint-review run delivers: what its output folder holds. */
export function pipelineFormats(review: Review, files: Written): string[] {
  const notes = !!review.summaryNotes || review.themes.some((t) => t.notes);
  return ['deck.html', ...(files.pptx ? ['deck.pptx'] : []), ...(notes ? ['speaker notes'] : []), ...(files.markdown ? ['review.md'] : []), 'checks.md'];
}

/** What sprint-review delivered on this run. */
export function pipelineGot(c: BenchCase, review: Review, run: PipelineRun): WhatYouGet {
  const hasScreens = !!c.config.screenshots;
  const pictured = review.themes.filter((t) => t.screen && t.screenKey);
  const wrong = pictured
    .filter((t) => !c.expect.themes.some((e) => covers([t.title, t.effect ?? '', ...t.points.map(pointText)].join('\n'), e) && e.screens?.includes(t.screenKey!)))
    .map((t) => `${t.title}: ${t.screenKey}`);
  const expected = c.expect.beforeAfter ?? [];
  return {
    way: 'sprint-review',
    traced: tracedPoints(review, run.recorded, run.hashes, run.replace),
    pictures: hasScreens ? { fit: pictured.length - wrong.length, shown: pictured.length, wrong } : null,
    beforeAfter: hasScreens ? { found: expected.filter((n) => review.screens.some((s) => s.name === n || s.name.startsWith(`${n} (`))), expected } : null,
    brand: brandIn(c, run.html),
    formats: pipelineFormats(review, run.files),
    steps: { count: 1, list: ['run sprint-review (0 when it runs on a schedule)'] },
  };
}

/** The parts of the case's brand the rendered deck uses: its color as the accent, its logo, its fonts. */
function brandIn(c: BenchCase, html: string): WhatYouGet['brand'] {
  const brand = (c.config.brand ?? {}) as { color?: string; logo?: string; fonts?: { heading?: string; body?: string } };
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts: [string, boolean][] = [
    ...(brand.color ? [['color', html.toLowerCase().includes(`--accent: ${brand.color.toLowerCase()}`)] as [string, boolean]] : []),
    ...(brand.logo ? [['logo', /<img class="brand-logo/.test(html)] as [string, boolean]] : []),
    ...(brand.fonts?.heading ? [['heading font', new RegExp(`--font-heading: "${escape(brand.fonts.heading)}"`).test(html)] as [string, boolean]] : []),
    ...(brand.fonts?.body ? [['body font', new RegExp(`--font-body: "${escape(brand.fonts.body)}"`).test(html)] as [string, boolean]] : []),
  ];
  if (!parts.length) return null;
  return { applied: parts.filter(([, ok]) => ok).map(([p]) => p), missing: parts.filter(([, ok]) => !ok).map(([p]) => p) };
}

/**
 * What a chat answer delivers. A chat doesn't cite: a point counts only when its text holds a
 * commit hash of the sprint. Pictures, before and after slides and the brand are not available
 * from a chat answer. The steps are an estimate of what a person does by hand.
 */
export function directGot(c: BenchCase, review: Review, hashes: string[], way: DirectWay): WhatYouGet {
  const points = review.themes.flatMap((t) => t.points.map(pointText));
  const tied = points.filter((p) => holdsHash(p, hashes)).length;
  const steps = directSteps(c, way);
  return {
    way,
    traced: { tied, points: points.length },
    pictures: NOT_AVAILABLE,
    beforeAfter: NOT_AVAILABLE,
    brand: NOT_AVAILABLE,
    formats: ['text'],
    steps: { count: steps.length, list: steps },
  };
}

/** The steps by hand, an estimate: what a person does to get from the sprint to slides. */
export function directSteps(c: BenchCase, way: DirectWay): string[] {
  return [
    'collect the git log of the sprint',
    ...(way === 'asked directly + PRs pasted' ? ['collect the pull request descriptions'] : []),
    'paste it into a chat',
    'write the request',
    'copy the answer into slides',
    ...(c.config.screenshots ? ['find and add the screenshots'] : []),
    'format the slides in the brand',
  ];
}

const cell = (got: WhatYouGet | null, part: (g: WhatYouGet) => string) => (got ? part(got) : 'failed');

/** One row of the table. */
function row(name: string, got: WhatYouGet | null, way: string): string {
  const pictures = (g: WhatYouGet) => (g.pictures === null ? 'no screenshots in the case' : g.pictures === NOT_AVAILABLE ? NOT_AVAILABLE : `${g.pictures.fit}/${g.pictures.shown}`);
  const beforeAfter = (g: WhatYouGet) => (g.beforeAfter === null ? 'no screenshots in the case' : g.beforeAfter === NOT_AVAILABLE ? NOT_AVAILABLE : `${g.beforeAfter.found.length}/${g.beforeAfter.expected.length}`);
  const brand = (g: WhatYouGet) => (g.brand === null ? 'none set' : g.brand === NOT_AVAILABLE ? NOT_AVAILABLE : `${g.brand.applied.length}/${g.brand.applied.length + g.brand.missing.length}`);
  const steps = (g: WhatYouGet) => (g.way === 'sprint-review' ? '1 (0 when scheduled)' : `${g.steps.count} (estimate)`);
  return `|${name ? ` ${name} ` : ' '}| ${way} | ${cell(got, (g) => `${g.traced.tied}/${g.traced.points}`)} | ${cell(got, pictures)} | ${cell(got, beforeAfter)} | ${cell(got, brand)} | ${cell(got, (g) => g.formats.join(', '))} | ${cell(got, steps)} |`;
}

/** The "What you get" table, per case and way, with what went wrong below it. */
export function whatYouGetTable(rows: Comparison[]): string {
  const lines = [
    '## What you get',
    '',
    'Measured on this run, apart from the human steps of asking directly, which are an estimate. Not part of the score.',
    '',
    '| Case | Way | Points tied to a commit | Theme pictures that fit | Before/after slides | Brand applied | Formats | Human steps |',
    '|---|---|---|---|---|---|---|---|',
    ...rows.flatMap((r) => [row(r.pipeline.case, r.got, 'sprint-review'), row('', r.baseline.got, r.baseline.way), ...(r.pasted ? [row('', r.pasted.got, r.pasted.way)] : [])]),
    '',
  ];
  for (const r of rows) {
    const g = r.got;
    const pictures = g?.pictures && g.pictures !== NOT_AVAILABLE ? g.pictures : null;
    const beforeAfter = g?.beforeAfter && g.beforeAfter !== NOT_AVAILABLE ? g.beforeAfter : null;
    const brand = g?.brand && g.brand !== NOT_AVAILABLE ? g.brand : null;
    const notes = [
      ...(pictures?.wrong ?? []).map((w) => `- A picture that doesn't fit its theme: ${w}`),
      ...(beforeAfter?.expected ?? []).filter((n) => !beforeAfter!.found.includes(n)).map((n) => `- No before and after slide: ${n}`),
      ...(brand?.missing ?? []).map((m) => `- Brand not applied: ${m}`),
    ];
    if (notes.length) lines.push(`### ${r.pipeline.case}: what sprint-review missed`, '', ...notes, '');
  }
  lines.push(
    'Points tied to a commit: sprint-review points name their commits, checked against the writer\'s answer on this run; a chat answer doesn\'t cite, so a point counts only when its text holds a commit hash. Pictures and the brand are read from the rendered deck. Human steps for asking directly: collect the log (and the pull requests when pasted), paste, write the request, copy the answer into slides, add the screenshots when the case has them, format the slides.',
  );
  return lines.join('\n');
}

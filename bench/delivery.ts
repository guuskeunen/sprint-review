/**
 * The delivery score of the whole job: what each way's deck delivers, measured in code on the
 * rendered deck, never by a model. Reported in its own table next to the judge's verdict and never
 * folded into it. Each measure says how it is computed (deliveryNotes, and docs/benchmark.md).
 */
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { inventedClaims } from './claims.ts';
import { linesOver, refsIn } from './slide-fit.ts';
import { holdsHash, NOT_AVAILABLE } from './what-you-get.ts';
import type { CapturedDeck, SlideLine } from './whole-job-capture.ts';
import { POINT_WORDS_MAX } from '../src/ai/writer.ts';

/** Said when a run's folder holds no record of a measure, rather than scored as 0. */
export const NOT_SAVED = 'not saved';

// ---------------------------------------------------------------- Screenshots, by similarity

/** One screenshot file of the case: a screen as it was before the sprint or at its end. */
export interface ScreenFile {
  /** `<key>@before` or `<key>@after`. */
  id: string;
  /** The file's key: `customer-page-desktop`. */
  key: string;
  name: string;
  version: 'before' | 'after';
  /** A commit of the sprint changed this screen. */
  changed: boolean;
  png: Buffer;
}

/** The side of the greyscale square a picture is compared at. */
export const PRINT_SIDE = 16;
/** Two pictures are the same screen when their 16 x 16 greyscale prints correlate at least this much. */
export const SAME_SCREEN = 0.92;
/** The width a screenshot is searched at for a close-up cut out of it. */
const SEARCH_WIDTH = 96;

interface Print {
  id: string;
  sha: string;
  w: number;
  h: number;
  print: [number[], number[]];
  /** The screenshot in greyscale at SEARCH_WIDTH wide, for the close-up search. */
  coarse: { data: Buffer; w: number; h: number };
}

/** Grey levels a part must spread over to be compared: less is an empty area. */
const MIN_SPREAD = 4;

/** The standard deviation of grey values. */
function spread(values: ArrayLike<number>): number {
  const n = values.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i]!;
  mean /= n;
  let sd = 0;
  for (let i = 0; i < n; i++) sd += (values[i]! - mean) ** 2;
  return Math.sqrt(sd / n);
}

const sha = (b: Buffer) => createHash('sha1').update(b).digest('hex');

/** Each value minus the mean, over the spread: a print that ignores brightness and contrast. */
function normalized(values: ArrayLike<number>): number[] {
  let mean = 0;
  for (let i = 0; i < values.length; i++) mean += values[i]!;
  mean /= values.length || 1;
  const sd = spread(values) || 1;
  return Array.from(values, (v) => (v - mean) / sd);
}

/** The correlation of two normalized prints of the same length: 1 is the same picture. */
const correlation = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0) / a.length;

const grey = (png: Buffer) => sharp(png).flatten({ background: '#ffffff' }).greyscale();

const square = async (png: Buffer) => normalized(await grey(png).resize(PRINT_SIDE, PRINT_SIDE, { fit: 'fill', kernel: 'cubic' }).raw().toBuffer());

/**
 * The prints of a picture: of the whole picture, and of it with its plain margin trimmed (a
 * screenshot shown without its empty edges is the same screen). Two pictures are compared whole
 * with whole and trimmed with trimmed, and the better of the two counts.
 */
async function printOf(png: Buffer): Promise<[number[], number[]]> {
  let trimmed = png;
  try {
    trimmed = await sharp(png).trim({ threshold: 12 }).png().toBuffer();
  } catch {
    // A picture of one color has nothing to trim.
  }
  return [await square(png), await square(trimmed)];
}

const likeness = (a: [number[], number[]], b: [number[], number[]]) => Math.max(correlation(a[0], b[0]), correlation(a[1], b[1]));

/** The prints of the case's screenshot files, made once per case. */
export async function printScreens(screens: ScreenFile[]): Promise<Print[]> {
  return Promise.all(
    screens.map(async (s) => {
      const meta = await sharp(s.png).metadata();
      const w = meta.width ?? 1;
      const h = meta.height ?? 1;
      const ch = Math.max(1, Math.round((h * SEARCH_WIDTH) / w));
      return { id: s.id, sha: sha(s.png), w, h, print: await printOf(s.png), coarse: { data: await grey(s.png).resize(SEARCH_WIDTH, ch, { fit: 'fill' }).blur(1).raw().toBuffer(), w: SEARCH_WIDTH, h: ch } };
    }),
  );
}

/** The bytes of a raster data URI; null for a URL or an SVG. */
export function bytesOf(src: string): Buffer | null {
  const m = /^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/i.exec(src.trim());
  return m ? Buffer.from(m[2]!, 'base64') : null;
}

/**
 * Which screenshot file a picture shown on a slide is: the same bytes; else the screenshot whose
 * 16 x 16 greyscale print correlates best, at least SAME_SCREEN; else, for a close-up cut out of a
 * screenshot at its own scale (what sprint-review's close-ups are), the screenshot that holds a
 * window that correlates at least SAME_SCREEN, searched at 96 px wide. null when none is.
 */
export async function matchScreen(png: Buffer, prints: Print[]): Promise<string | null> {
  const digest = sha(png);
  const same = prints.find((p) => p.sha === digest);
  if (same) return same.id;
  let print: [number[], number[]];
  let meta: { width?: number; height?: number };
  try {
    [print, meta] = await Promise.all([printOf(png), sharp(png).metadata()]);
  } catch {
    return null;
  }
  let best: { id: string; r: number } | null = null;
  for (const p of prints) {
    const r = likeness(print, p.print);
    if (r >= SAME_SCREEN && (!best || r > best.r)) best = { id: p.id, r };
  }
  if (best) return best.id;
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  for (const p of prints) {
    if (!w || !h || w > p.w + 1 || h > p.h + 1) continue;
    const cw = Math.round((w * p.coarse.w) / p.w);
    const ch = Math.round((h * p.coarse.h) / p.h);
    if (cw < 6 || ch < 6 || (cw >= p.coarse.w && ch >= p.coarse.h)) continue;
    const raw = await grey(png).resize(cw, ch, { fit: 'fill' }).blur(1).raw().toBuffer();
    // A part with nothing on it (one color) can't be told from any other empty part.
    if (spread(raw) < MIN_SPREAD) continue;
    const crop = normalized(raw);
    for (let y = 0; y + ch <= p.coarse.h; y++) {
      for (let x = 0; x + cw <= p.coarse.w; x++) {
        const window: number[] = [];
        for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) window.push(p.coarse.data[(y + j) * p.coarse.w + x + i]!);
        if (spread(window) < MIN_SPREAD) continue;
        const r = correlation(crop, normalized(window));
        if (r >= SAME_SCREEN && (!best || r > best.r)) best = { id: p.id, r };
      }
    }
  }
  return best?.id ?? null;
}

// ---------------------------------------------------------------- What is kept of a captured deck

/** A slide as the delivery score keeps it: the capture's measures, its text and which screenshot each picture is. */
export interface SlideRecord {
  overflow: boolean;
  smallText: boolean;
  images: string[];
  brand: boolean | null;
  logo: boolean | null;
  lines: SlideLine[];
  /** Per entry of `images`: the id of the screenshot file it is, or null. */
  screens: (string | null)[];
}

export interface DeckRecord {
  rule: CapturedDeck['rule'];
  selector: string | null;
  total: number;
  unreached: number;
  slides: SlideRecord[];
}

/** A captured deck without its pictures, each shown picture matched against the case's screenshots: what manifest.json keeps. */
export async function recordOf(deck: CapturedDeck, screens: ScreenFile[]): Promise<DeckRecord> {
  const prints = screens.length ? await printScreens(screens) : [];
  const known = new Map<string, string | null>();
  const slides: SlideRecord[] = [];
  for (const s of deck.slides) {
    const matched: (string | null)[] = [];
    for (const [i, key] of s.images.entries()) {
      if (!known.has(key)) {
        const bytes = prints.length ? bytesOf(s.pictures[i] ?? '') : null;
        known.set(key, bytes ? await matchScreen(bytes, prints) : null);
      }
      matched.push(known.get(key)!);
    }
    slides.push({ overflow: s.overflow, smallText: s.smallText, images: s.images, brand: s.brand, logo: s.logo, lines: s.lines, screens: matched });
  }
  return { rule: deck.rule, selector: deck.selector, total: deck.total, unreached: deck.unreached, slides };
}

// ---------------------------------------------------------------- The measures

/** What the case gives to measure against. */
export interface DeliveryCase {
  hashes: string[];
  /** Every text the sprint came with: commit messages, pull requests, issues; where a number may come from. */
  sources: string[];
  /** The case's screenshot files, without their pictures; empty when it has none. */
  screens: Omit<ScreenFile, 'png'>[];
  /** The screen keys (without the device) that changed visibly and should get a before and after pair. */
  pairs: string[];
  brand: { color: string | null; logo: boolean; heading: string | null; body: string | null } | null;
}

/** sprint-review against the run's own record, by hand against the deck's text only. */
export interface WayInput {
  pipeline: boolean;
  deck: DeckRecord | null;
  /** sprint-review: the deck's lines the writer tied to a sprint commit; null when the folder kept no record. Ignored by hand. */
  verified?: { tied: number; lines: number } | null;
  /** The titles of each run, when the way ran more than once (--repeat), and their verified share. */
  repeats?: { titles: string[]; verified: number | null }[];
  effort: { steps: string; seconds: number; usd: number | null } | null;
  formats: string[] | null;
}

export interface Reproducible {
  /** Jaccard overlap of the normalized titles of the first run and each other run, the mean. */
  titles: number;
  counts: number[];
  /** The verified share of each run, in percent; null by hand (a chat deck doesn't cite). */
  verified: (number | null)[];
}

export interface Delivery {
  verified: { tied: number; lines: number } | typeof NOT_SAVED;
  /** null when the case has no screenshots. */
  screenshots: {
    real: number;
    shown: number;
    pairs: { found: string[]; expected: string[] } | typeof NOT_AVAILABLE;
    covered: { shown: string[]; changed: string[] };
  } | null;
  /** null when the case sets no brand; a part the case doesn't set is null. */
  brand: { color: boolean | null; logo: boolean | null; heading: { on: number; of: number } | null; body: { on: number; of: number } | null } | null;
  readable: { slides: number; overflowing: number; smallText: number; points: number; over: string[] };
  safe: { invented: string[]; refs: string[] };
  reproducible: Reproducible | null;
  effort: WayInput['effort'];
  formats: string[] | null;
}

/** A line of body text, the kind a point is: not a heading, three words or more (a label, a date or a page number is not a point). */
const isPoint = (l: SlideLine) => !l.heading && l.text.split(/\s+/).filter(Boolean).length >= 3;

/** All lines of a deck's slides, in order. */
const linesOf = (deck: DeckRecord) => deck.slides.flatMap((s) => s.lines);

/** The title of each slide: its first heading line. */
export function slideTitles(deck: DeckRecord): string[] {
  return deck.slides.flatMap((s) => s.lines.find((l) => l.heading)?.text ?? []);
}

export const normalizedTitle = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The overlap of two lists of titles, normalized: shared over all, 1 when both are empty. */
export function jaccard(a: string[], b: string[]): number {
  const x = new Set(a.map(normalizedTitle).filter(Boolean));
  const y = new Set(b.map(normalizedTitle).filter(Boolean));
  const union = new Set([...x, ...y]).size;
  return union ? [...x].filter((t) => y.has(t)).length / union : 1;
}

/** The reproducibility of several runs: the first run against each other. */
export function reproducibleOf(runs: { titles: string[]; verified: number | null }[]): Reproducible | null {
  if (runs.length < 2) return null;
  const others = runs.slice(1);
  return { titles: Math.round((others.reduce((n, r) => n + jaccard(runs[0]!.titles, r.titles), 0) / others.length) * 100) / 100, counts: runs.map((r) => r.titles.length), verified: runs.map((r) => r.verified) };
}

const sameFont = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const baseKey = (key: string) => key.replace(/-(desktop|phone)$/, '');

/** The delivery score of one way on one case, from the deck's record and the case. */
export function deliveryOf(c: DeliveryCase, w: WayInput): Delivery | null {
  const deck = w.deck;
  if (!deck) return null;
  const lines = linesOf(deck);
  const points = lines.filter(isPoint);
  const chatVerified = { tied: points.filter((l) => holdsHash(l.text, c.hashes)).length, lines: points.length };
  const shown = [...new Map(deck.slides.flatMap((s) => s.images.map((k, i) => [k, s.screens[i] ?? null] as const))).values()];
  const byId = new Map(c.screens.map((s) => [s.id, s]));
  const keysShown = new Set(shown.flatMap((id) => (id ? [byId.get(id)?.key ?? ''] : [])));
  const pairFound = (key: string) =>
    deck.slides.some((s) => {
      const on = s.screens.flatMap((id) => (id ? [byId.get(id)!] : [])).filter((f) => baseKey(f.key) === key);
      return on.some((f) => f.version === 'before') && on.some((f) => f.version === 'after');
    });
  const changed = [...new Set(c.screens.filter((s) => s.changed).map((s) => s.key))];
  const headings = lines.filter((l) => l.heading);
  const body = lines.filter((l) => !l.heading);
  const runs = w.repeats ?? [];
  return {
    verified: w.pipeline ? (w.verified ?? NOT_SAVED) : chatVerified,
    screenshots: c.screens.length
      ? {
          real: shown.filter(Boolean).length,
          shown: shown.length,
          // By hand the person attaches the after pictures only: no pair can be made.
          pairs: w.pipeline ? { found: c.pairs.filter(pairFound), expected: c.pairs } : NOT_AVAILABLE,
          covered: { shown: changed.filter((k) => keysShown.has(k)), changed },
        }
      : null,
    brand: c.brand
      ? {
          color: c.brand.color ? deck.slides.some((s) => s.brand) : null,
          logo: c.brand.logo ? deck.slides.some((s) => s.logo) : null,
          heading: c.brand.heading ? { on: headings.filter((l) => sameFont(l.font, c.brand!.heading!)).length, of: headings.length } : null,
          body: c.brand.body ? { on: body.filter((l) => sameFont(l.font, c.brand!.body!)).length, of: body.length } : null,
        }
      : null,
    readable: { slides: deck.slides.length, overflowing: deck.slides.filter((s) => s.overflow).length, smallText: deck.slides.filter((s) => s.smallText).length, points: points.length, over: linesOver(points.map((l) => l.text)) },
    safe: { invented: [...new Set(lines.flatMap((l) => inventedClaims(l.text, c.sources)))], refs: [...new Set(lines.flatMap((l) => refsIn(l.text)))] },
    reproducible: reproducibleOf(runs),
    effort: w.effort,
    formats: w.formats,
  };
}

// ---------------------------------------------------------------- The table

const pct = (n: number, of: number) => (of ? ` (${Math.round((n / of) * 100)}%)` : '');
const frac = (n: number, of: number) => `${n}/${of}${pct(n, of)}`;
const yes = (b: boolean | null, none: string) => (b === null ? none : b ? 'yes' : 'no');

type Row = [label: string, cell: (d: Delivery) => string];

const ROWS: Row[] = [
  ['Verified lines', (d) => (d.verified === NOT_SAVED ? NOT_SAVED : frac(d.verified.tied, d.verified.lines))],
  ['Real screenshots (of shown)', (d) => (d.screenshots ? `${d.screenshots.real}/${d.screenshots.shown}` : 'no screenshots in the case')],
  ['Before/after pairs', (d) => (!d.screenshots ? 'no screenshots in the case' : d.screenshots.pairs === NOT_AVAILABLE ? NOT_AVAILABLE : `${d.screenshots.pairs.found.length}/${d.screenshots.pairs.expected.length}`)],
  ['Changed screens shown', (d) => (d.screenshots ? frac(d.screenshots.covered.shown.length, d.screenshots.covered.changed.length) : 'no screenshots in the case')],
  ['Brand color used', (d) => (d.brand ? yes(d.brand.color, 'not set') : 'none set')],
  ['Logo shown', (d) => (d.brand ? yes(d.brand.logo, 'not set') : 'none set')],
  ['Heading font', (d) => (!d.brand ? 'none set' : !d.brand.heading ? 'not set' : `${d.brand.heading.on}/${d.brand.heading.of} headings`)],
  ['Body font', (d) => (!d.brand ? 'none set' : !d.brand.body ? 'not set' : `${d.brand.body.on}/${d.brand.body.of} lines`)],
  ['Overflowing slides', (d) => `${d.readable.overflowing} of ${d.readable.slides}`],
  ['Slides with small text', (d) => `${d.readable.smallText} of ${d.readable.slides}`],
  [`Points over ${POINT_WORDS_MAX} words`, (d) => `${d.readable.over.length}/${d.readable.points}`],
  ['Invented numbers', (d) => String(d.safe.invented.length)],
  ['Ticket/PR numbers', (d) => String(d.safe.refs.length)],
  ['Reproducible', (d) => (d.reproducible ? `titles ${d.reproducible.titles} (Jaccard), ${d.reproducible.counts.join(' vs ')} titles${d.reproducible.verified.some((v) => v !== null) ? `, verified ${d.reproducible.verified.map((v) => (v === null ? 'n/a' : `${v}%`)).join(' vs ')}` : ''}` : 'not measured (--repeat 2)')],
  ['Human steps', (d) => d.effort?.steps ?? NOT_SAVED],
  ['Machine time', (d) => (d.effort ? `${d.effort.seconds} s` : NOT_SAVED)],
  ['Model cost', (d) => (!d.effort ? NOT_SAVED : d.effort.usd === null ? 'unknown' : `$${d.effort.usd.toFixed(2)}`)],
  ['Formats', (d) => (d.formats ? d.formats.join(', ') : NOT_SAVED)],
];

/** The ways of a case and their score, as the report lists them. */
export interface DeliveryCaseRow {
  name: string;
  ways: { label: string; delivery: Delivery | null; error?: string }[];
}

/** The sum over cases of one way: each count added up, "not available" when no case had it. */
function summary(all: Delivery[]): Delivery | null {
  if (!all.length) return null;
  const sum = (xs: number[]) => xs.reduce((n, x) => n + x, 0);
  const verified = all.filter((d) => d.verified !== NOT_SAVED).map((d) => d.verified as { tied: number; lines: number });
  const shots = all.flatMap((d) => (d.screenshots ? [d.screenshots] : []));
  const pairs = shots.flatMap((s) => (s.pairs === NOT_AVAILABLE ? [] : [s.pairs]));
  const brands = all.flatMap((d) => (d.brand ? [d.brand] : []));
  const part = (k: 'heading' | 'body') => {
    const got = brands.flatMap((b) => (b[k] ? [b[k]!] : []));
    return got.length ? { on: sum(got.map((g) => g.on)), of: sum(got.map((g) => g.of)) } : null;
  };
  const flag = (k: 'color' | 'logo') => {
    const got = brands.map((b) => b[k]).filter((x): x is boolean => x !== null);
    return got.length ? got.every(Boolean) : null;
  };
  const repro = all.flatMap((d) => (d.reproducible ? [d.reproducible] : []));
  const efforts = all.flatMap((d) => (d.effort ? [d.effort] : []));
  return {
    verified: verified.length ? { tied: sum(verified.map((v) => v.tied)), lines: sum(verified.map((v) => v.lines)) } : NOT_SAVED,
    screenshots: shots.length
      ? {
          real: sum(shots.map((s) => s.real)),
          shown: sum(shots.map((s) => s.shown)),
          pairs: pairs.length ? { found: pairs.flatMap((p) => p.found), expected: pairs.flatMap((p) => p.expected) } : NOT_AVAILABLE,
          covered: { shown: shots.flatMap((s) => s.covered.shown), changed: shots.flatMap((s) => s.covered.changed) },
        }
      : null,
    brand: brands.length ? { color: flag('color'), logo: flag('logo'), heading: part('heading'), body: part('body') } : null,
    readable: { slides: sum(all.map((d) => d.readable.slides)), overflowing: sum(all.map((d) => d.readable.overflowing)), smallText: sum(all.map((d) => d.readable.smallText)), points: sum(all.map((d) => d.readable.points)), over: all.flatMap((d) => d.readable.over) },
    safe: { invented: all.flatMap((d) => d.safe.invented), refs: all.flatMap((d) => d.safe.refs) },
    reproducible: repro.length ? { titles: Math.round((sum(repro.map((r) => r.titles)) / repro.length) * 100) / 100, counts: [], verified: [] } : null,
    effort: efforts.length === all.length ? { steps: 'per case', seconds: Math.round(sum(efforts.map((e) => e.seconds)) * 10) / 10, usd: efforts.some((e) => e.usd === null) ? null : sum(efforts.map((e) => e.usd!)) } : null,
    formats: null,
  };
}

/** One table: a row per measure, a column per way. */
function table(ways: { label: string; delivery: Delivery | null; error?: string }[], rows: Row[] = ROWS): string[] {
  return [
    `| Measure | ${ways.map((w) => w.label).join(' | ')} |`,
    `|---|${ways.map(() => '---').join('|')}|`,
    ...rows.map(([label, cell]) => `| ${label} | ${ways.map((w) => (w.delivery ? cell(w.delivery) : w.error ? `failed: ${w.error}` : 'no deck')).join(' | ')} |`),
  ];
}

/** What the measures counted, listed so a reader can check them. */
function notes(c: DeliveryCaseRow): string[] {
  return c.ways.flatMap(({ label, delivery: d }) => {
    if (!d) return [];
    const shots = d.screenshots;
    return [
      ...(shots && shots.pairs !== NOT_AVAILABLE ? shots.pairs.expected.filter((k) => !(shots.pairs as { found: string[] }).found.includes(k)).map((k) => `- ${label}: no before and after pair of ${k}`) : []),
      ...(shots ? shots.covered.changed.filter((k) => !shots.covered.shown.includes(k)).map((k) => `- ${label}: changed screen not shown: ${k}`) : []),
      ...d.readable.over.map((p) => `- ${label}, over ${POINT_WORDS_MAX} words: "${p}"`),
      ...(d.safe.invented.length ? [`- ${label}, invented numbers: ${d.safe.invented.join(', ')}`] : []),
      ...(d.safe.refs.length ? [`- ${label}, ticket/PR numbers: ${d.safe.refs.join(', ')}`] : []),
    ];
  });
}

/** The delivery section of the whole job's report: a table per case, the sum over the cases, and how each measure is computed. */
export function deliverySection(cases: DeliveryCaseRow[]): string {
  const lines = ['## Delivery score', '', 'Measured in code on the rendered decks and the run\'s own record, no model. Not part of the verdict above, and never added to it.', ''];
  for (const c of cases) {
    lines.push(`### ${c.name}`, '', ...table(c.ways), '');
    const n = notes(c);
    if (n.length) lines.push(...n, '');
  }
  if (cases.length > 1) {
    const labels = cases[0]!.ways.map((w) => w.label);
    const sums = labels.map((label) => ({ label, delivery: summary(cases.flatMap((c) => c.ways.filter((w) => w.label === label && w.delivery).map((w) => w.delivery!))) }));
    lines.push(`### All ${cases.length} cases`, '', 'Counts added up over the cases; reproducible is the mean title overlap.', '', ...table(sums, ROWS.filter(([l]) => !['Human steps', 'Formats'].includes(l))), '');
  }
  lines.push(...DELIVERY_METHOD);
  return lines.join('\n');
}

/** How each measure is computed: the footnote under the tables (docs/benchmark.md says the same). */
export const DELIVERY_METHOD = [
  'How each measure is computed:',
  '',
  '- **Verified lines**: the deck\'s text lines (headline, theme points, also shipped, under the hood) tied to a sprint commit. sprint-review: each line is found back in its writer\'s answer on this run (or in the line the second reader\'s rewrite replaced) and counts when a commit it names is in the sprint. By hand: the body lines of the rendered slides (not headings, three words or more); a line counts only when its text holds a sprint commit hash, since a chat deck doesn\'t cite.',
  `- **Real screenshots**: the distinct pictures shown at screenshot size that are screenshot files of the case (before or after): the same bytes, or 16 x 16 greyscale prints, each normalized to its own brightness and contrast, that correlate at least ${SAME_SCREEN}; a picture cut out of a screenshot at its own scale (a close-up, or a screenshot with parts left out) is found by the same test on windows of the screenshot at 96 px wide, both slightly blurred; the prints are compared whole and with a plain margin trimmed, the better counting. **Before/after pairs**: screens that changed visibly with a before and an after picture on one slide (not available by hand: the person attaches the after pictures only). **Changed screens shown**: the sprint's changed screenshot files shown at all, either version.`,
  '- **Brand**: the brand color as the text, background, border, fill or stroke of a visible element on any slide; the logo as a visible image or background with exactly the logo\'s data URI; the fonts as the first family of the computed font-family of each heading line (h1 to h6) and each other line, against the case\'s fonts: declared, not checked that the font file loaded.',
  `- **Readable**: slides with text outside the window or the slide, slides with text under 24 px on a 1920 x 1080 screen (the capture's measures), and body lines of the rendered slides past ${POINT_WORDS_MAX} words (slide-fit's limit).`,
  '- **Safe**: numbers with a unit, a percentage, a multiplier or an amount on the slides that appear in no commit message, pull request or issue (bench/claims.ts), and ticket or pull request numbers (#123, ABC-123, slide-fit\'s pattern), both on the text read off the rendered slides.',
  '- **Reproducible** (with --repeat 2): each way run again on the same input. sprint-review: the Jaccard overlap of its normalized theme titles, their counts and the verified share of each run; by hand: the same overlap on the first heading of each slide taken.',
  '- **Effort**: human steps (an estimate, see the effort table), the way\'s machine time and model cost on this run. **Formats**: what the way hands over.',
];

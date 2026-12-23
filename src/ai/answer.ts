import { audienceGroups, DENSITY, type Config } from '../config.ts';
import { HOOD_KINDS, type AudienceGroup, type Check, type Commit, type HoodItem, type HoodKind, type WrittenReview, type WrittenTheme } from '../types.ts';
import { isIcon, VALUE_KEYS } from '../deck/icons.ts';
import { NOT_KEYS } from '../issues/issues.ts';
import { NO_SCREEN } from './prompt.ts';

/*
 * The writer's answer, with only what holds up: every point names a commit of the sprint, a
 * commit without product code carries no theme, every text fits a slide. Used by writer.ts.
 */

export const POINT_WORDS_MAX = 16;
/** A slide title: a theme's headline, the sprint headline, a before and after caption. */
export const EFFECT_WORDS_MAX = 16;
export const NOTES_WORDS_MAX = 70;
export const TITLE_WORDS_MAX = 4;
/** A line of also shipped: the prompt asks for ten words (ALSO_WORDS), the check allows a little more. */
export const ALSO_WORDS_MAX = 14;
/** A line for one group of the audience: the prompt asks for ten words (AUDIENCE_WORDS), the check allows a little more. */
export const AUDIENCE_WORDS_MAX = 14;
/** Lines per group of the audience. */
export const AUDIENCE_LINES = 3;
/** The lines under the hood: more are dropped, with a check. */
export const HOOD_POINTS = 5;
const QUESTIONS = 3;

/** The answer of the writer, with only what holds up. Exported for tests. */
export function parse(input: Record<string, unknown> | null, commits: Commit[], changedScreens: string[], availableScreens: string[], config: Config, roadmapItems = 0, requests = 0, milestones = 0): WrittenReview {
  const checks: Check[] = [];
  const moved: HoodItem[] = [];
  const replace = config.replace;
  const density = DENSITY[config.deck.density];
  const phoneLabel = (label: string) => /\((phone|telefoon|mobile)\)$/i.test(label);

  const themes: WrittenTheme[] = [];
  for (const t of list(input?.themes)) {
    if (themes.length === config.limits.themes) {
      checks.push({ kind: 'dropped', text: `Theme ${str(t.title) ?? ''}`.trim(), reason: `More than ${config.limits.themes} themes.` });
      continue;
    }
    const points: string[] = [];
    const named = new Set<string>();
    for (const v of list(t.points)) {
      const p = point(v, commits, checks, replace);
      if (!p || points.length === density.points) continue;
      if (p.product) {
        points.push(p.text);
        for (const c of p.hits) if (c.product) named.add(c.hash);
      }
      else {
        moved.push({ text: p.text, kind: 'maintenance' });
        checks.push({ kind: 'moved', text: p.text, reason: 'No change to the product itself: moved under the hood.' });
      }
    }
    const title = clean(t.title, TITLE_WORDS_MAX, replace);
    if (title === null || points.length === 0) {
      checks.push({ kind: 'dropped', text: `Theme ${str(t.title) ?? ''}`.trim(), reason: title === null ? 'Title too long.' : 'No points left.' });
      continue;
    }
    const screen = typeof t.screen === 'string' && t.screen !== NO_SCREEN && availableScreens.includes(t.screen) ? t.screen : null;
    const effect = optional(t.effect, EFFECT_WORDS_MAX, checks, replace);
    // "Onboarding & Scoring" is two themes on one slide: two messages, and neither gets its title.
    if (/\s(&|\+|and|en|und|et|y)\s|\//i.test(title)) checks.push({ kind: 'warning', text: title, reason: 'This theme name joins two topics. One topic per slide reads better: split it, or name what they share.' });
    // A semicolon joins two sentences: two messages under one title.
    if (effect && effect.includes(';')) checks.push({ kind: 'warning', text: effect, reason: 'This title says two things. One message per slide: keep the one that matters most, and move the other to a point.' });
    // The glance test: what the audience reads besides the title. Flagged, never cut or shrunk.
    const words = [title, ...points].join(' ').split(/\s+/).length;
    if (words > density.words) checks.push({ kind: 'warning', text: effect ?? title, reason: `${words} words on the slide besides the title; ${density.words} is what the audience reads at a glance. Shorten a point in the editor.` });
    themes.push({
      title,
      icon: isIcon(t.icon) ? t.icon : 'other',
      screen,
      device: screen !== null && phoneLabel(screen) ? 'phone' : 'desktop',
      value: typeof t.value === 'string' && (VALUE_KEYS as readonly string[]).includes(t.value) ? t.value : null,
      effect,
      points,
      notes: optional(t.notes, NOTES_WORDS_MAX, checks, replace),
      ...(milestones ? { milestone: milestoneOf(t.milestone, milestones, title, checks) } : {}),
      ...(named.size ? { commits: [...named] } : {}),
    });
  }

  const alsoShipped = alsoLines(input?.also_shipped, themes, commits, checks, config, moved);

  let headline: string | null = null;
  const h = item(input?.headline);
  if (h) {
    const p = point({ ...h, text: typeof h.text === 'string' ? h.text : '' }, commits, checks, replace, EFFECT_WORDS_MAX);
    if (p && !p.product) checks.push({ kind: 'dropped', text: p.text, reason: 'The headline is about no change to the product itself.' });
    else if (p) headline = p.text;
    // One outcome reads at a glance; a list of the themes repeats the slides that follow.
    if (headline && (headline.match(/[,;]/g) ?? []).length >= 2) checks.push({ kind: 'warning', text: headline, reason: 'The headline lists several things. One outcome reads better: say what the sprint as a whole changed for a user.' });
  }

  const hood: HoodItem[] = [];
  const add = (x: HoodItem) => {
    if (!hood.some((y) => y.text === x.text)) hood.push(x);
  };
  for (const v of list(input?.under_the_hood)) {
    const p = point(v, commits, checks, replace);
    if (p) add({ text: p.text, kind: hoodKind(v.kind) });
  }
  moved.forEach(add);
  for (const x of hood.slice(HOOD_POINTS)) checks.push({ kind: 'dropped', text: x.text, reason: `More than ${HOOD_POINTS} points under the hood.` });

  const questions: string[] = [];
  for (const v of Array.isArray(input?.questions) ? (input.questions as unknown[]) : []) {
    const q = optional(v, EFFECT_WORDS_MAX, checks, replace);
    if (q && questions.length < QUESTIONS) questions.push(q);
  }

  const screenCaptions: Record<string, string> = {};
  for (const v of list(input?.screen_changes)) {
    if (typeof v.screen !== 'string' || !changedScreens.includes(v.screen)) continue;
    const text = clean(v.text, EFFECT_WORDS_MAX, replace);
    if (text !== null && named(v.commits, commits).length) screenCaptions[v.screen] = text;
    else checks.push({ kind: 'dropped', text: `Before and after: ${v.screen}`, reason: 'No usable sentence about what changed.' });
  }

  // A roadmap line must point at a real item of the roadmap, once.
  const roadmap: { item: number; text: string }[] = [];
  for (const v of list(input?.roadmap)) {
    const item = typeof v.item === 'number' ? v.item : Number(v.item);
    const text = clean(v.text, EFFECT_WORDS_MAX, replace);
    if (Number.isInteger(item) && item >= 0 && item < roadmapItems && text && !roadmap.some((r) => r.item === item)) roadmap.push({ item, text });
    else checks.push({ kind: 'dropped', text: String(v.text ?? ''), reason: 'A roadmap line that points at no item of the roadmap.' });
  }

  // "You asked, we did" is a claim about the sprint: the request must exist and a product commit must back it.
  const answered: { item: number; text: string }[] = [];
  for (const v of list(input?.answered)) {
    const item = typeof v.item === 'number' ? v.item : Number(v.item);
    const p = point(v, commits, checks, replace, EFFECT_WORDS_MAX);
    if (!p) continue;
    if (!Number.isInteger(item) || item < 0 || item >= requests || answered.some((a) => a.item === item)) checks.push({ kind: 'dropped', text: p.text, reason: 'An answered request that is not in the feedback list.' });
    else if (!p.product) checks.push({ kind: 'dropped', text: p.text, reason: 'An answered request backed by no change to the product.' });
    else if (answered.length < 3) answered.push({ item, text: p.text });
  }

  return {
    answered,
    forAudience: audienceLines(input?.for_audience, commits, checks, config),
    roadmap,
    headline,
    summaryNotes: optional(input?.summary_notes, NOTES_WORDS_MAX, checks, replace),
    themes,
    underTheHood: hood.slice(0, HOOD_POINTS),
    alsoShipped,
    questions,
    screenCaptions,
    checks,
  };
}

/**
 * The lines of also shipped that hold up: each checked like a point (it fits, names a commit of
 * the sprint), a line about no product change moves under the hood, a line a theme already says
 * goes, and past limits.alsoShipped the rest is dropped. Every drop is logged.
 */
function alsoLines(value: unknown, themes: WrittenTheme[], commits: Commit[], checks: Check[], config: Config, moved: HoodItem[]): string[] {
  const said = new Set(themes.flatMap((t) => [t.title, t.effect ?? '', ...t.points].map((x) => x.toLowerCase())));
  const lines: string[] = [];
  for (const v of list(value)) {
    const p = point(v, commits, checks, config.replace, ALSO_WORDS_MAX);
    if (!p) continue;
    if (!p.product) {
      moved.push({ text: p.text, kind: 'maintenance' });
      checks.push({ kind: 'moved', text: p.text, reason: 'No change to the product itself: moved under the hood.' });
    } else if (said.has(p.text.toLowerCase()) || lines.includes(p.text)) checks.push({ kind: 'dropped', text: p.text, reason: 'Already on a slide.' });
    else if (lines.length >= config.limits.alsoShipped) checks.push({ kind: 'dropped', text: p.text, reason: `More than ${config.limits.alsoShipped} lines of also shipped (limits.alsoShipped).` });
    else lines.push(p.text);
  }
  return lines;
}

/**
 * What changes per group of the audience, checked like points: a group the audience names, once,
 * each line fits and names a product commit of the sprint, at most AUDIENCE_LINES lines a group.
 * A group with no line left is dropped. Every drop is logged.
 */
function audienceLines(value: unknown, commits: Commit[], checks: Check[], config: Config): AudienceGroup[] {
  const groups = audienceGroups(config.audience);
  const out: AudienceGroup[] = [];
  for (const v of list(value)) {
    const group = typeof v.group === 'string' ? groups.find((g) => g === String(v.group).trim().toLowerCase()) : undefined;
    if (!group || out.some((o) => o.group === group)) {
      checks.push({ kind: 'dropped', text: `For ${String(v.group ?? '?')}`, reason: 'A group the audience does not name, or named twice.' });
      continue;
    }
    const lines: string[] = [];
    for (const l of list(v.lines)) {
      const p = point(l, commits, checks, config.replace, AUDIENCE_WORDS_MAX);
      if (!p) continue;
      if (!p.product) checks.push({ kind: 'dropped', text: p.text, reason: 'A line for the audience about no change to the product itself.' });
      else if (lines.length < AUDIENCE_LINES && !lines.includes(p.text)) lines.push(p.text);
    }
    if (lines.length) out.push({ group, lines });
  }
  return out;
}

/** A point that holds up: a text that fits, naming a commit from the list. */
function point(value: Record<string, unknown>, commits: Commit[], checks: Check[], replace: Record<string, string>, maxWords = POINT_WORDS_MAX): { text: string; product: boolean; hits: Commit[] } | null {
  if (typeof value.text !== 'string') return null;
  const text = clean(value.text, maxWords, replace);
  if (text === null) {
    checks.push({ kind: 'dropped', text: value.text, reason: 'Too long, or has an exclamation mark or emoji.' });
    return null;
  }
  const hits = named(value.commits, commits);
  if (!hits.length) {
    checks.push({ kind: 'dropped', text, reason: 'Names no change from this sprint.' });
    return null;
  }
  return { text, product: hits.some((c) => c.product), hits };
}

function optional(value: unknown, maxWords: number, checks: Check[], replace: Record<string, string>): string | null {
  const text = clean(value, maxWords, replace);
  if (text === null && typeof value === 'string' && value.trim()) checks.push({ kind: 'dropped', text: value, reason: 'Too long, or has an exclamation mark or emoji.' });
  return text;
}

// A reference is #12, ABC-81 or a hash (seven or more hex characters with a digit and a letter).
// A standard's name (UTF-8, SHA-256, ISO-8601) is not a key and stays; PR-12 is a pull request and goes.
const STANDARDS = [...NOT_KEYS].filter((k) => k !== 'PR').join('|');
const REF = String.raw`(?:#\d+|\b(?!(?:${STANDARDS})-)[A-Z][A-Z0-9]+-\d+\b|\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b)`;
const REFS = new RegExp(String.raw`\s*\(?\s*${REF}(?:\s*[,/]\s*${REF})*\s*\)?`, 'g');

/**
 * A text as it may go on a slide, or null when it's too long or has an exclamation mark or emoji.
 * Ticket numbers and hashes come out, long dashes become a comma, the team's words go in.
 * Exported for tests.
 */
export function clean(value: unknown, maxWords: number, replace: Record<string, string> = {}): string | null {
  if (typeof value !== 'string') return null;
  let text = value
    .replace(REFS, ' ')
    .replace(/\s*[—―]\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:)])/g, '$1')
    .trim();
  if (text === '' || text.includes('!') || /\p{Extended_Pictographic}/u.test(text) || text.split(/\s+/).length > maxWords) return null;
  for (const [wrong, right] of Object.entries(replace)) {
    text = text.replace(new RegExp(`(?<!\\p{L})${escapeRegExp(wrong)}(?!\\p{L})`, 'giu'), (m) =>
      m[0] === m[0]!.toUpperCase() && m[0] !== m[0]!.toLowerCase() ? right.charAt(0).toUpperCase() + right.slice(1) : right,
    );
  }
  return text;
}

/** The commits the model named. A short hash may come back a character longer or shorter, so a prefix match of seven counts. */
function named(hashes: unknown, commits: Commit[]): Commit[] {
  if (!Array.isArray(hashes)) return [];
  const out = new Map<string, Commit>();
  for (const h of hashes) {
    if (typeof h !== 'string') continue;
    const hash = h.trim().toLowerCase();
    if (!/^[0-9a-f]{7,40}$/.test(hash)) continue;
    for (const c of commits) if (c.hash.startsWith(hash) || hash.startsWith(c.hash)) out.set(c.hash, c);
  }
  return [...out.values()];
}

/** One line in the check log for the commits that didn't fit, with a few of them, rather than a line each. */
export function unread(skipped: Commit[], total: number): Check[] {
  if (!skipped.length) return [];
  const product = skipped.filter((c) => c.product).length;
  const kinds = product ? `${product} with product code and ${skipped.length - product} without` : 'all without product code';
  const examples = skipped.filter((c) => c.product).concat(skipped.filter((c) => !c.product)).slice(0, 5).map((c) => c.subject);
  return [{
    kind: 'warning',
    text: `${skipped.length} of ${total} commits not read (${kinds})`,
    reason: `The sprint was too long for the model's input (model.maxInputChars). Narrow productPaths or ignore, or raise model.maxInputChars. For example: ${examples.join('; ')}`,
  }];
}

/** The objects in a list; an item sent as JSON text is read too, so nothing is lost silently. */
export function list(v: unknown): Record<string, unknown>[] {
  if (!Array.isArray(v)) return [];
  return v.map(item).filter((x): x is Record<string, unknown> => x !== null);
}
/** One object, or the same sent as JSON text. */
function item(x: unknown): Record<string, unknown> | null {
  if (typeof x === 'string' && x.trim().startsWith('{')) {
    try {
      x = JSON.parse(x) as unknown;
    } catch {
      return null;
    }
  }
  return typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
}
function hoodKind(v: unknown): HoodKind {
  return typeof v === 'string' && (HOOD_KINDS as readonly string[]).includes(v) ? (v as HoodKind) : 'maintenance';
}
export function str(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}
/** Text as a regular expression that matches it literally. */
export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The milestone a theme moves: a real one of the list, or null (-1, or a number that is no milestone, which is reported). */
function milestoneOf(v: unknown, milestones: number, title: string, checks: Check[]): number | null {
  const n = typeof v === 'number' ? v : Number(v);
  if (Number.isInteger(n) && n >= 0 && n < milestones) return n;
  if (n !== -1) checks.push({ kind: 'warning', text: title, reason: 'This theme pointed at a milestone that is not on the roadmap: shown as outside the roadmap.' });
  return null;
}


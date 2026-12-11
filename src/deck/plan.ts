import { DENSITY, defaultDeck, UNNAMED_PRODUCT, type DeckConfig } from '../config.ts';
import type { Milestone, Review, ReviewTheme } from '../types.ts';
import { imageSize } from './images.ts';

/** How a theme slide is drawn: beside a screenshot, a large screenshot, a phone, or the icon. */
export type ThemeSlideLayout = 'split' | 'full' | 'phone' | 'icon' | 'text';

export type PlannedSlide =
  | { kind: 'cover' }
  | { kind: 'headline' }
  | { kind: 'lastTime' }
  | { kind: 'answered' }
  | { kind: 'theme'; index: number; layout: ThemeSlideLayout; flip: boolean }
  | { kind: 'cards'; indexes: number[] }
  | { kind: 'screen'; index: number }
  | { kind: 'audience' }
  | { kind: 'also'; lines: string[]; part: number }
  | { kind: 'hood' }
  | { kind: 'roadmap'; milestones: Milestone[] }
  | { kind: 'usage' }
  | { kind: 'closing' };

/** Numbers on one slide: one big number per idea, four at most. */
export const MAX_NUMBERS = 4;
/** A picture this much wider than tall (a strip of cards, a toolbar) is lost beside the points: it gets the slide's width. */
const WIDE = 2.4;
/** A before and after pair this much wider than tall is stacked, one above the other at the slide's width: larger than side by side. */
export const STACK = 3;
/** Lines of also shipped on one slide: three columns of four. More get a second slide. */
export const ALSO_PER_SLIDE = 12;
/** Up to this many lines of also shipped stand in two columns in body text; more in three columns, smaller. */
export const ALSO_ROOMY = 6;
/** Milestones on the roadmap: the last ones reached and the next ones, so the line stays readable. */
const MAX_MILESTONES = 6;

/**
 * Which slides the deck has, in which order, and how each theme slide is laid out. The HTML deck,
 * the PowerPoint file and the editor all follow this, so they never disagree.
 *
 * The story: cover, the sprint headline, what the last review said was next, the biggest themes one slide each, the rest on one slide
 * of cards, before and after, what changes for each group of the audience, every other change a user notices, what shipped under the hood, the roadmap, the numbers, and questions for the
 * audience. Executives get the numbers right after the headline (deck.order).
 */
export function planDeck(review: Review, deck: DeckConfig = defaultDeck()): PlannedSlide[] {
  const on = deck.sections;
  const plan: PlannedSlide[] = [{ kind: 'cover' }];
  if (on.headline && review.headline) plan.push({ kind: 'headline' });
  // What we said last time comes first: the audience checks promises before hearing new ones.
  if (on.lastTime && lastTimeShown(review)) plan.push({ kind: 'lastTime' });
  // You asked, we did: the strongest proof the work mattered, before the themes.
  if (on.answered && review.answered?.length) plan.push({ kind: 'answered' });
  const usage = on.usage && numbers(review).length ? [{ kind: 'usage' } as const] : [];
  if (deck.order === 'numbers-first') plan.push(...usage);

  const { own, cards } = themeSlides(review.themes, deck.density);
  let previous: { layout: ThemeSlideLayout; flip: boolean } | null = null;
  for (const index of own) {
    const layout = themeLayout(review.themes[index]!);
    // Rhythm: the same picture layout twice in a row is mirrored, so paging through never feels like a loop.
    const flip: boolean = previous !== null && previous.layout === layout && (layout === 'split' || layout === 'phone') && !previous.flip;
    plan.push({ kind: 'theme', index, layout, flip });
    previous = { layout, flip };
  }
  if (cards.length) plan.push({ kind: 'cards', indexes: cards });

  if (on.screens) review.screens.forEach((_, index) => plan.push({ kind: 'screen', index }));
  // What changes per group of the audience, once they have seen the changes themselves.
  if (on.audience && review.forAudience?.length) plan.push({ kind: 'audience' });
  // Every other change a user notices, compactly, so a stakeholder finds their item while the theme slides stay focused.
  const also = on.alsoShipped ? (review.alsoShipped ?? []) : [];
  for (let at = 0; at < also.length; at += ALSO_PER_SLIDE) plan.push({ kind: 'also', lines: also.slice(at, at + ALSO_PER_SLIDE), part: at / ALSO_PER_SLIDE });
  if (on.hood && review.underTheHood.length) plan.push({ kind: 'hood' });
  if (on.roadmap && review.milestones.length) plan.push({ kind: 'roadmap', milestones: window(review.milestones) });
  if (deck.order === 'story') plan.push(...usage);
  plan.push({ kind: 'closing' });
  return plan;
}

/**
 * Which themes get a slide of their own and which share the slide of cards, which shows no picture.
 * A layout picked by hand gets its own slide; the rest fill the density's slots in order. One theme
 * alone on the shared slide looks lost, so it gets its own slide too.
 */
export function themeSlides(themes: readonly object[], density: DeckConfig['density']): { own: number[]; cards: number[] } {
  const slots = DENSITY[density].themeSlides;
  const own: number[] = [];
  const cards: number[] = [];
  // A theme still being written has no layout yet: it fills a slot in order.
  const layoutOf = (th: object) => (th as { layout?: ReviewTheme['layout'] }).layout;
  themes.forEach((th, i) => {
    const layout = layoutOf(th);
    if (layout === 'card') cards.push(i);
    else if ((layout && layout !== 'auto') || own.length < slots) own.push(i);
    else cards.push(i);
  });
  if (cards.length === 1 && layoutOf(themes[cards[0]!]!) !== 'card') own.push(cards.pop()!);
  return { own, cards };
}

/** A group of the audience as the slide names it: "Customer success", "HR". */
export function groupName(group: string): string {
  const g = group.trim();
  return /^hr$/i.test(g) ? 'HR' : g.charAt(0).toUpperCase() + g.slice(1);
}

/** The numbers worth a slide: those above zero, four at most. */
export function numbers(review: Review) {
  return review.usage.filter((u) => u.value > 0).slice(0, MAX_NUMBERS);
}

/** The layout a theme asked for, or the one its content suits. A layout that needs a picture falls back to the icon. */
function themeLayout(th: ReviewTheme): ThemeSlideLayout {
  if (th.layout === 'text') return 'text';
  if (!th.screen) return 'icon';
  if (th.screen.device === 'phone') return 'phone';
  if (th.layout === 'full') return 'full';
  if (th.layout === 'icon') return 'icon';
  if (th.layout === 'split') return 'split';
  return isWide(th.screen.image) ? 'full' : 'split';
}

/** A desktop picture taller than wide, such as one column or panel: shown whole, since filling the frame would crop it to its top. */
export function isTall(image: string): boolean {
  const size = imageSize(image);
  return size !== null && size.h > size.w;
}

/** A strip: a picture much wider than tall, such as a row of cards. */
export function isWide(image: string): boolean {
  const size = imageSize(image);
  return size !== null && size.w / size.h >= WIDE;
}

/** The picture on the cover: the first desktop screenshot shaped like a screen, so a strip never floats there. */
/** Who or what the deck is about, on the cover and in titles: the organization, else the product (never the placeholder for none). */
export function coverName(review: Review): string {
  return review.organization || (review.product && review.product !== UNNAMED_PRODUCT ? review.product : '');
}

/**
 * The name a downloaded deck gets, so it still says what it is in a colleague's inbox or Downloads
 * folder: "excalidraw-sprint-review-2026-11-09-to-2026-11-27", without an extension.
 */
export function fileName(review: Review): string {
  const slug = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return [coverName(review), review.title, `${review.from}-to-${review.until}`].map(slug).filter(Boolean).join('-') || 'sprint-review';
}

/** What the cover shows beside the title: a picture, the logo, or nothing (the rings). */
export type CoverChoice = { kind: 'picture'; image: string } | { kind: 'logo'; image: string } | { kind: 'none' };

/**
 * The cover's picture as asked: review.json's cover, else deck.cover.picture. auto is the first
 * desktop screenshot; a screen's name (any case) is that screen's picture, or auto when the review
 * has no such screen; logo needs a logo, else the cover has none.
 */
export function coverChoice(review: Review, setting: string, logo: string | null): CoverChoice {
  const asked = (review.cover?.picture?.trim() || setting).trim();
  const key = asked.toLowerCase();
  if (key === 'none') return { kind: 'none' };
  if (key === 'logo') return logo ? { kind: 'logo', image: logo } : { kind: 'none' };
  if (key !== 'auto') {
    const named = coverScreens(review)
      .filter((s) => s.name.trim().toLowerCase() === key)
      .sort((a, b) => (a.device === b.device ? 0 : a.device === 'desktop' ? -1 : 1))[0];
    if (named) return { kind: 'picture', image: named.image };
  }
  const image = coverPicture(review);
  return image ? { kind: 'picture', image } : { kind: 'none' };
}

/** The pictures the cover can show by name: each before-and-after screen's after picture, and each theme's picture. */
export function coverScreens(review: Review): { name: string; image: string; device: 'desktop' | 'phone' }[] {
  return [...review.screens.map((s) => ({ name: s.name, image: s.after, device: s.device })), ...review.themes.flatMap((th) => (th.screen ? [{ name: th.screen.name, image: th.screen.image, device: th.screen.device }] : []))];
}

/** The word under the cover's logo: review.json's, else (when empty) the config's. */
export function coverTitle(review: Review, setting: string | null): string | null {
  return review.cover?.title?.trim() || setting;
}

export function coverPicture(review: Review): string | null {
  const shots = [...review.themes.flatMap((th) => (th.screen?.device === 'desktop' ? [th.screen.image] : [])), ...review.screens.filter((x) => x.device === 'desktop').map((x) => x.after)];
  return shots.find((image) => !isWide(image)) ?? null;
}

/** Up to six milestones around where the team is: the last three reached and what comes next. */
function window(milestones: Milestone[]): Milestone[] {
  if (milestones.length <= MAX_MILESTONES || milestones.some((m) => m.stage)) return milestones.slice(0, MAX_MILESTONES);
  const next = milestones.findIndex((m) => !m.done);
  const at = next === -1 ? milestones.length : next;
  const start = Math.max(0, Math.min(at - 3, milestones.length - MAX_MILESTONES));
  return milestones.slice(start, start + MAX_MILESTONES);
}

/**
 * Whether "last sprint we said" is worth a slide: only when something on it is done or moved. A
 * milestone takes several sprints, and a list with nothing done reads as "the team did nothing".
 */
export function lastTimeShown(review: Review): boolean {
  return !!review.lastTime?.items.some((m) => m.done || m.moved?.length);
}

/**
 * What the sprint did on the roadmap: each milestone a theme moved, with those themes, in roadmap
 * order, and the themes outside the roadmap. A theme that was never asked (an older review) counts as neither.
 */
export function roadmapMoves(review: Review): { moved: { milestone: Milestone; themes: string[] }[]; outside: string[] } {
  const moved = review.milestones
    .map((milestone, i) => ({ milestone, themes: review.themes.filter((th) => th.milestone === i).map((th) => th.title) }))
    .filter((x) => x.themes.length);
  const outside = review.themes.filter((th) => th.milestone === null).map((th) => th.title);
  return { moved, outside };
}

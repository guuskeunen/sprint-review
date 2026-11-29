/**
 * The whole job's slides, as a person in the room sees them: a deck's HTML opened in Chrome at
 * 1280 x 720, moved through with the arrow keys, one picture per slide. The same rule for every
 * deck, whoever made it, and the same measures on what was shown: text that runs off the slide,
 * text too small to read from the back of the room, the screenshots shown and the brand color.
 *
 * The rule, in order:
 * 1. The slides are the elements with class `slide` (how sprint-review marks them, and the common
 *    convention), else elements with `data-slide`, else `section` elements: the first of these
 *    that finds two or more, not nested in one another.
 * 2. Slide elements are reached the way a presenter reaches them: the deck opens, then ArrowRight
 *    is pressed until every slide was shown, MAX_SLIDES were taken, or three presses in a row show
 *    no new slide. The slide on screen is the visible slide element that covers most of the
 *    window; each is taken the first time it shows (a zoom step on the same slide is not a slide).
 *    Slides the keys don't reach are scrolled into view, for a deck that stacks its slides.
 * 3. With no slide markup, the deck is paged: ArrowRight while it changes what the window shows,
 *    then scrolling down one window at a time.
 * The first MAX_SLIDES slides are taken; the report says how many a deck has.
 */
import { launchOptions, loadPlaywright } from '../src/screens/capture.ts';

/** The window the slides are taken at, and how many are taken per deck. */
export const VIEWPORT = { width: 1280, height: 720 };
export const MAX_SLIDES = 12;

/**
 * The smallest text counted as readable: 24 px on a 1920 x 1080 screen (docs/design.md), the same
 * share of the window at 1280 x 720, so 16 px here. A deck that scales its text with the window
 * and one with fixed sizes are held to the same size on the screen.
 */
export const MIN_TEXT_PX = (24 * VIEWPORT.width) / 1920;

/** One slide as taken: the picture and what was measured on it. */
export interface CapturedSlide {
  png: Buffer;
  /** Visible text that lies partly outside the window or the slide. */
  overflow: boolean;
  /** Visible text smaller than MIN_TEXT_PX. */
  smallText: boolean;
  /** The raster pictures shown at a size a screenshot has (at least 4% of the window), by a key of their source. */
  images: string[];
  /** Whether a visible element on the slide is in the brand color; null when no color was asked about. */
  brand: boolean | null;
  /** The source of each picture in `images`, in the same order: a data URI or a URL. Kept in memory only, for matching. */
  pictures: string[];
  /** Whether the logo asked about is shown (an image or background with exactly its data URI); null when none was asked about. */
  logo: boolean | null;
  /** The visible text, one line per block element, with whether it is in a heading and its font. */
  lines: SlideLine[];
}

/** One line of a slide's text: the text of one block element (a heading, paragraph, list item, cell). */
export interface SlideLine {
  text: string;
  /** In an h1 to h6 (or an element with role heading). */
  heading: boolean;
  /** The first family of the element's computed font-family, without quotes: what the deck asks the browser for. */
  font: string;
}

export interface CapturedDeck {
  /** How the slides were found: by slide markup (and which), or paged. */
  rule: 'slides' | 'pages';
  selector: string | null;
  /** Slide elements in the deck (or pages, when paged). */
  total: number;
  /** The slides taken, in deck order, at most MAX_SLIDES. */
  slides: CapturedSlide[];
  /** Slide elements neither the arrow keys nor scrolling brought on screen. */
  unreached: number;
}

/** What the report shows of a captured deck. */
export interface DeckMeasures {
  total: number;
  captured: number;
  overflowing: number;
  smallText: number;
  screenshots: number;
  /** Slides that show the brand color; null when the case has no brand color. */
  brandSlides: number | null;
  unreached: number;
}

export function measuresOf(deck: { total: number; unreached: number; slides: Pick<CapturedSlide, 'overflow' | 'smallText' | 'images' | 'brand'>[] }): DeckMeasures {
  const brand = deck.slides.map((s) => s.brand);
  return {
    total: deck.total,
    captured: deck.slides.length,
    overflowing: deck.slides.filter((s) => s.overflow).length,
    smallText: deck.slides.filter((s) => s.smallText).length,
    screenshots: new Set(deck.slides.flatMap((s) => s.images)).size,
    brandSlides: brand.some((b) => b !== null) ? brand.filter(Boolean).length : null,
    unreached: deck.unreached,
  };
}

/** `#0f766e` as the browser writes a computed color: `rgb(15, 118, 110)`. */
export function rgbOf(hex: string): string | null {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  return m ? `rgb(${parseInt(m[1]!, 16)}, ${parseInt(m[2]!, 16)}, ${parseInt(m[3]!, 16)})` : null;
}

/** What a capture is asked to look for: the brand color, and the logo's data URI. */
export interface CaptureOptions {
  brandColor?: string;
  logo?: string;
}

export type Capture = (html: string, options?: CaptureOptions) => Promise<CapturedDeck>;

interface Page {
  setContent(html: string, options: Record<string, unknown>): Promise<void>;
  evaluate<R, A>(fn: (arg: A) => R, arg: A): Promise<R>;
  screenshot(options: Record<string, unknown>): Promise<Buffer>;
  waitForTimeout(ms: number): Promise<void>;
  keyboard: { press(key: string): Promise<void> };
  close(): Promise<void>;
}

/** How long a deck gets to settle after it opens and after each key: its slide transition. */
const SETTLE_MS = 600;

/** Chrome through Playwright, as the picture benchmark and screenshots use it; null when there is none. */
export async function openBrowser(): Promise<{ capture: Capture; close: () => Promise<void> } | null> {
  const found = await loadPlaywright();
  if (!found) return null;
  let browser: { newPage(options: Record<string, unknown>): Promise<Page>; close(): Promise<void> };
  try {
    browser = (await found.chromium.launch(launchOptions(found.core))) as unknown as typeof browser;
  } catch {
    return null;
  }
  const capture: Capture = async (html, options = {}) => {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    try {
      return await captureOn(page, html, options.brandColor ? rgbOf(options.brandColor) : null, options.logo ?? null);
    } finally {
      await page.close();
    }
  };
  return { capture, close: () => browser.close() };
}

async function captureOn(page: Page, html: string, brandRgb: string | null, logo: string | null): Promise<CapturedDeck> {
  try {
    await page.setContent(html, { waitUntil: 'load', timeout: 30_000 });
  } catch {
    // A font or picture that never loads: take the deck as it stands.
  }
  await page.waitForTimeout(SETTLE_MS);
  const found = await page.evaluate(installHelpers, { minPx: MIN_TEXT_PX, brandRgb, logo });
  const shot = async (index: number): Promise<CapturedSlide> => {
    const m = await page.evaluate((i: number) => (window as unknown as { __wholeJob: Helpers }).__wholeJob.measure(i), index);
    return { png: await page.screenshot({ type: 'png' }), ...m };
  };
  const current = () => page.evaluate(() => (window as unknown as { __wholeJob: Helpers }).__wholeJob.current(), null);
  const press = async () => {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(SETTLE_MS);
  };

  if (found.selector) {
    const taken = new Map<number, CapturedSlide>();
    const take = async () => {
      const i = await current();
      if (i >= 0 && !taken.has(i)) {
        taken.set(i, await shot(i));
        return true;
      }
      return false;
    };
    await take();
    for (let still = 0, presses = 0; taken.size < Math.min(MAX_SLIDES, found.total) && still < 3 && presses < 5 * MAX_SLIDES; presses++) {
      await press();
      still = (await take()) ? 0 : still + 1;
    }
    // Slides the keys didn't bring: scroll them into view, as for a deck that stacks its slides.
    for (let i = 0; i < found.total && taken.size < MAX_SLIDES; i++) {
      if (taken.has(i)) continue;
      await page.evaluate((k: number) => (window as unknown as { __wholeJob: Helpers }).__wholeJob.scrollTo(k), i);
      await page.waitForTimeout(SETTLE_MS / 2);
      if ((await current()) === i) taken.set(i, await shot(i));
    }
    const order = [...taken.keys()].sort((a, b) => a - b);
    const reached = taken.size;
    return { rule: 'slides', selector: found.selector, total: found.total, slides: order.slice(0, MAX_SLIDES).map((i) => taken.get(i)!), unreached: reached < MAX_SLIDES ? found.total - reached : 0 };
  }

  // No slide markup: page through what the window shows, first by key, then by scrolling.
  const slides: CapturedSlide[] = [await shot(-1)];
  for (let still = 0; slides.length < MAX_SLIDES && still < 2; ) {
    await press();
    const next = await shot(-1);
    if (next.png.equals(slides.at(-1)!.png)) still++;
    else {
      slides.push(next);
      still = 0;
    }
  }
  for (let y = 1; slides.length < MAX_SLIDES; y++) {
    const moved = await page.evaluate((k: number) => {
      const before = window.scrollY;
      window.scrollTo(0, k * window.innerHeight);
      return window.scrollY > before;
    }, y);
    if (!moved) break;
    await page.waitForTimeout(SETTLE_MS / 2);
    slides.push(await shot(-1));
  }
  return { rule: 'pages', selector: null, total: slides.length, slides, unreached: 0 };
}

interface Helpers {
  current(): number;
  measure(index: number): Omit<CapturedSlide, 'png'>;
  scrollTo(index: number): void;
}

/**
 * Runs in the page: finds the slides and installs what the capture asks the page. Everything it
 * needs is in here, since the browser gets the function's text.
 */
function installHelpers(arg: { minPx: number; brandRgb: string | null; logo: string | null }): { selector: string | null; total: number } {
  const W = window.innerWidth;
  const H = window.innerHeight;
  let selector: string | null = null;
  let slides: Element[] = [];
  for (const sel of ['.slide', '[data-slide]', 'section']) {
    const all = [...document.querySelectorAll(sel)].filter((e) => !e.parentElement?.closest(sel));
    if (all.length >= 2) {
      selector = sel;
      slides = all;
      break;
    }
  }
  const area = (r: DOMRect) => Math.max(0, Math.min(r.right, W) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0));
  const shown = (e: Element) => {
    const s = getComputedStyle(e);
    return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.5;
  };
  const visibleBox = (e: Element) => {
    const r = e.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    const s = getComputedStyle(e);
    if (s.visibility === 'hidden' || Number(s.opacity) === 0) return null;
    return r;
  };
  const current = () => {
    let best = -1;
    let bestArea = 0.25 * W * H;
    slides.forEach((e, i) => {
      if (!shown(e)) return;
      const a = area(e.getBoundingClientRect());
      if (a > bestArea) {
        best = i;
        bestArea = a;
      }
    });
    return best;
  };
  const measure = (index: number) => {
    const root = index >= 0 ? slides[index]! : document.body;
    const rootBox = index >= 0 ? root.getBoundingClientRect() : null;
    const onScreen = (r: DOMRect) => area(r) > 0;
    const elements = [root, ...root.querySelectorAll('*')];
    let overflow = false;
    let smallText = false;
    const images = new Map<string, string>();
    let brand = false;
    let logo = false;
    const lines: { text: string; heading: boolean; font: string }[] = [];
    const blocks = new Set<Element>();
    const inline = (d: string) => d.startsWith('inline') || d === 'contents';
    // The block a text belongs to: the nearest element that isn't inline, the slide at most.
    const blockOf = (el: Element) => {
      for (let b: Element | null = el; b && b !== root.parentElement; b = b.parentElement) if (!inline(getComputedStyle(b).display)) return b;
      return el;
    };
    // A block's own text: its text and its inline children's, not that of the blocks inside it.
    const ownText = (el: Element): string => {
      let out = '';
      for (const n of el.childNodes) {
        if (n.nodeType === 3) out += n.textContent ?? '';
        else if (n.nodeType === 1) {
          const cs = getComputedStyle(n as Element);
          if (cs.display !== 'none' && cs.visibility !== 'hidden' && inline(cs.display)) out += ownText(n as Element);
        }
      }
      return out;
    };
    const colorProps = ['color', 'background-color', 'border-top-color', 'border-left-color', 'border-bottom-color', 'fill', 'stroke'];
    for (const e of elements) {
      const r = visibleBox(e);
      if (!r) continue;
      // Paged: only what this window shows. A slide: all of it, so text past its edges counts.
      if (index < 0 && !onScreen(r)) continue;
      const s = getComputedStyle(e);
      const hasText = [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim() !== '');
      if (hasText) {
        if (parseFloat(s.fontSize) < arg.minPx - 0.25) smallText = true;
        const out = r.left < -2 || r.top < -2 || r.right > W + 2 || r.bottom > H + 2;
        const outOfSlide = rootBox ? r.left < rootBox.left - 2 || r.top < rootBox.top - 2 || r.right > rootBox.right + 2 || r.bottom > rootBox.bottom + 2 : false;
        if ((index >= 0 && (out || outOfSlide)) || (index < 0 && (r.right > W + 2 || r.left < -2))) overflow = true;
        const block = blockOf(e);
        if (!blocks.has(block)) {
          blocks.add(block);
          const text = ownText(block).replace(/\s+/g, ' ').trim();
          const font = (getComputedStyle(block).fontFamily.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '');
          if (text) lines.push({ text, heading: !!block.closest('h1,h2,h3,h4,h5,h6,[role="heading"]'), font });
        }
      }
      if (arg.logo && !logo && ((e.tagName === 'IMG' && (e as HTMLImageElement).getAttribute('src') === arg.logo) || s.backgroundImage.includes(arg.logo))) logo = true;
      const big = area(r) >= 0.04 * W * H;
      if (big && e.tagName === 'IMG') {
        const src = (e as HTMLImageElement).currentSrc || (e as HTMLImageElement).src || '';
        if (src && !/^data:image\/svg|\.svg(\?|$)/i.test(src) && (e as HTMLImageElement).naturalWidth > 0) images.set(`${src.length}:${src.slice(-48)}`, src);
      }
      if (big && /url\(["']?(data:image\/(png|jpe?g|webp)|[^)]*\.(png|jpe?g|webp))/i.test(s.backgroundImage)) {
        const url = /url\(["']?([^"')]+)/.exec(s.backgroundImage)?.[1] ?? '';
        images.set(`${s.backgroundImage.length}:${s.backgroundImage.slice(-48)}`, url);
      }
      if (arg.brandRgb && !brand) {
        for (const p of colorProps) {
          if (p.startsWith('border') && parseFloat(s.getPropertyValue(p.replace('-color', '-width'))) === 0) continue;
          if (s.getPropertyValue(p) === arg.brandRgb) brand = true;
        }
        if (s.backgroundImage.includes(arg.brandRgb)) brand = true;
      }
    }
    if (index < 0 && document.documentElement.scrollWidth > W + 2) overflow = true;
    return { overflow, smallText, images: [...images.keys()], pictures: [...images.values()], brand: arg.brandRgb ? brand : null, logo: arg.logo ? logo : null, lines };
  };
  const scrollTo = (index: number) => slides[index]?.scrollIntoView({ block: 'start', inline: 'start' });
  (window as unknown as { __wholeJob: unknown }).__wholeJob = { current, measure, scrollTo };
  return { selector, total: slides.length };
}

import { pointText, type Point, type Review } from '../types.ts';
import { fill, labelsFor, localeOf, releasedText, type Labels } from './i18n.ts';
import sharp from 'sharp';
// Types only: erased from the build, so pptxgenjs stays an optional peer.
type PptxClass = (typeof import('pptxgenjs'))['default'];
type Slide = ReturnType<InstanceType<PptxClass>['addSlide']>;
import { ALSO_ROOMY, STACK, coverChoice, coverName, coverTitle, groupName, numbers, planDeck, roadmapMoves } from './plan.ts';
import { defaultDeck, type DeckConfig } from '../config.ts';
import { mix, palette } from './colors.ts';
import { imageSize } from './images.ts';
import { change } from './numbers.ts';
import { ICONS, VALUE_ICONS } from './icons-data.ts';

export class PptxError extends Error {}

export interface PptxOptions {
  color?: string | null;
  logo?: string | null;
  /** The logo for deck.cover.picture logo; the brand logo when not given. */
  coverLogo?: string | null;
  labels?: Record<string, string>;
  goal?: string | null;
  theme?: 'dark' | 'light';
  fonts?: { heading?: string | null; body?: string | null };
  /** safe (default): a brand font that not every computer has is replaced with Arial; brand: the brand's fonts as named. */
  fontMode?: 'safe' | 'brand';
  deck?: DeckConfig;
}

/** Fonts every Windows and Mac computer has, with or without Office: a file that names them looks the same everywhere. */
const SAFE_FONTS = ['Arial', 'Arial Black', 'Courier New', 'Georgia', 'Impact', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];

/**
 * The fonts the file names. A PowerPoint file can't carry a web font, and a computer without it
 * picks any substitute (LibreOffice picks a serif), so in safe mode a brand font that is not on
 * every computer becomes Arial. The dark theme's own heading font is Georgia.
 */
export function pptxFonts(fonts: PptxOptions['fonts'], theme: 'dark' | 'light', mode: PptxOptions['fontMode'] = 'safe'): { heading: string; body: string } {
  const pick = (font: string | null | undefined, fallback: string) => {
    const name = font?.trim();
    if (!name) return fallback;
    if (mode === 'brand') return name;
    return SAFE_FONTS.find((f) => f.toLowerCase() === name.toLowerCase()) ?? 'Arial';
  };
  return { heading: pick(fonts?.heading, theme === 'dark' ? 'Georgia' : 'Arial'), body: pick(fonts?.body, 'Arial') };
}

/** Place a picture inside a box: whole and centered (fit), or filling it from the top (cover). */
function place(uri: string, box: { x: number; y: number; w: number; h: number }, mode: 'fit' | 'cover') {
  const size = imageSize(uri);
  if (!size) return { data: uri, ...box };
  const ratio = size.w / size.h;
  if (mode === 'cover') {
    const h = Math.min(box.h, box.w / ratio);
    return { data: uri, x: box.x, y: box.y, w: box.w, h: box.w / ratio, sizing: { type: 'crop' as const, x: 0, y: 0, w: box.w, h } };
  }
  const w = Math.min(box.w, box.h * ratio);
  const h = w / ratio;
  return { data: uri, x: box.x + (box.w - w) / 2, y: box.y, w, h };
}
type Placed = ReturnType<typeof place>;

/** What a placed picture shows on the slide: its crop when it has one. */
function shownBox(pic: Placed): { x: number; y: number; w: number; h: number } {
  return 'sizing' in pic && pic.sizing ? { x: pic.x, y: pic.y, w: pic.sizing.w, h: pic.sizing.h } : { x: pic.x, y: pic.y, w: pic.w, h: pic.h };
}

/** Moves a placed picture, crop and all. */
function moved(pic: Placed, dx: number, dy: number): Placed {
  return { ...pic, x: pic.x + dx, y: pic.y + dy };
}

const INCH = 72;
/** Average letter widths, in ems: body text, bold headings, and spaced capitals in labels. */
const BODY_EM = 0.5;
const HEAD_EM = 0.56;
const CAPS_EM = 0.68;

/** How many lines a text takes in a box this wide, wrapped at words, from an average letter width. */
export function lineCount(text: string, pt: number, w: number, em = BODY_EM): number {
  const perLine = Math.max(4, Math.floor((w * INCH) / (pt * em)));
  return text.split('\n').reduce((n, para) => {
    let lines = 1;
    let at = 0;
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const len = word.length + (at ? 1 : 0);
      if (at && at + len > perLine) {
        lines++;
        at = word.length;
      } else at += len;
    }
    return n + lines;
  }, 0);
}

/** The height of a text in inches, at single spacing (1.2 times its size) unless told otherwise. */
function textHeight(text: string, pt: number, w: number, em = BODY_EM, spacing = 1.2): number {
  return (lineCount(text, pt, w, em) * pt * spacing) / INCH;
}

/** The width of a short text on one line, in inches. */
function textWidth(text: string, pt: number, em = BODY_EM, spacing = 0): number {
  return (text.length * (pt * em + spacing)) / INCH;
}

/** A picture's bytes from its data URI. */
function bytesOf(uri: string): Buffer {
  return Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64');
}

/**
 * The picture without the blank page around it: a screenshot of a table on a mostly empty page is
 * shown as the table. The picture as it was when there is little to trim or it can't be read.
 */
export async function trimmed(uri: string): Promise<string> {
  const size = imageSize(uri);
  if (!size) return uri;
  try {
    const { data, info } = await sharp(bytesOf(uri)).trim({ threshold: 12 }).png().toBuffer({ resolveWithObject: true });
    if (info.width * info.height > 0.95 * size.w * size.h || info.width < 40 || info.height < 40) return uri;
    return `data:image/png;base64,${data.toString('base64')}`;
  } catch {
    return uri;
  }
}

/** A desktop picture beside the points is shown whole when that leaves it readable; else its top fills the frame. */
const MIN_WHOLE = 0.55;

/** A color as pptxgenjs takes it: six hex digits, no #. */
const hex = (color: string) => color.replace(/^#/, '').toUpperCase();

/**
 * The same review as an editable PowerPoint file, for teams that present from PowerPoint or
 * Keynote or want to add a slide by hand. Speaker notes go into the notes pane. It follows the HTML
 * deck's look (its palette, the cover's brand background, framed pictures, icons and dividers),
 * without its motion. Every text stays a text box.
 */
export async function renderPptx(review: Review, options: PptxOptions = {}): Promise<Buffer> {
  const PptxGenJS = await loadPptx();
  if (!PptxGenJS) throw new PptxError('PowerPoint export needs pptxgenjs: npm install --save-dev pptxgenjs');
  const t = labelsFor(review.language, options.labels);
  const theme = options.theme === 'dark' ? 'dark' : 'light';
  const dark = theme === 'dark';
  // The HTML deck's palette, from the same brand color.
  const brandColor = options.color && /^#[0-9a-fA-F]{6}$/.test(options.color) ? options.color : dark ? '#d6b36a' : '#4f46e5';
  const p = palette(brandColor, theme);
  const pal = {
    bg: dark ? '0A0A0D' : 'FFFFFF',
    ink: hex(p.ink),
    soft: hex(p.inkSoft),
    faint: hex(p.inkFaint),
    line: hex(p.line),
    panel: hex(p.surfaceSoft),
    accent: hex(p.accent),
    accentSoft: hex(p.accentSoft),
    good: dark ? '8FD1AA' : '059669',
    bad: dark ? 'F0A097' : 'DC2626',
  };
  // The cover and closing: light text on the brand background.
  const cover = dark
    ? { title: hex(mix(p.accent, '#ffffff', 0.45)), text: pal.ink, soft: pal.soft, eyebrow: pal.accent, pill: pal.panel, pillLine: pal.line }
    : { title: 'FFFFFF', text: 'FFFFFF', soft: hex(mix(p.accent, '#ffffff', 0.75)), eyebrow: hex(mix(p.accent, '#ffffff', 0.6)), pill: 'FFFFFF', pillLine: 'FFFFFF' };
  // The dark theme's headings are set light, as in the HTML deck.
  const strong = !dark;
  const { heading, body } = pptxFonts(options.fonts, theme, options.fontMode);
  const nf = new Intl.NumberFormat(localeOf(review.language));

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5 in
  pptx.title = review.title;
  if (coverName(review)) pptx.company = coverName(review);
  pptx.theme = { headFontFace: heading, bodyFontFace: body };

  // The deck's type scale in points (1 pt is 2 px at 1920 x 1080), its margins and the room for content.
  // Labels in capitals are 12 pt; no text a reader has to read is under 14 pt.
  const SIZE = { display: 54, title: 32, body: 18, text: 14, label: 12 };
  const H = 7.5;
  const X = 1.07;
  const TOP = 0.68;
  const BOTTOM = H - 0.7;
  const GAP = 0.45;
  const CW = 13.33 - 2 * X;
  const coverBackground = `data:image/png;base64,${(await sharp(Buffer.from(coverSvg(p, theme))).png().toBuffer()).toString('base64')}`;

  const icons = new Map<string, Promise<string>>();
  /** An icon as a picture in one color: the HTML deck's line icons, drawn by sharp. */
  const icon = (paths: string, color: string, stroke = 1.75) => {
    const key = `${color}|${stroke}|${paths}`;
    if (!icons.has(key)) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="128" height="128" fill="none" stroke="#${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
      icons.set(key, sharp(Buffer.from(svg)).png().toBuffer().then((b) => `data:image/png;base64,${b.toString('base64')}`));
    }
    return icons.get(key)!;
  };
  const themeIcon = (key: string, color = pal.accent) => icon((ICONS[key] ?? ICONS.other!).paths, color);
  const toneOf = (point: Point) => {
    const tone = typeof point === 'string' ? undefined : point.tone;
    if (tone === 'good') return pal.good;
    if (tone === 'bad') return pal.bad;
    if (tone && /^#[0-9a-fA-F]{6}$/.test(tone)) return hex(tone);
    if (tone && /^#[0-9a-fA-F]{3}$/.test(tone)) return hex(tone.replace(/^#(.)(.)(.)$/, '$1$1$2$2$3$3'));
    return pal.accent;
  };
  const pointIcon = (point: Point) => (typeof point !== 'string' && ICONS[point.icon] ? icon(ICONS[point.icon]!.paths, toneOf(point)) : null);

  const newSlide = (notes?: string | null) => {
    const s = pptx.addSlide();
    s.background = { color: pal.bg };
    if (notes) s.addNotes(notes);
    return s;
  };
  const coverSlide = (notes?: string | null) => {
    const s = newSlide(notes);
    s.background = { data: coverBackground };
    return s;
  };
  const eyebrow = (s: Slide, text: string, y: number, color = pal.accent, x = X, w = CW) =>
    s.addText(text.toUpperCase(), { x, y, w, h: 0.3, fontFace: body, fontSize: SIZE.label, bold: true, color, charSpacing: 3, valign: 'top', margin: 0 });
  /** A pill beside a label: an optional icon and a short text. */
  const pill = async (s: Slide, x: number, y: number, text: string, opts: { icon?: string; color?: string; line?: string; fill?: string } = {}) => {
    const w = textWidth(text, SIZE.label, 0.55) + (opts.icon ? 0.62 : 0.4);
    s.addShape('roundRect', { x, y, w, h: 0.32, rectRadius: 0.16, fill: opts.fill ? { color: opts.fill } : { type: 'none' }, line: { color: opts.line ?? pal.line, width: 1 } });
    if (opts.icon) s.addImage({ data: opts.icon, x: x + 0.14, y: y + 0.07, w: 0.18, h: 0.18 });
    s.addText(text, { x: x + (opts.icon ? 0.4 : 0.2), y, w: w - (opts.icon ? 0.5 : 0.4), h: 0.32, fontFace: body, fontSize: SIZE.label, bold: true, color: opts.color ?? pal.soft, valign: 'middle', margin: 0 });
    return w;
  };
  /** The label and title at the top of a slide; returns where the content starts, right under the title. */
  const head = async (s: Slide, label: string, title: string, chip?: { text: string; icon?: string }) => {
    eyebrow(s, label, TOP);
    if (chip) await pill(s, X + textWidth(label.toUpperCase(), SIZE.label, CAPS_EM, 3) + 0.2, TOP - 0.07, chip.text, { icon: chip.icon });
    const w = Math.min(CW, 10.5);
    const h = textHeight(title, SIZE.title, w, HEAD_EM, 1.15);
    s.addText(title, { x: X, y: TOP + 0.42, w, h, fontFace: heading, fontSize: SIZE.title, bold: strong, color: pal.ink, valign: 'top', margin: 0, lineSpacingMultiple: 0.95 });
    return TOP + 0.42 + h + GAP;
  };
  /** Where content of this height starts: right under the title when it fills the room, a little lower when it is short. */
  const settle = (top: number, h: number) => top + Math.min(1.1, Math.max(0, (BOTTOM - top - h) * 0.25));
  /** A thin line between rows. */
  const divider = (s: Slide, x: number, y: number, w: number) => s.addShape('line', { x, y, w, h: 0, line: { color: pal.line, width: 1 } });
  /** The label's top, so a 12 pt label sits on the baseline of a line of text at `pt` beside it. */
  const baseline = (pt: number) => ((pt - SIZE.label) * 0.9) / INCH;
  /** A screenshot with a visible edge: a thin border and a soft shadow, as in the HTML deck. */
  const framed = (s: Slide, pic: Placed, alt: string, phone = false) => {
    const box = shownBox(pic);
    s.addShape('rect', { ...box, fill: { color: 'FFFFFF' }, line: { color: pal.line, width: 0.75 }, shadow: { type: 'outer', color: '0F172A', opacity: dark ? 0.5 : 0.22, blur: 18, offset: 6, angle: 90 } });
    s.addImage({ ...pic, altText: alt });
    s.addShape('rect', { ...box, fill: { type: 'none' }, line: { color: phone ? pal.ink : pal.line, width: phone ? 5 : 1 } });
    return box;
  };
  /** The logo on a white plate, as on the HTML deck's cover: a logo is made for a white page. */
  const logoPlate = async (s: Slide) => {
    if (!options.logo) return;
    const box = await logoBox(options.logo, 1.9, 0.5);
    s.addShape('roundRect', { x: X, y: TOP, w: box.w + 0.36, h: box.h + 0.24, rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { type: 'none' } });
    s.addImage({ data: options.logo, x: X + 0.18, y: TOP + 0.12, ...box });
  };
  /** Rows of text with a line between them, each with an optional label to its left and a smaller line under it. */
  interface Row {
    tag?: { text: string; color: string };
    text: string;
    sub?: string;
  }
  const rowHeight = (r: Row, w: number) => textHeight(r.text, SIZE.body, w) + (r.sub ? 0.06 + textHeight(r.sub, SIZE.text, w) : 0) + 0.36;
  const rows = (s: Slide, items: Row[], x: number, y: number, w: number, tagW = 0) => {
    for (const [i, r] of items.entries()) {
      if (i) divider(s, x, y, w);
      const textW = w - tagW;
      const h = rowHeight(r, textW);
      if (r.tag) s.addText(r.tag.text.toUpperCase(), { x, y: y + 0.18 + baseline(SIZE.body), w: tagW - 0.15, h: 0.3, fontFace: body, fontSize: SIZE.label, bold: true, color: r.tag.color, charSpacing: 2, valign: 'top', margin: 0 });
      const textH = textHeight(r.text, SIZE.body, textW);
      s.addText(r.text, { x: x + tagW, y: y + 0.18, w: textW, h: textH, fontFace: body, fontSize: SIZE.body, color: pal.ink, valign: 'top', margin: 0 });
      if (r.sub) s.addText(r.sub, { x: x + tagW, y: y + 0.18 + textH + 0.06, w: textW, h: textHeight(r.sub, SIZE.text, textW), fontFace: body, fontSize: SIZE.text, color: pal.faint, valign: 'top', margin: 0 });
      y += h;
    }
    return y;
  };
  const rowsHeight = (items: Row[], w: number, tagW = 0) => items.reduce((n, r) => n + rowHeight(r, w - tagW), 0);

  for (const plan of planDeck(review, options.deck)) {
    switch (plan.kind) {
      case 'cover': {
        const s = coverSlide();
        const deck = options.deck ?? defaultDeck();
        const choice = coverChoice(review, deck.cover.picture, options.coverLogo ?? options.logo ?? null);
        if (choice.kind === 'picture') {
          const pic = place(choice.image, { x: 7.0, y: 1.25, w: 6.33, h: 5.0 }, 'cover');
          const box = shownBox(pic);
          s.addShape('rect', { ...box, fill: { color: 'FFFFFF' }, line: { type: 'none' }, shadow: { type: 'outer', color: '000000', opacity: 0.45, blur: 30, offset: 10, angle: 90 } });
          s.addImage(pic);
          s.addShape('rect', { ...box, fill: { type: 'none' }, line: { color: 'FFFFFF', width: 1, transparency: 80 } });
        }
        if (choice.kind === 'logo') {
          // The logo, large and whole on a white plate, with the word under it.
          const word = coverTitle(review, deck.cover.title);
          const plate = { x: 7.75, y: word ? 1.55 : 1.9, w: 4.6, h: 3.1 };
          s.addShape('roundRect', { ...plate, rectRadius: 0.3, fill: { color: 'FFFFFF' }, line: { type: 'none' }, shadow: { type: 'outer', color: '000000', opacity: 0.4, blur: 30, offset: 10, angle: 90 } });
          const logo = place(choice.image, { x: plate.x + 0.5, y: plate.y + 0.45, w: plate.w - 1, h: plate.h - 0.9 }, 'fit');
          s.addImage(moved(logo, 0, (plate.h - 0.9 - logo.h) / 2));
          if (word) s.addText(word, { x: 7.0, y: plate.y + plate.h + 0.35, w: 6.1, h: 0.7, fontFace: heading, fontSize: SIZE.title, bold: strong, color: cover.text, align: 'center', margin: 0 });
        }
        await logoPlate(s);
        const hero = choice.kind !== 'none';
        const name = coverName(review);
        const w = hero ? 5.6 : 9.8;
        const pt = hero ? 44 : 60;
        const titleH = textHeight(review.title, pt, w, HEAD_EM, 1.1);
        const goalW = options.goal ? Math.min(hero ? 5.6 : 9.8, textWidth(t.goalLabel.toUpperCase(), SIZE.label, CAPS_EM, 2) + textWidth(options.goal, SIZE.text) + 0.75) : 0;
        const goalH = options.goal ? Math.max(0.42, textHeight(options.goal, SIZE.text, goalW - 0.4 - textWidth(t.goalLabel.toUpperCase(), SIZE.label, CAPS_EM, 2)) + 0.18) : 0;
        const blockH = (name ? 0.5 : 0) + titleH + 0.2 + 0.4 + (options.goal ? 0.4 + goalH : 0);
        let y = Math.max(1.7, (H - blockH) / 2 + 0.15);
        if (name) {
          eyebrow(s, name, y, cover.eyebrow, X, w);
          y += 0.5;
        }
        s.addText(review.title, { x: X, y, w, h: titleH, fontFace: heading, fontSize: pt, bold: strong, color: cover.title, valign: 'top', margin: 0, lineSpacingMultiple: 0.92 });
        y += titleH + 0.2;
        s.addText(review.period, { x: X, y, w, h: 0.4, fontFace: body, fontSize: SIZE.body, color: cover.soft, valign: 'top', margin: 0 });
        y += 0.4 + 0.4;
        if (options.goal) {
          s.addShape('roundRect', { x: X, y, w: goalW, h: goalH, rectRadius: Math.min(0.21, goalH / 2), fill: { color: cover.pill, transparency: dark ? 0 : 88 }, line: { color: cover.pillLine, width: 1, transparency: dark ? 0 : 70 } });
          s.addText(
            [
              { text: t.goalLabel.toUpperCase(), options: { fontSize: SIZE.label, bold: true, charSpacing: 2, color: cover.eyebrow } },
              { text: `   ${options.goal}`, options: { fontSize: SIZE.text, color: cover.title } },
            ],
            { x: X + 0.2, y, w: goalW - 0.4, h: goalH, fontFace: body, valign: 'middle', margin: 0 },
          );
        }
        break;
      }
      case 'headline': {
        const s = newSlide(review.summaryNotes);
        const w = 10.8;
        const headline = review.headline ?? '';
        const h = textHeight(headline, SIZE.display, w, HEAD_EM, 1.1);
        // The themes as a row of icons and names, wrapped when they don't fit on one line.
        const items = review.themes.map((th) => ({ th, w: 0.46 + textWidth(th.title, SIZE.text, 0.48) }));
        let mapLines = 1;
        for (let x = 0, i = 0; i < items.length; i++) {
          if (x && x + items[i]!.w > CW) {
            mapLines++;
            x = 0;
          }
          x += items[i]!.w + 0.4;
        }
        const mapH = mapLines * 0.45;
        let y = Math.max(TOP, (H - (0.5 + h + 0.5 + mapH)) / 2);
        eyebrow(s, t.summaryTitle, y);
        const released = releasedText(review.released, t);
        if (released) await pill(s, X + textWidth(t.summaryTitle.toUpperCase(), SIZE.label, CAPS_EM, 3) + 0.2, y - 0.07, released, { color: pal.accent, line: pal.accent });
        y += 0.5;
        s.addText(headline, { x: X, y, w, h, fontFace: heading, fontSize: SIZE.display, bold: strong, color: pal.ink, valign: 'top', margin: 0, lineSpacingMultiple: 0.92 });
        y += h + 0.5;
        let x = 0;
        for (const { th, w: itemW } of items) {
          if (x && x + itemW > CW) {
            x = 0;
            y += 0.45;
          }
          s.addImage({ data: await themeIcon(th.icon), x: X + x, y: y + 0.02, w: 0.26, h: 0.26 });
          s.addText(th.title, { x: X + x + 0.36, y, w: itemW - 0.36, h: 0.3, fontFace: body, fontSize: SIZE.text, bold: true, color: pal.soft, valign: 'middle', margin: 0, wrap: false });
          x += itemW + 0.4;
        }
        break;
      }
      case 'answered': {
        const s = newSlide();
        const top = await head(s, t.answeredLabel, t.answeredTitle);
        const w = 9.5;
        const items = review.answered!.map((a) => ({ a, h: textHeight(`“${a.ask}”`, SIZE.text, w - 0.3) + 0.08 + textHeight(a.did, SIZE.body, w - 0.3) }));
        let y = settle(top, items.reduce((n, x) => n + x.h + 0.4, -0.4));
        for (const { a, h } of items) {
          // A bar in the accent beside each request, as in the HTML deck.
          s.addShape('line', { x: X, y, w: 0, h, line: { color: pal.accent, width: 2.25 } });
          const askH = textHeight(`“${a.ask}”`, SIZE.text, w - 0.3);
          s.addText(`“${a.ask}”`, { x: X + 0.3, y, w: w - 0.3, h: askH, fontFace: body, fontSize: SIZE.text, italic: true, color: pal.faint, valign: 'top', margin: 0 });
          s.addText(a.did, { x: X + 0.3, y: y + askH + 0.08, w: w - 0.3, h: h - askH - 0.08, fontFace: body, fontSize: SIZE.body, color: pal.ink, valign: 'top', margin: 0 });
          y += h + 0.4;
        }
        break;
      }
      case 'lastTime': {
        const said = review.lastTime!;
        const s = newSlide();
        const top = await head(s, t.lastTimeLabel, fill(t.lastTimeTitle, { n: said.items.filter((m) => m.done).length, total: said.items.length }));
        const items: Row[] = said.items.map((m) => {
          const isMoved = !m.done && !!m.moved?.length;
          return { tag: { text: m.done ? t.statusDone : isMoved ? t.statusMoved : t.statusOpen, color: m.done ? pal.good : isMoved ? pal.accent : pal.faint }, text: m.text, ...(m.moved?.length ? { sub: m.moved.join(' · ') } : {}) };
        });
        const w = Math.min(CW, 10.3);
        rows(s, items, X, settle(top, rowsHeight(items, w, 1.8)), w, 1.8);
        break;
      }
      case 'theme': {
        const th = review.themes[plan.index]!;
        const s = newSlide(th.notes);
        const value = th.value ? { text: String(t[`value_${th.value}` as keyof Labels] ?? th.value), icon: await icon(VALUE_ICONS[th.value] ?? ICONS.other!.paths, pal.soft) } : undefined;
        const top = await head(s, th.title, th.effect ?? th.title, value);
        const pic = th.screen;
        const room = BOTTOM - top;
        if (!pic || plan.layout === 'icon' || plan.layout === 'text') {
          // No picture: the theme's icon on a tile, then the points side by side, each under an accent line.
          const n = Math.max(1, th.points.length);
          const w = Math.min(5.5, (CW - 0.45 * (n - 1)) / n);
          const few = n <= 2;
          const pt = few ? SIZE.title - 4 : SIZE.body;
          const withIcons = th.points.some((x) => typeof x !== 'string');
          const tile = plan.layout === 'icon' && !th.points.every((x) => typeof x !== 'string');
          const pointsH = Math.max(...th.points.map((x) => textHeight(pointText(x), pt, w))) + 0.3 + (withIcons ? 0.6 : 0);
          let y = settle(top, (tile ? 1.2 + GAP : 0) + pointsH);
          if (tile) {
            s.addShape('roundRect', { x: X, y, w: 1.2, h: 1.2, rectRadius: 0.32, fill: { color: pal.accentSoft }, line: { color: hex(mix(p.accent, dark ? '#0a0a0d' : '#ffffff', 0.82)), width: 1 } });
            s.addImage({ data: await themeIcon(th.icon), x: X + 0.31, y: y + 0.31, w: 0.58, h: 0.58 });
            y += 1.2 + GAP;
          }
          for (const [i, point] of th.points.entries()) {
            const x = X + i * (w + 0.45);
            let py = y;
            const ic = pointIcon(point);
            if (ic) s.addImage({ data: await ic, x, y: py, w: 0.4, h: 0.4 });
            if (withIcons) py += 0.6;
            s.addShape('line', { x, y: py, w, h: 0, line: { color: pal.accent, width: 2.25 } });
            const text = pointText(point);
            // One or two points have room for title size, lighter than the title.
            s.addText(text, { x, y: py + 0.25, w, h: textHeight(text, pt, w), fontFace: body, fontSize: pt, color: few ? pal.soft : pal.ink, valign: 'top', margin: 0 });
          }
        } else if (plan.layout === 'full') {
          // The picture across the slide, the points in a row under it.
          const n = Math.max(1, th.points.length);
          const w = (CW - 0.4 * (n - 1)) / n;
          const withIcons = th.points.some((x) => typeof x !== 'string');
          const pointsH = Math.max(...th.points.map((x) => textHeight(pointText(x), SIZE.text, w)), 0) + (withIcons ? 0.45 : 0);
          // Whole when it stays wide enough to read at the room's height; else its top fills the width.
          const box = { x: X, y: top, w: CW, h: room - pointsH - 0.4 };
          const size = imageSize(pic.image);
          const placed = place(pic.image, box, size && (box.h * size.w) / size.h >= MIN_WHOLE * CW ? 'fit' : 'cover');
          const shown = shownBox(placed);
          // A strip keeps its points right under it, and the pair sits in the room.
          const dy = Math.max(0, (room - shown.h - 0.4 - pointsH) * 0.35);
          framed(s, moved(placed, 0, dy), altOf(pic.name, pic.about));
          const y = top + dy + shown.h + 0.4;
          for (const [i, point] of th.points.entries()) {
            const x = X + i * (w + 0.4);
            const ic = pointIcon(point);
            if (ic) s.addImage({ data: await ic, x, y, w: 0.3, h: 0.3 });
            s.addText(pointText(point), { x, y: y + (withIcons ? 0.45 : 0), w, h: pointsH, fontFace: body, fontSize: SIZE.text, color: pal.soft, valign: 'top', margin: 0 });
          }
        } else {
          // Beside the picture: the points on one side, the picture on the other, both centered in the room.
          const phone = plan.layout === 'phone';
          const textW = phone ? 6.6 : 4.5;
          const picW = CW - textW - 0.5;
          const [tx, px] = plan.flip ? [X + picW + 0.5, X] : [X, X + textW + 0.5];
          const image = phone ? pic.image : await trimmed(pic.image);
          const size = imageSize(image);
          // Shown whole when that keeps it readable (a wide picture, or a panel not much taller than wide); else its top fills the frame.
          const whole = phone || (!!size && Math.min(1, (room * size.w) / size.h / picW) >= MIN_WHOLE);
          const placed = place(image, { x: px, y: top, w: picW, h: room }, whole ? 'fit' : 'cover');
          const shown = shownBox(placed);
          const dy = Math.max(0, (room - shown.h) / 2);
          framed(s, moved(placed, 0, dy), altOf(pic.name, pic.about), phone);
          const items = th.points.map((point) => ({ point, h: textHeight(pointText(point), SIZE.body, textW - (typeof point === 'string' ? 0 : 0.5)) }));
          const pointsH = items.reduce((n, x) => n + x.h + 0.3, -0.3);
          let y = top + Math.max(0, Math.min(dy + (shown.h - pointsH) / 2, room - pointsH));
          for (const { point, h } of items) {
            const ic = pointIcon(point);
            if (ic) s.addImage({ data: await ic, x: tx, y: y + 0.02, w: 0.3, h: 0.3 });
            const indent = typeof point === 'string' ? 0 : 0.5;
            s.addText(pointText(point), { x: tx + indent, y, w: textW - indent, h, fontFace: body, fontSize: SIZE.body, color: pal.ink, valign: 'top', margin: 0 });
            y += h + 0.3;
          }
        }
        break;
      }
      case 'cards': {
        const themes = plan.indexes.map((i) => review.themes[i]!);
        const s = newSlide(themes.map((th) => [th.title, ...th.points.map(pointText)].join(': ')).join('\n'));
        const top = await head(s, t.moreLabel, t.moreTitle);
        const perRow = Math.min(3, themes.length);
        const rowsN = Math.ceil(themes.length / perRow);
        const w = (CW - 0.3 * (perRow - 1)) / perRow;
        const inner = w - 0.7;
        // Every card as tall as the fullest one, and the cards as a block in the room.
        const cardH = Math.min((BOTTOM - top - 0.3 * (rowsN - 1)) / rowsN, Math.max(...themes.map((th) => 1.1 + textHeight(th.title, SIZE.body, inner, HEAD_EM) + (th.effect ? 0.15 + textHeight(th.effect, SIZE.text, inner) : 0))) + 0.35);
        const y0 = settle(top, rowsN * cardH + 0.3 * (rowsN - 1));
        for (const [i, th] of themes.entries()) {
          const x = X + (i % perRow) * (w + 0.3);
          const y = y0 + Math.floor(i / perRow) * (cardH + 0.3);
          s.addShape('roundRect', { x, y, w, h: cardH, fill: { color: pal.panel }, line: { color: pal.line }, rectRadius: 0.15 });
          s.addShape('roundRect', { x: x + 0.35, y: y + 0.35, w: 0.56, h: 0.56, rectRadius: 0.15, fill: { color: pal.accentSoft }, line: { type: 'none' } });
          s.addImage({ data: await themeIcon(th.icon), x: x + 0.48, y: y + 0.48, w: 0.3, h: 0.3 });
          const titleH = textHeight(th.title, SIZE.body, inner, HEAD_EM);
          s.addText(th.title, { x: x + 0.35, y: y + 1.1, w: inner, h: titleH, fontFace: heading, fontSize: SIZE.body, bold: strong, color: pal.ink, valign: 'top', margin: 0 });
          if (th.effect) s.addText(th.effect, { x: x + 0.35, y: y + 1.25 + titleH, w: inner, h: Math.max(0.3, cardH - 1.5 - titleH), fontFace: body, fontSize: SIZE.text, color: pal.soft, valign: 'top', margin: 0 });
        }
        break;
      }
      case 'screen': {
        const sc = review.screens[plan.index]!;
        const s = newSlide();
        const top = await head(s, sc.name, sc.caption ?? sc.name);
        const room = BOTTOM - top;
        // The pair takes the slide's width, side by side; pictures much wider than tall are stacked, each the full width.
        const size = imageSize(sc.after);
        const stack = sc.device !== 'phone' && !!size && size.w / size.h >= STACK;
        const w = stack ? CW : (CW - 0.4) / 2;
        const boxH = stack ? (room - 0.3) / 2 - 0.45 : room - 0.45;
        for (const [i, side] of (['before', 'after'] as const).entries()) {
          const x = stack ? X : X + i * (w + 0.4);
          const y = stack ? top + i * (boxH + 0.75) : top;
          s.addText((side === 'before' ? t.before : t.after).toUpperCase(), { x, y, w, h: 0.3, fontFace: body, fontSize: SIZE.label, bold: true, color: side === 'after' ? pal.good : pal.faint, charSpacing: 3, valign: 'top', margin: 0 });
          const pic = place(sc[side], { x, y: y + 0.45, w, h: boxH }, sc.device === 'phone' || stack ? 'fit' : 'cover');
          framed(s, pic, altOf(`${side === 'before' ? t.before : t.after}: ${sc.name}`, side === 'after' ? sc.about : undefined), sc.device === 'phone');
          // The change, framed on the after picture where it falls inside what is shown.
          const f = side === 'after' ? sc.focus : undefined;
          const shown = shownBox(pic).h;
          // A phone picture is shown whole, so the frame lands on the change there too.
          if (f && (f.y + f.h) * pic.h <= shown) {
            s.addShape('roundRect', { x: pic.x + f.x * pic.w, y: pic.y + f.y * pic.h, w: f.w * pic.w, h: f.h * pic.h, fill: { type: 'none' }, line: { color: pal.accent, width: 2.25 }, rectRadius: 0.06 });
          }
        }
        break;
      }
      case 'audience': {
        // A column per group of the audience: its name in the accent under a line in the accent, its lines below with a line between them.
        const s = newSlide();
        const top = await head(s, t.audienceLabel, t.audienceTitle);
        const groups = review.forAudience!;
        const gap = 0.45;
        const w = (CW - gap * (groups.length - 1)) / groups.length;
        const items = groups.map((g) => g.lines.map((text) => ({ text })));
        const h = 0.75 + Math.max(...items.map((x) => rowsHeight(x, w)));
        const y = settle(top, h);
        for (const [i, g] of groups.entries()) {
          const x = X + i * (w + gap);
          s.addShape('line', { x, y, w, h: 0, line: { color: pal.accent, width: 2.25 } });
          s.addText(groupName(g.group), { x, y: y + 0.22, w, h: 0.4, fontFace: heading, fontSize: SIZE.body, bold: strong, color: pal.accent, valign: 'top', margin: 0 });
          rows(s, items[i]!, x, y + 0.62, w);
        }
        break;
      }
      case 'also': {
        // Two columns in body text, or three when there are many lines, read row by row, each under a thin line.
        const s = newSlide();
        const top = await head(s, t.alsoLabel, t.alsoTitle);
        const roomy = plan.lines.length <= ALSO_ROOMY;
        const cols = roomy ? 2 : 3;
        const pt = roomy ? SIZE.body : SIZE.text;
        const gap = 0.45;
        const w = (CW - gap * (cols - 1)) / cols;
        const rowHs: number[] = [];
        for (let at = 0; at < plan.lines.length; at += cols) rowHs.push(Math.max(...plan.lines.slice(at, at + cols).map((x) => textHeight(x, pt, w))) + 0.36);
        let y = settle(top, rowHs.reduce((a, b) => a + b, 0));
        for (const [r, rowH] of rowHs.entries()) {
          for (const [c, text] of plan.lines.slice(r * cols, r * cols + cols).entries()) {
            const x = X + c * (w + gap);
            divider(s, x, y, w);
            s.addText(text, { x, y: y + 0.18, w, h: rowH - 0.3, fontFace: body, fontSize: pt, color: pal.ink, valign: 'top', margin: 0 });
          }
          y += rowH;
        }
        break;
      }
      case 'hood': {
        const s = newSlide();
        const top = await head(s, t.hoodLabel, t.hoodTitle);
        const kindOf = (x: (typeof review.underTheHood)[number]) => String(t[`kind_${x.kind}` as keyof Labels] ?? x.kind);
        // The label column is as wide as the longest label.
        const tagW = Math.min(3.2, Math.max(1.9, Math.max(...review.underTheHood.map((x) => textWidth(kindOf(x).toUpperCase(), SIZE.label, CAPS_EM, 2))) + 0.35));
        const items: Row[] = review.underTheHood.map((x) => ({ tag: { text: kindOf(x), color: pal.faint }, text: x.text }));
        const w = Math.min(CW, tagW + 8.5);
        rows(s, items, X, settle(top, rowsHeight(items, w, tagW)), w, tagW);
        break;
      }
      case 'roadmap': {
        const s = newSlide();
        if (plan.milestones.some((m) => m.stage)) {
          // Now and Next: two columns, each its label and its milestones with a line between them.
          const top = await head(s, t.roadmapLabel, t.roadmapPlanTitle);
          const w = 5.2;
          const columns = (['now', 'next'] as const).map((stage) => plan.milestones.filter((m) => m.stage === stage).map((m) => ({ text: m.text })));
          const y = settle(top, 0.5 + Math.max(...columns.map((c) => rowsHeight(c, w))));
          for (const [i, stage] of (['now', 'next'] as const).entries()) {
            if (!columns[i]!.length) continue;
            const x = X + i * (w + 0.6);
            eyebrow(s, stage === 'now' ? t.roadmapNow : t.roadmapNext, y, stage === 'now' ? pal.accent : pal.faint, x, w);
            rows(s, columns[i]!, x, y + 0.4, w);
          }
          break;
        }
        const reached = review.milestones.filter((m) => m.done).length;
        const count = fill(t.roadmapReached, { n: reached, total: review.milestones.length });
        const { moved: movedOnes, outside } = roadmapMoves(review);
        const small = { fontFace: body, fontSize: SIZE.text, color: pal.faint, valign: 'top' as const, margin: 0 };
        const outsideAt = (y: number) => {
          if (!outside.length) return y;
          const labelW = textWidth(t.roadmapOutside.toUpperCase(), SIZE.label, CAPS_EM, 2) + 0.3;
          s.addText(t.roadmapOutside.toUpperCase(), { x: X, y: y + baseline(SIZE.text), w: labelW, h: 0.3, fontFace: body, fontSize: SIZE.label, bold: true, color: pal.faint, charSpacing: 2, valign: 'top', margin: 0 });
          const h = textHeight(outside.join(' · '), SIZE.text, CW - labelW);
          s.addText(outside.join(' · '), { ...small, x: X + labelW, y, w: CW - labelW, h });
          return y + h + 0.3;
        };
        if (movedOnes.length) {
          // What the sprint moved: each milestone with the themes that moved it, then the rest and the count.
          const top = await head(s, t.roadmapLabel, t.roadmapMoved);
          const w = Math.min(CW - 0.5, 9.5);
          const items = movedOnes.map((x) => ({ x, h: textHeight(x.milestone.text, SIZE.body, w) + 0.06 + textHeight(x.themes.join(' · '), SIZE.text, w) + 0.32 }));
          const total = items.reduce((n, i) => n + i.h, 0) + 0.3 + (outside.length ? 0.55 : 0) + 0.3;
          let y = settle(top, total);
          const check = await icon('<path d="M20 6 9 17l-5-5"/>', 'FFFFFF', 3.5);
          for (const { x, h } of items) {
            const done = x.milestone.done;
            s.addShape('ellipse', { x: X, y: y + 0.04, w: 0.26, h: 0.26, fill: { color: done ? pal.good : pal.bg }, line: { color: done ? pal.good : pal.accent, width: 2 } });
            if (done) s.addImage({ data: check, x: X + 0.05, y: y + 0.09, w: 0.16, h: 0.16 });
            const textH = textHeight(x.milestone.text, SIZE.body, w);
            s.addText(x.milestone.text, { x: X + 0.5, y, w, h: textH, fontFace: body, fontSize: SIZE.body, color: pal.ink, valign: 'top', margin: 0 });
            s.addText(x.themes.join(' · '), { ...small, x: X + 0.5, y: y + textH + 0.06, w, h: textHeight(x.themes.join(' · '), SIZE.text, w) });
            y += h;
          }
          y = outsideAt(y + 0.3);
          s.addText(count, { ...small, x: X, y, w: CW, h: 0.3 });
          break;
        }
        const top = await head(s, t.roadmapLabel, count);
        const n = plan.milestones.length;
        const w = CW / n;
        const next = plan.milestones.findIndex((m) => !m.done);
        const textsH = Math.max(...plan.milestones.map((m) => textHeight(m.text, SIZE.text, w - 0.25)));
        const y = settle(top, 0.75 + textsH + (outside.length ? 0.9 : 0));
        const lineY = y + 0.15;
        s.addShape('line', { x: X, y: lineY, w: CW, h: 0, line: { color: pal.line, width: 1.5 } });
        for (const [i, m] of plan.milestones.entries()) {
          const x = X + i * w;
          const color = m.done || i === next ? pal.accent : pal.line;
          s.addShape('ellipse', { x, y: lineY - 0.12, w: 0.24, h: 0.24, fill: { color: m.done ? color : pal.bg }, line: { color, width: 2 } });
          if (i === next) s.addText(t.roadmapNext.toUpperCase(), { x, y: lineY + 0.32, w: w - 0.25, h: 0.3, fontFace: body, fontSize: SIZE.label, bold: true, color: pal.accent, charSpacing: 2, valign: 'top', margin: 0 });
          s.addText(m.text, { x, y: lineY + (i === next ? 0.67 : 0.32), w: w - 0.25, h: textsH, fontFace: body, fontSize: SIZE.text, color: m.done || i === next ? pal.ink : pal.faint, valign: 'top', margin: 0 });
        }
        outsideAt(lineY + 0.67 + textsH + 0.5);
        break;
      }
      case 'usage': {
        const s = newSlide();
        const top = await head(s, t.usageLabel, fill(t.usageTitle, { product: review.product }));
        const tiles = numbers(review);
        const w = (CW - 0.4 * (tiles.length - 1)) / tiles.length;
        const y = settle(top, 2.4);
        for (const [i, u] of tiles.entries()) {
          const x = X + i * (w + 0.4);
          s.addText(nf.format(u.value), { x, y, w, h: 1.0, fontFace: heading, fontSize: SIZE.display, bold: strong, color: pal.accent, valign: 'top', margin: 0 });
          const labelH = textHeight(u.label, SIZE.body, w);
          s.addText(u.label, { x, y: y + 1.1, w, h: labelH, fontFace: body, fontSize: SIZE.body, color: pal.ink, valign: 'top', margin: 0 });
          const c = change(u, localeOf(review.language));
          const before = u.previous ?? u.history?.at(-1);
          if (c && before !== undefined)
            s.addText(
              [
                { text: c.text, options: { bold: true, color: c.good ? pal.good : pal.bad } },
                { text: ` · ${t.previous}: ${nf.format(before)}`, options: { color: pal.faint } },
              ],
              { x, y: y + 1.2 + labelH, w, h: 0.3, fontFace: body, fontSize: SIZE.text, valign: 'top', margin: 0 },
            );
        }
        break;
      }
      case 'closing': {
        const s = coverSlide();
        await logoPlate(s);
        const w = 9.8;
        if (review.questions.length) {
          const titleH = textHeight(t.feedbackTitle, SIZE.title + 4, w, HEAD_EM, 1.15);
          const items = review.questions.map((q) => ({ q, h: textHeight(q, SIZE.body, w - 0.6) }));
          const listH = items.reduce((n, x) => n + x.h + 0.25, -0.25);
          let y = Math.max(1.7, (H - (0.5 + titleH + 0.45 + listH)) / 2 + 0.15);
          eyebrow(s, t.questions, y, cover.eyebrow);
          y += 0.5;
          s.addText(t.feedbackTitle, { x: X, y, w, h: titleH, fontFace: heading, fontSize: SIZE.title + 4, bold: strong, color: cover.text, valign: 'top', margin: 0 });
          y += titleH + 0.45;
          for (const [i, { q, h }] of items.entries()) {
            s.addText(String(i + 1), { x: X, y, w: 0.45, h: 0.35, fontFace: heading, fontSize: SIZE.body, bold: strong, color: cover.eyebrow, valign: 'top', margin: 0 });
            s.addText(q, { x: X + 0.6, y, w: w - 0.6, h, fontFace: body, fontSize: SIZE.body, color: cover.text, valign: 'top', margin: 0 });
            y += h + 0.25;
          }
        } else {
          const line = review.headline ?? review.title;
          const lineH = textHeight(line, SIZE.body, w);
          const y = (H - (1.0 + 0.3 + lineH)) / 2;
          s.addText(t.questions, { x: X, y, w: CW, h: 1.0, fontFace: heading, fontSize: SIZE.display, bold: strong, color: cover.text, valign: 'top', margin: 0 });
          s.addText(line, { x: X, y: y + 1.3, w, h: lineH, fontFace: body, fontSize: SIZE.body, color: cover.soft, valign: 'top', margin: 0 });
        }
        break;
      }
    }
  }

  const out = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer | Uint8Array;
  return Buffer.from(out);
}

/**
 * The cover's background, as the HTML deck draws it: in the light theme a gradient from the brand
 * color through its deep shade to the ink, in the dark theme a glow of the brand color on black;
 * both with the rings at the bottom right. 1920 x 1080, as one picture behind the text.
 */
function coverSvg(p: ReturnType<typeof palette>, theme: 'dark' | 'light'): string {
  // The rings: a circle 70% of the height across, centered off the bottom right, with two wide soft bands around it.
  const r = 378;
  const [cx, cy] = [1920 + 230 - r, 1080 + 194 - r];
  const ringColor = theme === 'dark' ? p.accent : '#ffffff';
  const [line, band1, band2] = theme === 'dark' ? [0.28, 0.035, 0.025] : [0.12, 0.03, 0.025];
  const rings = [
    `<circle cx="${cx}" cy="${cy}" r="${r + 145}" fill="none" stroke="${ringColor}" stroke-opacity="${band2}" stroke-width="97"/>`,
    `<circle cx="${cx}" cy="${cy}" r="${r + 48}" fill="none" stroke="${ringColor}" stroke-opacity="${band1}" stroke-width="97"/>`,
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${ringColor}" stroke-opacity="${line}" stroke-width="2"/>`,
  ].join('');
  const background =
    theme === 'dark'
      ? `<defs><radialGradient id="glow" cx=".75" cy="1.1" r=".8"><stop offset="0" stop-color="${p.accent}" stop-opacity=".2"/><stop offset=".6" stop-color="${p.accent}" stop-opacity="0"/></radialGradient><radialGradient id="warm" cx=".1" cy="0" r=".6"><stop offset="0" stop-color="#f4efe6" stop-opacity=".05"/><stop offset=".7" stop-color="#f4efe6" stop-opacity="0"/></radialGradient></defs><rect width="1920" height="1080" fill="#0a0a0d"/><rect width="1920" height="1080" fill="url(#glow)"/><rect width="1920" height="1080" fill="url(#warm)"/>`
      : `<defs><radialGradient id="g" cx="0" cy="0" r="1.2"><stop offset="0" stop-color="${p.accent}"/><stop offset=".45" stop-color="${p.accentDeep}"/><stop offset="1" stop-color="${p.ink}"/></radialGradient></defs><rect width="1920" height="1080" fill="url(#g)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">${background}${rings}</svg>`;
}

/** The logo's size within a box, in its own proportions: a square icon stays square. */
async function logoBox(dataUri: string, maxW: number, maxH: number): Promise<{ w: number; h: number }> {
  let ratio = maxW / maxH;
  try {
    const { width, height } = await sharp(bytesOf(dataUri)).metadata();
    if (width && height) ratio = width / height;
  } catch {}
  return ratio > maxW / maxH ? { w: maxW, h: maxW / ratio } : { w: maxH * ratio, h: maxH };
}

async function loadPptx(): Promise<PptxClass | null> {
  try {
    return ((await import('pptxgenjs' as string)) as { default: PptxClass }).default;
  } catch {
    return null;
  }
}

/** Whether a PowerPoint can be made here: pptxgenjs is an optional peer. */
export async function pptxAvailable(): Promise<boolean> {
  return (await loadPptx()) !== null;
}

/** A picture's alt text in PowerPoint: its name, then what it shows when the model looked at it. */
function altOf(name: string, about: string | undefined): string {
  return about ? `${name}: ${about}` : name;
}

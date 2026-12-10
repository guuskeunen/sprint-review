import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isTone, pointText, TONES, type Point, type Review } from '../types.ts';
import { fill, labelsFor, localeOf, releasedText, type Labels } from './i18n.ts';
import { palette } from './colors.ts';
import { buttonIcon, themeIcon, valueIcon } from './icons.ts';
import { imageSize } from './images.ts';
import { change, trendPoints } from './numbers.ts';
import { ALSO_ROOMY, STACK, coverChoice, coverName, coverTitle, groupName, fileName, isTall, isWide, numbers, planDeck, roadmapMoves } from './plan.ts';
import { defaultDeck, type DeckConfig } from '../config.ts';
import { fontFaceCss, type FontFace } from '../brand/fonts.ts';
import { script } from './deck-script.ts';
type PlannedSlide = ReturnType<typeof planDeck>[number];

const CSS = readFileSync(fileURLToPath(new URL('../../assets/deck.css', import.meta.url)), 'utf8');
const DARK_CSS = readFileSync(fileURLToPath(new URL('../../assets/deck-dark.css', import.meta.url)), 'utf8');

export interface RenderOptions {
  /** #rrggbb */
  color?: string | null;
  /** A data URI. */
  logo?: string | null;
  /** A data URI: the logo for deck.cover.picture logo (the brand logo when not given). */
  coverLogo?: string | null;
  labels?: Record<string, string>;
  goal?: string | null;
  /** light (default) or dark. */
  theme?: 'dark' | 'light';
  /** Font families as CSS would take them. Fonts must be installed where the deck is shown. */
  fonts?: { heading?: string | null; body?: string | null };
  /** Which slides show and how dense they are; the config's deck section. */
  deck?: DeckConfig;
  /** Font files inside the deck, so the brand fonts show on any laptop. */
  fontFaces?: FontFace[];
  /** A deck.pptx is written beside the deck: the deck opened from disk offers it under Download. */
  pptxBeside?: boolean;
}

/** A font name from a config or a .pptx, quoted, with the theme's own fonts behind it. Anything odd is dropped. */
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

function fontStack(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  // A fixed fallback: --font-body set to a stack that names var(--font-body) points at itself, and
  // the browser then drops it and shows its default serif.
  return clean ? `"${clean}", ${SANS}` : 'inherit';
}

/** A picture for an img src: only an image data URI passes (review.json can be edited by hand). */
/** A clip for a video src: only an mp4 or webm data URI passes. */
export const VIDEO_DATA_URI = /^data:video\/(mp4|webm);base64,[A-Za-z0-9+/=]+$/;
export const IMAGE_DATA_URI = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
/** A picture's alt text: its name, then what it shows when the model looked at it. */
function withAbout(name: string, about: string | undefined): string {
  return about ? `${name}: ${about}` : name;
}

/**
 * A before or after picture in a box with the after picture's shape, so both show the same size
 * and a frame around the change sits exactly on it at any size. A phone shows one screen around
 * the change; a full-page phone picture from an older review shows its top, without a frame.
 */
function shot(uri: string, alt: string, s: Review['screens'][number], frame: boolean): string {
  const img = `<img src="${picture(uri)}" alt="${esc(alt)}">`;
  const size = imageSize(s.after);
  if (!size || (s.device === 'phone' && size.h / size.w > PHONE_SCREEN * 1.05)) return img;
  const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;
  const f = frame && s.focus ? `<i class="focus" style="left: ${pct(s.focus.x)}; top: ${pct(s.focus.y)}; width: ${pct(s.focus.w)}; height: ${pct(s.focus.h)}"></i>` : '';
  // Zooming in (one press of →) scales the picture around the change's center, enough to fill most of the box.
  const zs = zoomScale(s);
  // Scaled around the change's center, then moved toward the middle, but never so far that an edge of the box shows empty.
  const shift = (c: number, k: number) => Math.min(c * (k - 1), Math.max((1 - c) * (1 - k), 0.5 - c));
  // A change wider than the zoomed view (a whole row on a phone) is shown from its start, where it begins.
  const cx = s.focus && zs ? s.focus.x + Math.min(s.focus.w, 0.9 / zs) / 2 : 0;
  const zoom =
    frame && s.focus && zs
      ? ` --zx: ${pct(cx)}; --zy: ${pct(s.focus.y + s.focus.h / 2)}; --zs: ${zs}; --tx: ${pct(shift(cx, zs))}; --ty: ${pct(shift(s.focus.y + s.focus.h / 2, zs))};`
      : '';
  return `<span class="shot" style="--r: ${Math.round((size.w / size.h) * 1000) / 1000};${zoom}">${img}${f}</span>`;
}
/** How far to zoom into the change: enough for it to fill most of the picture, at most 2.5 times. Null when it would hardly grow. */
function zoomScale(s: Review['screens'][number]): number | null {
  if (!s.focus) return null;
  const size = imageSize(s.after);
  if (s.device === 'phone' && (!size || size.h / size.w > PHONE_SCREEN * 1.05)) return null;
  // A phone is small on the slide: a change across the whole row still zooms, to the row's start.
  const width = s.device === 'phone' ? Math.min(s.focus.w, PHONE_ZOOM_WIDTH) : s.focus.w;
  const scale = Math.min(2.5, 0.85 / Math.max(width, s.focus.h));
  return scale >= 1.4 ? Math.round(scale * 100) / 100 : null;
}
/** An icon slide with this many points or fewer shows them at title size: there is room to read them from the back. */
const FEW_POINTS = 2;
/** A phone screen's height over its width. */
const PHONE_SCREEN = 844 / 390;
/** On a phone, the share of the screen's width a zoom keeps in view at least. */
const PHONE_ZOOM_WIDTH = 0.4;
const picture = (uri: unknown) => (typeof uri === 'string' && IMAGE_DATA_URI.test(uri) ? uri : '');

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * The deck: one self-contained HTML page. No outside fonts, scripts or images, so it opens
 * anywhere, works offline and keeps working. Pictures are data URIs. The model wrote none of this.
 */
export function renderDeck(review: Review, options: RenderOptions = {}): string {
  const t = labelsFor(review.language, options.labels);
  const org = coverName(review);
  const color = options.color && /^#[0-9a-fA-F]{6}$/.test(options.color) ? options.color : null;
  const dataImage = (uri: string | null | undefined) => (uri && /^data:image\/(png|jpeg|svg\+xml|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(uri) ? uri : null);
  const logo = dataImage(options.logo);
  const deckConfig = options.deck ?? defaultDeck();
  const goal = options.goal ?? null;
  const rise = (i: number) => (i ? ` style="--i: ${i}"` : '');
  const nf = new Intl.NumberFormat(localeOf(review.language));
  const head = (eyebrow: string, title: string, extra = '') => `<header class="head">
    <p class="eyebrow rise">${eyebrow}${extra}</p>
    <h2 class="rise"${rise(1)}>${esc(title)}</h2>
  </header>`;
  // A point with an icon shows it above its words, in its tone (a deck color or a hex color) or the accent.
  const point = (p: Point, i: number) => {
    if (typeof p === 'string') return `<li class="rise"${rise(i)}>${esc(p)}</li>`;
    const tone = p.tone && isTone(p.tone) ? ((TONES as readonly string[]).includes(p.tone) ? `var(--${p.tone})` : p.tone) : null;
    const style = [tone ? `--tone: ${tone}` : '', i ? `--i: ${i}` : ''].filter(Boolean).join('; ');
    return `<li class="rise with-icon"${style ? ` style="${style}"` : ''}><span class="point-icon">${themeIcon(p.icon)}</span>${esc(p.text)}</li>`;
  };
  const points = (items: Point[], from: number, extra = '', icons = true) => `<ul class="points${extra}">${items.map((p, j) => `\n      ${point(icons ? p : pointText(p), j + from)}`).join('')}
    </ul>`;
  const logoImg = logo ? `<img class="brand-logo plate" src="${logo}" alt="${esc(org)}">` : '';

  const slide = (p: PlannedSlide): string => {
    switch (p.kind) {
      case 'cover': {
        // The product on the cover: a screenshot, large, bleeding off the edge; or the logo, large, on the rings; or the rings alone.
        const choice = coverChoice(review, deckConfig.cover.picture, dataImage(options.coverLogo) ?? logo);
        const word = coverTitle(review, deckConfig.cover.title);
        const art =
          choice.kind === 'picture'
            ? `<img class="product rise" style="--i: 2" src="${picture(choice.image)}" alt="">`
            : `<div class="rings" aria-hidden="true"></div>${choice.kind === 'logo' ? `\n  <div class="cover-logo rise" style="--i: 2"><img src="${choice.image}" alt="${esc(word ?? org)}">${word ? `<span>${esc(word)}</span>` : ''}</div>` : ''}`;
        return `<section class="slide cover${choice.kind === 'none' ? '' : ' with-product'}" data-ref="cover">
  ${art}
  ${logoImg}
  ${org ? `<p class="eyebrow rise">${esc(org)}</p>` : ''}
  <h1 class="rise"${rise(1)}>${esc(review.title)}</h1>
  <p class="rise"${rise(2)}>${esc(review.period)}</p>
  ${goal ? `<p class="goal rise"${rise(3)}><b>${esc(t.goalLabel)}</b><span>${esc(goal)}</span></p>` : ''}
</section>`;
      }
      case 'headline': {
        const released = releasedText(review.released, t);
        return `<section class="slide statement" data-ref="headline">
  <p class="eyebrow rise">${esc(t.summaryTitle)}${released ? ` <span class="chip released">${esc(released)}</span>` : ''}</p>
  <h1 class="rise"${rise(1)}>${esc(review.headline ?? '')}</h1>
  <ul class="theme-map">${review.themes.map((th, i) => `\n    <li class="rise"${rise(i + 2)}>${themeIcon(th.icon)}<span>${esc(th.title)}</span></li>`).join('')}
  </ul>
  ${review.summaryNotes ? `<aside class="notes">${esc(review.summaryNotes)}</aside>` : ''}
</section>`;
      }
      case 'answered':
        return `<section class="slide" data-ref="answered">
  ${head(esc(t.answeredLabel), t.answeredTitle)}
  <ul class="answered">${review.answered!.map((a, i) => `\n    <li class="rise"${rise(i + 2)}><q>${esc(a.ask)}</q><span>${esc(a.did)}</span></li>`).join('')}
  </ul>
</section>`;
      case 'lastTime': {
        const said = review.lastTime!;
        const done = said.items.filter((m) => m.done).length;
        // Done, in progress with the themes that moved it, or not yet: a milestone takes several sprints.
        const item = (m: (typeof said.items)[number], i: number) => {
          const state = m.done ? 'done' : m.moved?.length ? 'moved' : '';
          const tag = m.done ? t.statusDone : m.moved?.length ? t.statusMoved : t.statusOpen;
          return `\n    <li class="rise${state ? ` ${state}` : ''}"${rise(i + 2)}><span class="tag">${esc(tag)}</span><span>${esc(m.text)}</span>${m.moved?.length ? `<small>${esc(m.moved.join(' · '))}</small>` : ''}</li>`;
        };
        return `<section class="slide" data-ref="lastTime">
  ${head(esc(t.lastTimeLabel), fill(t.lastTimeTitle, { n: done, total: said.items.length }))}
  <ul class="promises">${said.items.map(item).join('')}
  </ul>
</section>`;
      }
      case 'theme': {
        const th = review.themes[p.index]!;
        const chip = th.value ? ` <span class="chip">${valueIcon(th.value)}${esc(t[`value_${th.value}` as keyof Labels] ?? th.value)}</span>` : '';
        const alt = th.screen ? withAbout(p.layout === 'phone' ? fill(t.onPhone, { name: th.screen.name }) : th.screen.name, th.screen.about) : '';
        // A clip plays muted in a loop while its slide is open; the picture is its poster, and what prints.
        const media = !th.screen
          ? ''
          : th.screen.video && VIDEO_DATA_URI.test(th.screen.video)
            ? `<video src="${th.screen.video}" poster="${picture(th.screen.image)}" muted loop playsinline preload="auto" aria-label="${esc(alt)}"></video>`
            : `<img src="${picture(th.screen.image)}" alt="${esc(alt)}">`;
        const shot = th.screen ? `<figure class="screen ${p.layout === 'phone' ? 'phone ' : p.layout === 'split' && isTall(th.screen.image) ? 'tall ' : ''}rise"${rise(3)}>${media}</figure>` : '';
        const body =
          p.layout === 'icon' || p.layout === 'text'
            ? // Points that each have an icon take the theme icon's place; text shows no icons at all.
              `${p.layout === 'icon' && !th.points.every((x) => typeof x !== 'string') ? `<div class="tile rise"${rise(2)}>${themeIcon(th.icon)}</div>\n    ` : ''}${points(th.points, 3, th.points.length <= FEW_POINTS ? ' few' : '', p.layout === 'icon')}`
            : p.layout === 'full'
              ? `${shot}\n    ${points(th.points, 4)}`
              : `${points(th.points, 2)}\n    ${shot}`;
        // A strip (a row of cards) keeps its points right under it instead of at the foot of the slide.
        const strip = p.layout === 'full' && th.screen && isWide(th.screen.image) ? ' strip' : '';
        return `<section class="slide theme layout-${p.layout}${p.flip ? ' flip' : ''}${strip}" data-ref="theme-${p.index}">
  ${head(esc(th.title), th.effect ?? th.title, chip)}
  <div class="body">
    ${body}
  </div>
  ${th.notes ? `<aside class="notes">${esc(th.notes)}</aside>` : ''}
</section>`;
      }
      case 'cards': {
        const themes = p.indexes.map((i) => review.themes[i]!);
        // The points of a theme on a card go to the notes: the card has room for its message only.
        const notes = themes.map((th) => [th.title, ...th.points.map(pointText)].join(': ')).join('\n');
        return `<section class="slide" data-ref="cards">
  ${head(esc(t.moreLabel), t.moreTitle)}
  <div class="cards${themes.length === 2 ? ' two' : ''}">${themes
    .map(
      (th, i) => `
    <div class="card rise"${rise(i + 2)} data-ref="theme-${p.indexes[i]}">
      <span class="card-icon">${themeIcon(th.icon)}</span>
      <h3>${esc(th.title)}</h3>
      ${th.effect ? `<p>${esc(th.effect)}</p>` : ''}
    </div>`,
    )
    .join('')}
  </div>
  <aside class="notes">${esc(notes)}</aside>
</section>`;
      }
      case 'screen': {
        const s = review.screens[p.index]!;
        const steps = zoomScale(s) ? ' data-steps="1"' : '';
        // The pair takes the slide's width; a very wide picture (a strip) is larger with the pair stacked.
        const size = imageSize(s.after);
        // An older full-page phone picture shows its top, one phone screen tall.
        const ratio = Math.max(size ? Math.round((size.w / size.h) * 1000) / 1000 : 1.6, s.device === 'phone' ? Math.round(1000 / PHONE_SCREEN) / 1000 : 0);
        const stack = s.device !== 'phone' && ratio >= STACK ? ' stack' : '';
        return `<section class="slide" data-ref="screen-${p.index}"${steps}>
  ${head(esc(s.name), s.caption ?? s.name)}
  <div class="compare${s.device === 'phone' ? ' phone' : ''}${stack}" style="--r: ${ratio}"><div class="pair">
    <figure class="rise"${rise(2)}>
      <figcaption>${esc(t.before)}</figcaption>
      ${shot(s.before, fill(t.beforeAlt, { name: s.name }), s, false)}
    </figure>
    <figure class="after rise"${rise(3)}>
      <figcaption>${esc(t.after)}</figcaption>
      ${shot(s.after, withAbout(fill(t.afterAlt, { name: s.name }), s.about), s, true)}
    </figure>
  </div></div>
</section>`;
      }
      case 'audience': {
        // What changes per group of the audience: a column per group, its name above its lines.
        const groups = review.forAudience!;
        return `<section class="slide" data-ref="audience">
  ${head(esc(t.audienceLabel), t.audienceTitle)}
  <div class="audience${groups.length === 2 ? ' two' : ''}">${groups
    .map(
      (g, i) => `
    <div class="group rise"${rise(i + 2)}>
      <h3>${esc(groupName(g.group))}</h3>
      <ul>${g.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
    </div>`,
    )
    .join('')}
  </div>
</section>`;
      }
      case 'also':
        // Every other change a user notices: a compact list in columns, one line each, so the theme slides stay focused.
        return `<section class="slide also" data-ref="${p.part ? `also-${p.part}` : 'also'}">
  ${head(esc(t.alsoLabel), t.alsoTitle)}
  <ul class="also-list${p.lines.length > ALSO_ROOMY ? ' dense' : ''}">${p.lines.map((x, i) => `\n    <li class="rise"${rise(Math.min(i, 8) + 2)}>${esc(x)}</li>`).join('')}
  </ul>
</section>`;
      case 'hood':
        return `<section class="slide hood" data-ref="hood">
  ${head(esc(t.hoodLabel), t.hoodTitle)}
  <ul class="hood-list">${review.underTheHood.map((x, i) => `\n    <li class="rise"${rise(i + 2)}><span class="tag">${esc(t[`kind_${x.kind}` as keyof Labels] ?? x.kind)}</span><span>${esc(x.text)}</span></li>`).join('')}
  </ul>
</section>`;
      case 'roadmap': {
        if (p.milestones.some((m) => m.stage)) {
          // A Now / Next roadmap: two columns, no percentage, since such a roadmap counts nothing done.
          const column = (stage: 'now' | 'next', label: string, i0: number) => {
            const items = p.milestones.filter((m) => m.stage === stage);
            return items.length ? `<div class="stage ${stage} rise"${rise(i0)}><b>${esc(label)}</b><ul>${items.map((m) => `<li>${esc(m.text)}</li>`).join('')}</ul></div>` : '';
          };
          return `<section class="slide" data-ref="roadmap">
  ${head(esc(t.roadmapLabel), t.roadmapPlanTitle)}
  <div class="stages">${column('now', t.roadmapNow, 2)}${column('next', t.roadmapNext, 3)}</div>
</section>`;
        }
        const reached = review.milestones.filter((m) => m.done).length;
        const count = fill(t.roadmapReached, { n: reached, total: review.milestones.length });
        const { moved, outside } = roadmapMoves(review);
        // Themes outside the roadmap are named too, so a sprint that moved no milestone still shows its work.
        const outsideLine = outside.length ? `\n  <p class="outside rise"${rise(moved.length + 2)}><span class="tag">${esc(t.roadmapOutside)}</span><span>${esc(outside.join(' · '))}</span></p>` : '';
        if (moved.length) {
          // What the sprint moved: each milestone with the themes that moved it, then how far the roadmap is.
          return `<section class="slide" data-ref="roadmap">
  ${head(esc(t.roadmapLabel), t.roadmapMoved)}
  <ul class="moved">${moved.map((x, i) => `\n    <li class="rise ${x.milestone.done ? 'done' : ''}"${rise(i + 2)}><span>${esc(x.milestone.text)}</span><small>${esc(x.themes.join(' · '))}</small></li>`).join('')}
  </ul>${outsideLine}
  <p class="reached rise"${rise(moved.length + 3)}>${esc(count)}</p>
</section>`;
        }
        const next = p.milestones.findIndex((m) => !m.done);
        return `<section class="slide" data-ref="roadmap">
  ${head(esc(t.roadmapLabel), count)}
  <ol class="timeline" style="--n: ${p.milestones.length}">${p.milestones.map((m, i) => `\n    <li class="rise ${m.done ? 'done' : i === next ? 'next' : ''}"${rise(i + 2)}>${i === next ? `<b>${esc(t.roadmapNext)}</b>` : ''}<span>${esc(m.text)}</span></li>`).join('')}
  </ol>${outsideLine}
</section>`;
      }
      case 'usage': {
        const tiles = numbers(review);
        const delta = (u: (typeof tiles)[number]) => {
          const c = change(u, localeOf(review.language));
          const before = u.previous ?? u.history?.at(-1);
          const line = trendPoints(u);
          const svgLine = line
            ? `<svg class="trend" viewBox="0 0 120 30" aria-hidden="true"><polyline points="${line.map((p) => `${p.x},${p.y}`).join(' ')}"/><circle cx="${line.at(-1)!.x}" cy="${line.at(-1)!.y}" r="3"/></svg>`
            : '';
          return `${c && before !== undefined ? `<small class="${c.good ? 'good' : 'bad'}"><b>${esc(c.text)}</b> · ${esc(t.previous)}: ${nf.format(before)}</small>` : ''}${svgLine}`;
        };
        return `<section class="slide" data-ref="usage">
  ${head(esc(t.usageLabel), fill(t.usageTitle, { product: review.product }))}
  <div class="tiles${tiles.length === 1 ? ' one' : ''}">${tiles
    .map(
      (u, i) => `
    <div class="tile-number rise"${rise(i + 2)}>
      <b data-count="${u.value}">${nf.format(u.value)}</b>
      <p>${esc(u.label)}</p>
      ${delta(u)}
    </div>`,
    )
    .join('')}
  </div>
</section>`;
      }
      case 'closing':
        return review.questions.length
          ? `<section class="slide cover closing" data-ref="closing">
  <div class="rings" aria-hidden="true"></div>
  ${logoImg}
  <p class="eyebrow rise">${esc(t.questions)}</p>
  <h2 class="rise"${rise(1)}>${esc(t.feedbackTitle)}</h2>
  <ol class="questions">${review.questions.map((q, i) => `\n    <li class="rise"${rise(i + 2)}>${esc(q)}</li>`).join('')}
  </ol>
</section>`
          : `<section class="slide cover closing" data-ref="closing">
  <div class="rings" aria-hidden="true"></div>
  ${logoImg}
  <h1 class="rise">${esc(t.questions)}</h1>
  <p class="rise"${rise(1)}>${esc(review.headline ?? review.title)}</p>
</section>`;
    }
  };
  const slides = planDeck(review, deckConfig).map(slide);
  slides[0] = slides[0]!.replace(/class="slide cover/, 'class="slide active cover');

  const hasNotes = slides.some((x) => x.includes('<aside class="notes">'));
  const theme = options.theme === 'dark' ? 'dark' : 'light';
  // Every color comes from the brand color (or the theme's own accent), measured against the background.
  const p = palette(color ?? (theme === 'dark' ? '#d6b36a' : '#4f46e5'), theme);
  const scope = theme === 'dark' ? 'html[data-theme="dark"]' : ':root';
  const brandCss = `${scope} { --accent: ${p.accent}; --accent-deep: ${p.accentDeep}; --accent-soft: ${p.accentSoft}; --ink: ${p.ink}; --ink-soft: ${p.inkSoft}; --ink-faint: ${p.inkFaint}; --line: ${p.line}; --surface-soft: ${p.surfaceSoft};${theme === 'dark' ? ` --accent-glow: color-mix(in srgb, ${p.accent} 24%, transparent);` : ''} }`;
  const fontCss = [
    options.fonts?.heading ? `--font-heading: ${fontStack(options.fonts.heading)};` : '',
    options.fonts?.body ? `--font-body: ${fontStack(options.fonts.body)};` : '',
  ].join(' ').trim();
  const lang = localeOf(review.language);

  return `<!doctype html>
<html lang="${esc(lang)}" data-theme="${theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="sprint-review">
<title>${esc(review.title)}${org ? ` · ${esc(org)}` : ''}</title>
<meta name="description" content="${esc(review.period)}${org ? `, ${esc(org)}` : ''}">
<meta property="og:title" content="${esc(review.title)}${org ? ` · ${esc(org)}` : ''}">
<meta property="og:description" content="${esc(review.period)}">
<script>document.documentElement.classList.add('js')</script>
<style>
${fontFaceCss(options.fontFaces ?? [])}
${CSS}
${theme === 'dark' ? DARK_CSS : ''}
  ${brandCss}
  ${fontCss ? `html[data-theme] { ${fontCss} }` : ''}
  :root { --notes-label: "${t.notesLabel.replace(/["\\<>\r\n]/g, '')}"; }
</style>
</head>
<body>

${slides.join('\n\n')}

<div class="progress" aria-hidden="true"></div>
<div class="counter" aria-live="polite"></div>
<button class="edit-button" type="button" aria-label="${esc(t.edit)}" title="${esc(t.edit)}" hidden>${buttonIcon('edit')}</button>
<div class="edit-panel" role="dialog" hidden><p>${esc(t.editStart)}</p><code></code><button type="button">${esc(t.copy)}</button></div>
<button class="download-button" type="button" aria-haspopup="menu" aria-label="${esc(t.download)}" title="${esc(t.download)}" hidden>${buttonIcon('download')}</button>
<div class="download-menu" role="menu" data-file-name="${esc(fileName(review))}"${options.pptxBeside ? ' data-pptx-beside' : ''} hidden><button type="button" role="menuitem" data-get="pdf">${buttonIcon('pdf')}<span>${esc(t.downloadPdf)}</span></button><a role="menuitem" data-get="pptx" download hidden>${buttonIcon('pptx')}<span>${esc(t.downloadPptx)}</span></a><a role="menuitem" data-get="html" download>${buttonIcon('html')}<span>${esc(t.downloadHtml)}</span></a></div>
<div class="hint" aria-hidden="true"><kbd>←</kbd> <kbd>→</kbd> ${esc(t.hintBrowse)} · <kbd>F</kbd> ${esc(t.hintFullscreen)} · <kbd>P</kbd> ${esc(t.hintPresenter)}${hasNotes ? ` · <kbd>N</kbd> ${esc(t.hintNotes)}` : ''}</div>

<script>
${script(t, lang)}
</script>
</body>
</html>
`;
}


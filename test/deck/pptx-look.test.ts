import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { ConfigError, normalize } from '../../src/config.ts';
import { lineCount, pptxFonts, renderPptx, trimmed, type PptxOptions } from '../../src/deck/pptx.ts';
import { planDeck } from '../../src/deck/plan.ts';
import { readZip } from '../../src/brand/zip.ts';
import type { Review } from '../../src/types.ts';
import { sample } from '../helpers.ts';

/**
 * The PowerPoint looks like the HTML deck: the cover and closing on the brand background, fonts
 * every computer has, framed pictures that stay readable, content under its title, dividers,
 * the value chip and icons, and no text to read under 14 pt.
 */

const EMU = 914400;

/** Each slide's XML, by the kind of slide the plan gives it. */
async function slides(review: Review, options: PptxOptions = {}) {
  const entries = readZip(await renderPptx(review, options));
  const xml = (n: number) => entries.get(`ppt/slides/slide${n}.xml`)!().toString('utf8');
  const plan = planDeck(review, options.deck);
  return {
    entries,
    of: (kind: string, nth = 0) => xml(plan.map((p, i) => ({ p, i })).filter(({ p }) => p.kind === kind)[nth]!.i + 1),
    all: plan.map((_, i) => xml(i + 1)),
  };
}

/** A PNG as a data URI. */
async function png(svg: string): Promise<string> {
  return `data:image/png;base64,${(await sharp(Buffer.from(svg)).png().toBuffer()).toString('base64')}`;
}

/** The pictures on a slide, with their place and size in inches. */
function pictures(xml: string) {
  return [...xml.matchAll(/<p:pic>[\s\S]*?<a:off x="(\d+)" y="(\d+)"\/><a:ext cx="(\d+)" cy="(\d+)"\/>/g)].map((m) => ({ x: +m[1]! / EMU, y: +m[2]! / EMU, w: +m[3]! / EMU, h: +m[4]! / EMU }));
}

/** Each text box's top and its words, in order. */
function texts(xml: string) {
  return [...xml.matchAll(/<p:sp>[\s\S]*?<a:off x="\d+" y="(\d+)"\/>[\s\S]*?<\/p:sp>/g)].flatMap((m) => {
    const words = [...m[0].matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((t) => t[1]).join('');
    return words ? [{ y: +m[1]! / EMU, words }] : [];
  });
}

/** A review whose first theme has a desktop screenshot beside its points. */
async function withScreenshot(svg: string): Promise<Review> {
  const r = sample();
  r.themes[0]!.screen = { name: 'Rates', device: 'desktop', image: await png(svg) };
  return r;
}

test('a brand font that not every computer has becomes Arial, unless output.pptxFonts is brand', async () => {
  assert.deepEqual(pptxFonts({ heading: 'Space Grotesk', body: 'Inter' }, 'light'), { heading: 'Arial', body: 'Arial' });
  assert.deepEqual(pptxFonts({ heading: 'georgia', body: 'Verdana' }, 'light'), { heading: 'Georgia', body: 'Verdana' }, 'a font on every computer stays');
  assert.deepEqual(pptxFonts({}, 'dark'), { heading: 'Georgia', body: 'Arial' }, "the dark theme's own heading");
  assert.deepEqual(pptxFonts({ heading: 'Space Grotesk', body: 'Inter' }, 'light', 'brand'), { heading: 'Space Grotesk', body: 'Inter' });

  const theme = (s: Awaited<ReturnType<typeof slides>>) => s.entries.get('ppt/theme/theme1.xml')!().toString('utf8');
  const fonts = { heading: 'Space Grotesk', body: 'Inter' };
  assert.doesNotMatch(theme(await slides(sample(), { fonts })), /Space Grotesk|Inter/);
  assert.match(theme(await slides(sample(), { fonts, fontMode: 'brand' })), /Space Grotesk/);

  assert.equal(normalize({}, '/tmp').output.pptxFonts, 'safe');
  assert.equal(normalize({ output: { pptxFonts: 'brand' } }, '/tmp').output.pptxFonts, 'brand');
  assert.throws(() => normalize({ output: { pptxFonts: 'web' } }, '/tmp'), ConfigError);
});

test('the cover and the closing are on the brand background with light text, in both themes', async () => {
  for (const theme of ['light', 'dark'] as const) {
    const s = await slides(sample(), { theme, color: '#0e7c66', goal: 'Every customer on one page' });
    for (const kind of ['cover', 'closing']) {
      const xml = s.of(kind);
      assert.match(xml, /<p:bg><p:bgPr><a:blipFill/, `${theme} ${kind}: a background picture`);
      assert.doesNotMatch(xml, /<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/, `${theme} ${kind}: not plain white`);
    }
    if (theme === 'light') assert.match(s.of('cover'), /<a:srgbClr val="FFFFFF"\/>[\s\S]*?<a:t>Sprint review<\/a:t>/, 'a white title');
    assert.doesNotMatch(s.of('headline'), /<p:bg><p:bgPr><a:blipFill/, 'the other slides keep the plain background');
  }
});

test("the cover's date sits right under a one-line title", async () => {
  const s = await slides(sample());
  const all = texts(s.of('cover'));
  const title = all.find((x) => x.words === sample().title)!;
  const period = all.find((x) => x.words === sample().period)!;
  assert.ok(period.y - title.y < 1.3, `the date is ${(period.y - title.y).toFixed(2)} in under the title`);
});

test('a screenshot has a visible edge: a border and a soft shadow behind it', async () => {
  const s = await slides(await withScreenshot('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="#fff"/><rect x="40" y="40" width="1520" height="900" fill="#eef"/></svg>'));
  const xml = s.of('theme');
  assert.match(xml, /<a:outerShdw[\s\S]*?<p:pic>/, 'a shadow under the picture');
  assert.match(xml, /<p:pic>[\s\S]*?<\/p:pic>[\s\S]*?<p:sp>[\s\S]*?<a:noFill\/>[\s\S]*?<a:ln w="12700"/, 'a border over its edge');
});

test('a tall screenshot that is mostly blank page is trimmed and shown large enough to read', async () => {
  // A table at the top of a long, empty page.
  const rows = Array.from({ length: 12 }, (_, i) => `<rect x="20" y="${20 + i * 44}" width="660" height="36" fill="#cbd5e1"/>`).join('');
  const page = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="1800"><rect width="700" height="1800" fill="#fff"/>${rows}</svg>`;
  const shot = await png(page);
  const cut = await trimmed(shot);
  const meta = await sharp(Buffer.from(cut.split(',')[1]!, 'base64')).metadata();
  assert.ok(meta.height! < 600, `trimmed to the table: ${meta.width} x ${meta.height}`);

  const s = await slides(await withScreenshot(page));
  const pic = pictures(s.of('theme')).reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
  assert.ok(pic.w > 4, `shown ${pic.w.toFixed(1)} in wide, not shrunk to a sliver`);

  // A picture that is tall all the way down shows its top across the frame instead of whole and narrow.
  const long = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="2400">${Array.from({ length: 50 }, (_, i) => `<rect x="10" y="${10 + i * 47}" width="380" height="40" fill="#cbd5e1"/>`).join('')}</svg>`;
  const tall = pictures((await slides(await withScreenshot(long))).of('theme')).reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
  assert.ok(tall.w > 5, `its top across the frame: ${tall.w.toFixed(1)} in wide`);
});

test('the content starts under its title: a short title leaves no gap above the content', async () => {
  const short = sample();
  short.themes[0]!.effect = 'Rates in one place.';
  const long = sample();
  long.themes[0]!.effect = 'Sales sees the margin of every rate before quoting it, and the rates of every branch on one page, with the history of each change and who made it.';
  const firstPoint = async (r: Review) => texts((await slides(r)).of('theme')).find((x) => x.words === r.themes[0]!.points.map((p) => (typeof p === 'string' ? p : p.text))[0])!.y;
  assert.ok((await firstPoint(short)) < (await firstPoint(long)) - 0.4, 'the points move up under a one-line title');
});

test('dividers, the value chip, the release pill and icons are in the PowerPoint', async () => {
  const r = sample();
  r.released = ['v2.4.0'];
  r.lastTime = { until: '2026-11-02', items: [{ text: 'One customer page', done: true }, { text: 'Read tickets from a photo', done: true }, { text: 'Text when ready', done: false }] };
  const s = await slides(r);
  const theme = s.of('theme');
  assert.match(theme, /prstGeom prst="roundRect"[\s\S]*?<a:t>Better quality<\/a:t>/, 'the value in a pill');
  assert.ok(pictures(theme).length >= 2, 'the value icon and the theme icon');
  assert.match(s.of('headline'), /v2\.4\.0/, 'the release in a pill');
  assert.ok(pictures(s.of('headline')).length >= r.themes.length, 'an icon per theme');
  assert.ok(pictures(s.of('cards')).length >= 2, 'an icon per card');
  const lines = (xml: string) => (xml.match(/prstGeom prst="line"/g) ?? []).length;
  assert.ok(lines(s.of('lastTime')) >= 2, 'a line between the promises');
  assert.ok(lines(s.of('hood')) >= r.underTheHood.length - 1, 'a line between the rows under the hood');
});

test('no text to read is under 14 pt: only labels in capitals and pills are smaller', async () => {
  const r = sample();
  r.alsoShipped = Array.from({ length: 10 }, (_, i) => `Change number ${i + 1} that users notice`);
  r.released = ['v2.4.0'];
  const s = await slides(r, { goal: 'Every customer on one page' });
  const pills = new Set(['Better quality', 'Less manual work', 'Faster work', 'Less risk', 'Insight', 'v2.4.0']);
  for (const [n, xml] of s.all.entries()) {
    for (const m of xml.matchAll(/<a:rPr[^>]*sz="(\d+)"[^>]*>[\s\S]*?<a:t>([^<]*)<\/a:t>/g)) {
      const [size, text] = [Number(m[1]) / 100, m[2]!.trim()];
      if (size >= 14 || !text) continue;
      assert.ok(text === text.toUpperCase() || [...pills].some((p) => text.includes(p)), `slide ${n + 1}: "${text}" at ${size} pt`);
    }
  }
});

test('the text stays editable and the speaker notes are kept', async () => {
  const r = sample();
  const s = await slides(r);
  assert.ok(texts(s.of('theme')).some((x) => x.words === r.themes[0]!.effect), 'the title is a text box');
  const notes = [...s.entries.keys()].filter((k) => /notesSlide\d+\.xml$/.test(k)).map((k) => s.entries.get(k)!().toString('utf8')).join('');
  assert.ok(notes.includes(r.themes[0]!.notes!.slice(0, 30)));
});

test('a line count wraps at words, so the layout knows how tall a text is', () => {
  assert.equal(lineCount('Short', 18, 5), 1);
  assert.equal(lineCount('word '.repeat(60).trim(), 18, 5), 8, '40 letters a line at 18 pt in 5 in');
  assert.equal(lineCount('One\nTwo', 18, 5), 2);
});

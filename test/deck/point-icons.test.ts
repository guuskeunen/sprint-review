import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderDeck } from '../../src/deck/render.ts';
import { renderMarkdown } from '../../src/deck/markdown.ts';
import { renderPptx } from '../../src/deck/pptx.ts';
import { readZip } from '../../src/brand/zip.ts';
import { validReview } from '../../src/review/review.ts';
import { sample } from '../helpers.ts';

/** The sample review with its first theme's points: a plain one, one with an icon, one with an icon and a tone. */
function withIcons() {
  const r = sample();
  r.themes[0]!.points = [
    'A plain point, as before',
    { text: 'An action point from a call becomes a task for the caller', icon: 'clipboard-check' },
    { text: 'Vector reads skills from calls and notes', icon: 'sparkles', tone: '#7c3aed' },
  ];
  return r;
}

test('a point can carry an icon: the deck shows it above the point, in the accent color unless a tone is given', () => {
  const html = renderDeck(validReview(withIcons()));
  assert.match(html, /<li class="rise"(?: style="--i: \d+")?>A plain point, as before<\/li>/, 'a plain point is unchanged');
  assert.match(html, /<li class="rise with-icon"[^>]*><span class="point-icon"><svg [^>]*>[\s\S]*?<\/svg><\/span>An action point from a call/);
  assert.match(html, /<li class="rise with-icon" style="--tone: #7c3aed; --i: \d+"><span class="point-icon">/);
  assert.match(renderDeck(validReview({ ...withIcons(), themes: [{ ...withIcons().themes[0]!, points: [{ text: 'Good news', icon: 'clipboard-check', tone: 'good' }] }] })), /style="--tone: var\(--good\); --i: \d+"/, 'a named tone is a color of the deck');
});

test('the PowerPoint, the Markdown and the speaker notes use the text of a point with an icon', async () => {
  const r = validReview(withIcons());
  const md = renderMarkdown(r);
  assert.match(md, /^- An action point from a call becomes a task for the caller$/m);
  assert.doesNotMatch(md, /\[object Object\]/);
  const entries = readZip(await renderPptx(r, {}));
  const slides = [...entries.keys()].filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).map((k) => entries.get(k)!().toString('utf8')).join('');
  assert.ok(slides.includes('Vector reads skills from calls and notes'));
  assert.ok(!slides.includes('[object Object]'));
  assert.doesNotMatch(renderDeck(r), /\[object Object\]/);
});

test('review.json takes a point as text or as { text, icon, tone }, and refuses an unknown icon or a tone that is not a color', () => {
  const r = withIcons();
  const bad = (point: unknown) => () => validReview({ ...r, themes: [{ ...r.themes[0]!, points: [point] }] });
  assert.throws(bad({ text: 'x', icon: 'not-an-icon' }), /icon .*sprint-review icons/);
  assert.throws(bad({ text: 'x', icon: 'clipboard-check', tone: 'red; background: url(x)' }), /tone/);
  assert.throws(bad({ icon: 'clipboard-check' }), /points/);
  assert.throws(bad(3), /points/);
  // An empty point is dropped, with or without an icon.
  const v = validReview({ ...r, themes: [{ ...r.themes[0]!, points: ['', { text: ' ', icon: 'clipboard-check' }, { text: 'kept', icon: 'clipboard-check', tone: 'accent' }] }] });
  assert.deepEqual(v.themes[0]!.points, [{ text: 'kept', icon: 'clipboard-check', tone: 'accent' }]);
});

/** The theme slide of the sample's first theme, with no screenshot: the icon layout. */
const themeSlide = (html: string) => /<section class="[^"]*" data-ref="theme-0">[\s\S]*?<\/section>/.exec(html)![0];
const iconSlide = (points: unknown[], layout?: string) => {
  const r = sample();
  r.themes[0] = { ...r.themes[0]!, screen: null, points: points as never, ...(layout ? { layout: layout as never } : {}) };
  return themeSlide(renderDeck(validReview(r)));
};

test('on a slide without a picture, points that each have an icon take the place of the theme icon', () => {
  const all = iconSlide([{ text: 'One', icon: 'clipboard-check' }, { text: 'Two', icon: 'sparkles' }]);
  assert.doesNotMatch(all, /class="tile/, 'one icon per point, not a big one above the first');
  assert.equal(all.match(/class="point-icon"/g)?.length, 2);
  assert.match(iconSlide(['One', 'Two']), /class="tile/, 'plain points keep the theme icon');
  assert.match(iconSlide(['One', { text: 'Two', icon: 'sparkles' }]), /class="tile/, 'some points with an icon: the theme icon stays');
});

test('layout text shows the points across the slide with no icons at all', () => {
  const slide = iconSlide(['One', { text: 'Two', icon: 'sparkles' }], 'text');
  assert.match(slide, /class="slide theme layout-text"/);
  assert.doesNotMatch(slide, /class="tile|point-icon/);
  assert.match(slide, /<li class="rise"[^>]*>Two<\/li>/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../../src/config.ts';
import { renderDeck } from '../../src/deck/render.ts';
import { renderMarkdown } from '../../src/deck/markdown.ts';
import { renderPptx } from '../../src/deck/pptx.ts';
import { ALSO_PER_SLIDE, planDeck } from '../../src/deck/plan.ts';
import { readZip } from '../../src/brand/zip.ts';
import { validReview } from '../../src/review/review.ts';
import type { Review } from '../../src/types.ts';
import { sample } from '../helpers.ts';

const lines = (n: number) => Array.from({ length: n }, (_, i) => `Change number ${i + 1} that users notice`);
const withAlso = (n: number, extra: Partial<Review> = {}): Review => ({ ...sample(), alsoShipped: lines(n), ...extra });
const kinds = (r: Review, deck = normalize({}, '/tmp').deck) => planDeck(r, deck).map((s) => s.kind);

test('also shipped gets its own slide after before and after, before under the hood; it can be turned off', () => {
  const k = kinds(withAlso(4));
  assert.equal(k.filter((x) => x === 'also').length, 1);
  assert.equal(k.indexOf('also'), k.lastIndexOf('screen') + 1);
  assert.equal(k.indexOf('hood'), k.indexOf('also') + 1);
  assert.ok(!kinds(withAlso(4), normalize({ deck: { sections: { alsoShipped: false } } }, '/tmp').deck).includes('also'));
  assert.ok(!kinds(withAlso(0)).includes('also'), 'no slide for an empty list');
  const many = planDeck(withAlso(ALSO_PER_SLIDE + 3)).filter((s) => s.kind === 'also');
  assert.deepEqual(many.map((s) => s.kind === 'also' && s.lines.length), [ALSO_PER_SLIDE, 3], 'past twelve lines a second slide');
});

test('the deck shows the lines in two columns, or three smaller ones when there are many, under labels in the deck language', () => {
  const html = renderDeck(withAlso(4));
  assert.match(html, /data-ref="also">\s*<header class="head">\s*<p class="eyebrow rise">Also changed<\/p>\s*<h2 class="rise" style="--i: 1">Everything else users will notice<\/h2>/);
  assert.match(html, /<ul class="also-list">/);
  for (const l of lines(4)) assert.ok(html.includes(`<li class="rise"`) && html.includes(l), l);
  assert.match(renderDeck(withAlso(9)), /<ul class="also-list dense">/);
  assert.match(renderDeck(withAlso(ALSO_PER_SLIDE + 1)), /data-ref="also-1"/);
  const labels: Record<string, string> = { Dutch: 'Al het andere dat gebruikers merken', German: 'Alles andere, was Nutzer bemerken', French: 'Tout le reste que les utilisateurs verront', Spanish: 'Todo lo demás que notarán los usuarios' };
  for (const [language, title] of Object.entries(labels)) assert.ok(renderDeck(withAlso(2, { language })).includes(title), language);
  assert.ok(renderDeck(withAlso(2, { alsoShipped: ['<b>bold</b>'] })).includes('&lt;b&gt;bold&lt;/b&gt;'), 'escaped');
});

test('the PowerPoint and the Markdown have the same lines', async () => {
  const review = withAlso(7);
  const entries = readZip(await renderPptx(review));
  const slides = [...entries.keys()].filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k));
  assert.equal(slides.length, planDeck(review).length, 'the same slides as the HTML deck');
  const also = slides.map((k) => entries.get(k)!().toString('utf8')).find((x) => x.includes('ALSO CHANGED'))!;
  assert.ok(also, 'a slide with the label');
  for (const l of lines(7)) assert.ok(also.includes(`<a:t>${l}</a:t>`), l);
  const md = renderMarkdown(review);
  assert.match(md, /## Everything else users will notice\n\n- Change number 1 that users notice\n/);
  assert.ok(md.indexOf('## Everything else') < md.indexOf('## Also shipped'), 'before under the hood');
  assert.match(renderMarkdown(withAlso(1, { language: 'Dutch' })), /## Al het andere dat gebruikers merken/);
});

test('a review.json from before also shipped still opens and renders, without the slide; a broken list is refused', async () => {
  const old = sample();
  assert.equal(old.alsoShipped, undefined, 'the fixture is an older review');
  const r = validReview(old);
  assert.equal(r.alsoShipped, undefined);
  assert.ok(!renderDeck(r).includes('data-ref="also"'));
  assert.ok(!renderMarkdown(r).includes('Everything else'));
  assert.ok((await renderPptx(r)).length > 0);
  assert.deepEqual(validReview(withAlso(0, { alsoShipped: ['One', ' '] })).alsoShipped, ['One'], 'empty lines go');
  assert.throws(() => validReview({ ...sample(), alsoShipped: [3] }), /alsoShipped must be a list of lines/);
});

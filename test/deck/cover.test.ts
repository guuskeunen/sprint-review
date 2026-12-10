import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigError, normalize } from '../../src/config.ts';
import { renderDeck } from '../../src/deck/render.ts';
import { renderPptx } from '../../src/deck/pptx.ts';
import { coverChoice } from '../../src/deck/plan.ts';
import { readZip } from '../../src/brand/zip.ts';
import { render } from '../../src/review/generate.ts';
import { validReview } from '../../src/review/review.ts';
import { sample } from '../helpers.ts';

const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const deckWith = (cover: Record<string, unknown>) => normalize({ deck: { cover } }, '/tmp').deck;
const cover = (html: string) => /<section class="[^"]*" data-ref="cover">[\s\S]*?<\/section>/.exec(html)![0];

test('the cover shows no picture by default: the small logo at the top already shows', () => {
  const r = sample();
  assert.equal(normalize({}, '/tmp').deck.cover.picture, 'none');
  const html = cover(renderDeck(r, { coverLogo: LOGO }));
  assert.match(html, /<div class="rings"/);
  assert.doesNotMatch(html, /with-product|class="product|cover-logo/);
});

test('deck.cover.picture: auto is the first desktop screenshot', () => {
  const r = sample();
  assert.deepEqual(coverChoice(r, 'auto', null), { kind: 'picture', image: r.screens[0]!.after });
  assert.match(cover(renderDeck(r, { deck: deckWith({ picture: 'auto' }) })), /class="slide active cover with-product"[\s\S]*<img class="product rise"/);
});

test('deck.cover.picture: none shows the rings, a screen name shows that screen, logo shows the logo large with a word under it', () => {
  const r = sample();
  const none = cover(renderDeck(r, { deck: deckWith({ picture: 'none' }) }));
  assert.match(none, /<div class="rings"/);
  assert.doesNotMatch(none, /with-product|class="product/);

  const planner = cover(renderDeck(r, { deck: deckWith({ picture: 'workshop planner' }) }));
  assert.ok(planner.includes(`src="${r.screens[1]!.after}"`), 'the named screen, its after picture, whatever the case');

  const logo = cover(renderDeck(r, { deck: deckWith({ picture: 'logo', title: 'Spoke' }), coverLogo: LOGO }));
  assert.match(logo, /class="slide active cover with-product"[\s\S]*<div class="cover-logo rise"[^>]*><img src="data:image\/png;base64,[^"]+" alt="Spoke"><span>Spoke<\/span><\/div>/);
  assert.match(logo, /<div class="rings"/, 'on the rings');
  assert.match(cover(renderDeck(r, { deck: deckWith({ picture: 'logo' }), coverLogo: null })), /<div class="rings"/, 'no logo: the rings alone');
  assert.equal(coverChoice(r, 'No such screen', null).kind, 'picture', 'an unknown name falls back to auto');
});

test('review.json overrides the cover picture and its word for one deck', () => {
  const r = validReview({ ...sample(), cover: { picture: 'none' } });
  assert.match(cover(renderDeck(r, { deck: deckWith({ picture: 'Customer page' }) })), /<div class="rings"/);
  const word = cover(renderDeck(validReview({ ...sample(), cover: { picture: 'logo', title: 'Spoke 2' } }), { deck: deckWith({ title: 'Spoke' }), coverLogo: LOGO }));
  assert.match(word, /<span>Spoke 2<\/span>/);
  assert.throws(() => validReview({ ...sample(), cover: { picture: 3 } }), /cover/);
  assert.throws(() => normalize({ deck: { cover: { picture: 3 } } }, '/tmp'), ConfigError);
});

test('render reads deck.cover.logo from a file, else uses the brand logo; the PowerPoint follows the choice', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sr-cover-'));
  writeFileSync(join(dir, 'mark.png'), Buffer.from(LOGO.split(',')[1]!, 'base64'));
  const { html } = render(sample(), normalize({ deck: { cover: { picture: 'logo', logo: 'mark.png' } } }, dir));
  assert.match(cover(html), /<div class="cover-logo rise"[^>]*><img src="data:image\/png;base64,/);
  const brand = render(sample(), normalize({ brand: { logo: 'mark.png' }, deck: { cover: { picture: 'logo' } } }, dir)).html;
  assert.match(cover(brand), /<div class="cover-logo rise"/, 'the brand logo when deck.cover.logo is not set');

  const media = async (picture: string) => [...readZip(await renderPptx(sample(), { deck: deckWith({ picture }) })).keys()].filter((k) => k.startsWith('ppt/media/')).length;
  assert.ok((await media('auto')) > (await media('none')), 'no picture on a cover set to none');
});

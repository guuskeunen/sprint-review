import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../../src/config.ts';
import { withBrand, withGoogleFonts } from '../../src/brand/google-fonts.ts';
import { render } from '../../src/review/generate.ts';
import { sample } from '../helpers.ts';

const woff2 = Buffer.concat([Buffer.from('wOF2'), Buffer.alloc(12)]);
const css = (family: string, file: string, host = 'https://fonts.gstatic.com') => `/* cyrillic */
@font-face { font-family: '${family}'; font-style: normal; font-weight: 300 800; src: url(${host}/s/${file}-cyr.woff2) format('woff2'); unicode-range: U+0301, U+0400-045F; }
/* latin */
@font-face { font-family: '${family}'; font-style: normal; font-weight: 300 800; src: url(${host}/s/${file}.woff2) format('woff2'); unicode-range: U+0000-00FF, U+0131; }
@font-face { font-family: '${family}'; font-style: italic; font-weight: 300 800; src: url(${host}/s/${file}-italic.woff2) format('woff2'); unicode-range: U+0000-00FF; }`;

/** A fake Google Fonts: css2 answers for the families it knows (a static one only without a weight range), gstatic serves the files. */
function google(known: Record<string, string>, options: { staticOnly?: string; down?: boolean } = {}) {
  const asked: string[] = [];
  const impl = (async (input: string) => {
    const url = String(input);
    asked.push(url);
    if (options.down) throw new TypeError('fetch failed');
    const u = new URL(url);
    if (u.hostname === 'fonts.googleapis.com') {
      const [family, axis] = (u.searchParams.get('family') ?? '').split(':');
      const sheet = known[family!];
      if (!sheet || (family === options.staticOnly && axis?.includes('..'))) return new Response('bad request', { status: 400 });
      return new Response(sheet, { status: 200 });
    }
    return new Response(new Uint8Array(woff2), { status: 200 });
  }) as unknown as typeof fetch;
  return { impl, asked };
}

test('brand fonts given only by name are fetched from Google Fonts and go inside the deck', async () => {
  const g = google({ Inter: css('Inter', 'inter'), 'Space Grotesk': css('Space Grotesk', 'spacegrotesk') });
  const config = await withBrand(normalize({ brand: { fonts: { heading: 'Space Grotesk', body: 'Inter' } } }, '/tmp'), g.impl);
  assert.deepEqual(config.brand.fontFaces?.map((f) => [f.family, f.weight, f.maxWeight, f.style]), [['Space Grotesk', 300, 800, 'normal'], ['Inter', 300, 800, 'normal']], 'upright Latin files, the variable range in one face');
  assert.ok(g.asked.every((u) => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)), 'only Google Fonts is asked');
  assert.ok(g.asked.some((u) => u.startsWith('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300..800')));
  assert.ok(!g.asked.some((u) => u.includes('-cyr') || u.includes('-italic')));
  const { html } = render(sample(), config);
  assert.match(html, /@font-face \{ font-family: "Inter"; font-weight: 300 800; font-style: normal; font-display: block; src: url\(data:font\/woff2;base64,/);
  assert.match(html, /--font-heading: "Space Grotesk"/);
});

test('a family without a variable font is asked again for regular and bold', async () => {
  const g = google({ Lato: css('Lato', 'lato').replaceAll('300 800', '400') }, { staticOnly: 'Lato' });
  const config = await withGoogleFonts(normalize({ brand: { fonts: { body: 'Lato' } } }, '/tmp'), g.impl);
  assert.equal(config.brand.fontFaces?.length, 1);
  assert.ok(g.asked.some((u) => u.includes('family=Lato:wght@400;700')));
});

test('no network or an unknown font leaves the deck as it was, with a note, and never stops the run', async () => {
  for (const g of [google({}, { down: true }), google({})]) {
    const notes: string[] = [];
    const config = await withGoogleFonts(normalize({ brand: { fonts: { body: 'Acme Sans' } } }, '/tmp'), g.impl, (m) => notes.push(m));
    assert.equal(config.brand.fontFaces, undefined);
    assert.match(notes[0] ?? '', /Font Acme Sans not embedded/);
  }
});

test('font files only from fonts.gstatic.com, never another address a stylesheet names', async () => {
  const g = google({ Inter: css('Inter', 'inter', 'https://evil.test') });
  const config = await withGoogleFonts(normalize({ brand: { fonts: { body: 'Inter' } } }, '/tmp'), g.impl);
  assert.equal(config.brand.fontFaces, undefined);
  assert.ok(!g.asked.some((u) => u.includes('evil.test')));
});

test('nothing is fetched with fonts.embed: false, for fonts with files of their own, or for system fonts', async () => {
  const g = google({ Inter: css('Inter', 'inter') });
  await withGoogleFonts(normalize({ brand: { fonts: { body: 'Inter', embed: false } } }, '/tmp'), g.impl);
  await withGoogleFonts(normalize({ brand: { fonts: { body: 'Inter' }, fontFiles: { Inter: ['inter.woff2'] } } }, '/tmp'), g.impl);
  await withGoogleFonts(normalize({ brand: { fonts: { body: 'system-ui' } } }, '/tmp'), g.impl);
  assert.deepEqual(g.asked, []);
  assert.throws(() => normalize({ brand: { fonts: { embed: 'no' } } }, '/tmp'), /brand\.fonts\.embed/);
});

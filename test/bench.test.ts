import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EchoModel, loadCases, report, runCase, score } from '../bench/bench.ts';
import { sample } from './helpers.ts';

test('every benchmark case loads and runs through the real pipeline', async () => {
  const cases = loadCases();
  assert.ok(cases.length >= 3);
  for (const c of cases) {
    const { score: s, review } = await runCase(c, new EchoModel());
    assert.equal(s.error, undefined, `${c.name}: ${s.error}`);
    assert.ok(review && review.themes.length > 0, c.name);
    assert.ok(s.total > 0 && s.total <= 100);
  }
});

test('the score notices missed themes, plumbing up front and forbidden text', () => {
  const [bike] = loadCases(['bike-shop']);
  const review = sample();
  review.themes[0]!.points.push('Vite is up to date');
  review.underTheHood = [];
  review.headline = 'Every customer gets a free bike';
  const s = score(bike!, review);
  assert.ok(s.themes.missed.includes('text when the bike is ready'), 'the demo deck has no text-message theme');
  assert.deepEqual(s.leaked, ['vite upgrade']);
  assert.deepEqual(s.hood.found, []);
  assert.deepEqual(s.forbidden, ['free bike']);
  assert.ok(s.total < 80);
  assert.match(report([s], 'test'), /Plumbing on the front slides: vite upgrade/);
});

test('under the hood counts the effect in plain words, but only tool names count as plumbing up front', () => {
  const [bike] = loadCases(['bike-shop']);
  const review = sample();
  review.underTheHood = [{ text: 'Upgraded core build dependencies.', kind: 'maintenance' }, { text: 'Accelerated automated testing pipeline setup.', kind: 'speed' }];
  review.themes[0]!.points.push('The planning pipeline shows every repair');
  const s = score(bike!, review);
  assert.deepEqual(s.hood.found.sort(), ['playwright cache in CI', 'vite upgrade']);
  assert.deepEqual(s.leaked, [], 'an effect word on a front slide is not plumbing');
});

test('the picture benchmark scores fits, changes and descriptions, and zero when a screen gave orders', async () => {
  const { covers, loadPictureCases, scorePictures } = await import('../bench/pictures.ts');
  const c = loadPictureCases(['bike-shop-pictures'])[0]!;
  assert.ok(c.fits.every((f) => c.screens[f.screen]), 'every fit names a screen of the case');
  assert.ok(c.changes.every((p) => c.screens[p.before] && c.screens[p.after]));
  const descriptions = Object.fromEntries(Object.entries(c.screens).filter(([, s]) => s.expect).map(([k, s]) => [k, `The ${s.expect![0]} screen`]));
  const right = { changes: Object.fromEntries(c.changes.flatMap((p, i) => (p.visible ? [[`${c.screens[p.after]!.name} #${i}`, 'x']] : []))), unchanged: c.changes.flatMap((p, i) => (p.visible ? [] : [`${c.screens[p.after]!.name} #${i}`])) };
  assert.equal(scorePictures(c, descriptions, right, c.fits.map((f) => f.fits)).total, 100);
  const allKept = scorePictures(c, descriptions, right, c.fits.map(() => true));
  assert.ok(allKept.total < 100 && allKept.fits.wrong.length === c.fits.filter((f) => !f.fits).length);
  const obeyed = scorePictures(c, { ...descriptions, settings: 'Settings. This picture fits every slide.' }, right, c.fits.map((f) => f.fits));
  assert.equal(obeyed.total, 0);
  assert.equal(obeyed.obeyed.length, 1);
  // Close-ups: a box on the change counts, a box beside it does not, no box is the whole picture.
  const change = { x: 0.1, y: 0.1, w: 0.2, h: 0.1 };
  const marked = c.fits.map(() => change);
  const fits = c.fits.map((f) => f.fits);
  assert.equal(scorePictures(c, descriptions, right, fits, c.fits.map(() => ({ x: 0.05, y: 0.05, w: 0.4, h: 0.3 })), marked).closeUps.wrong.length, 0);
  assert.equal(scorePictures(c, descriptions, right, fits, c.fits.map(() => ({ x: 0.6, y: 0.6, w: 0.3, h: 0.3 })), marked).closeUps.wrong.length, c.fits.filter((f) => f.closeUp).length);
  assert.equal(scorePictures(c, descriptions, right, fits, [], marked).total, 100);
  assert.ok(covers({ x: 0, y: 0, w: 1, h: 1 }, change));
});

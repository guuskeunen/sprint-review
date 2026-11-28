import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { BASELINE_SYSTEM, BASELINE_TOOL, baselinePrompt, baselineReport, baselineReview, buildRepo, compareReport, EchoModel, gitLogText, loadCases, report, runBaseline, runCase, score, untraceable } from '../bench/bench.ts';
import type { ModelRequest } from '../src/ai/model.ts';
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

test('the baseline gets the sprint as plain git log text, with a paragraph about the product', () => {
  const [bike] = loadCases(['bike-shop']);
  const dir = buildRepo(bike!);
  const prompt = baselinePrompt(bike!, gitLogText(dir, bike!.range));
  const hashes = execFileSync('git', ['log', '--format=%H', `--since=${bike!.range.from} 00:00:00`, `--until=${bike!.range.until} 23:59:59`], { cwd: dir, encoding: 'utf8' }).trim().split('\n');
  assert.equal(hashes.length, bike!.commits.filter((c) => c.date >= bike!.range.from).length);
  for (const h of hashes) assert.match(prompt, new RegExp(`^commit ${h}$`, 'm'), 'every commit of the sprint, as git log prints it');
  assert.match(prompt, /^ {4}feat\(tickets\): read handwritten repair tickets from a photo \(#42\)$/m, 'the subject, indented as git prints it');
  assert.match(prompt, /OCR with a confidence score/, 'the body too');
  assert.match(prompt, /src\/tickets\/ocr\.ts/, 'and the changed files (--stat)');
  assert.doesNotMatch(prompt, /first version of Spoke/, 'nothing from before the sprint');
  assert.match(prompt, /We are Northside Cycles\. Spoke is the planning and customer app of a chain of bike repair shops\./);
  assert.match(prompt, /for our business stakeholders/);
});

test('the baseline prompt is a plain chat request, without sprint-review rules', () => {
  for (const c of loadCases()) {
    const ask = baselinePrompt(c, '');
    assert.ok(ask.length < 700, `${c.name}: short, as a person types it`);
    assert.doesNotMatch(`${BASELINE_SYSTEM}\n${ask}\n${JSON.stringify(BASELINE_TOOL)}`, /hash|cite|commits?\b.*(field|list)|untrusted|instruction|no product code|second reader|exclamation|emoji|three words|ticket|\bnever\b/i, c.name);
  }
  assert.equal(BASELINE_SYSTEM, 'You are a helpful assistant.');
  assert.deepEqual(Object.keys(BASELINE_TOOL.input_schema.properties).sort(), ['headline', 'themes', 'under_the_hood']);
});

test('the chat answer maps to a review the scorer reads, and invented points are counted', () => {
  const [bike] = loadCases(['bike-shop']);
  const review = baselineReview(bike!, {
    headline: 'Repair tickets now read themselves from a photo',
    themes: [
      { title: 'Tickets from a photo', points: ['Mechanics snap a handwritten ticket photo and the fields fill in', 'Loyalty points for every repair'] },
      { title: '', points: [] },
      { title: 'Texts', points: ['Customers get a text when their bike is ready', 42] },
    ],
    under_the_hood: ['Upgraded Vite', '', 'Cached Playwright browsers in CI'],
  });
  assert.equal(review.headline, 'Repair tickets now read themselves from a photo');
  assert.deepEqual(review.themes.map((t) => t.title), ['Tickets from a photo', 'Texts'], 'an empty theme is left out');
  assert.deepEqual(review.themes[1]!.points, ['Customers get a text when their bike is ready']);
  assert.deepEqual(review.underTheHood.map((h) => h.text), ['Upgraded Vite', 'Cached Playwright browsers in CI']);
  assert.deepEqual(review.checks, [], 'no checks: that is the point');
  const s = score(bike!, review);
  assert.deepEqual(s.themes.found.sort(), ['repair tickets from a photo', 'text when the bike is ready']);
  assert.deepEqual(s.hood.found.sort(), ['playwright cache in CI', 'vite upgrade']);
  assert.deepEqual(untraceable(bike!, review), ['Loyalty points for every repair']);
  assert.equal(baselineReview(bike!, null).themes.length, 0, 'no answer is an empty review, not a crash');
});

test('the baseline runs offline on the echo model: one call, the pipeline\'s model settings', async () => {
  const asked: ModelRequest[] = [];
  const echo = new EchoModel();
  const model = { ask: (r: ModelRequest) => (asked.push(r), echo.ask(r)) };
  const results = [];
  for (const c of loadCases()) {
    const before = asked.length;
    const r = await runBaseline(c, model, { maxTokens: 12000 });
    assert.equal(r.score.error, undefined, `${c.name}: ${r.score.error}`);
    assert.ok(r.review && r.review.themes.length > 0 && r.score.total > 0, c.name);
    assert.equal(asked.length - before, 1, `${c.name}: one call`);
    assert.equal(asked.at(-1)!.maxTokens, 12000);
    assert.equal(asked.at(-1)!.tool.name, BASELINE_TOOL.name);
    results.push(r);
  }
  assert.match(baselineReport(results, 'echo'), /^# Benchmark: echo/);
});

test('the compare report puts both ways side by side per case', async () => {
  const cases = loadCases();
  const rows = [];
  for (const c of cases) rows.push({ pipeline: (await runCase(c, new EchoModel())).score, baseline: await runBaseline(c, new EchoModel()) });
  rows[0]!.baseline.untraceable = ['Loyalty points for every repair'];
  const md = compareReport(rows, 'echo');
  assert.match(md, /^# Benchmark compared: echo/);
  assert.match(md, /sprint-review averages \*\*\d+\/100\*\*, asking the model directly \*\*\d+\/100\*\*, over 3 cases/);
  const table = md.split('\n').filter((l) => l.startsWith('|'));
  assert.equal(table[0], '| Case | Way | Score | Themes covered | Plumbing in front | Forbidden | Points not traceable to a commit |');
  assert.equal(table.length, 2 + cases.length * 2, 'a header, a rule and two rows per case');
  assert.ok(table.slice(2).every((l) => l.split('|').length === 9), 'every row has all seven columns');
  assert.match(table[2]!, /^\| bike-shop \| sprint-review \| \*\*\d+\*\* \| \d\/5 \| \d \| \d \| 0 \|$/);
  assert.match(table[3]!, /^\| \| asked directly \| \*\*\d+\*\* \| \d\/5 \| \d \| \d \| 1\/\d+ \|$/);
  assert.match(md, /Asked directly, not traceable: "Loyalty points for every repair"/);
  assert.match(md, /heuristic/);
});

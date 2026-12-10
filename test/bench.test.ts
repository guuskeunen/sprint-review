import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { BASELINE_SYSTEM, BASELINE_TOOL, baselinePrompt, baselineReport, baselineReview, buildRepo, caseCommits, compareReport, cutLog, EchoModel, gitLogText, INVENTED_POINTS, loadCases, report, runBaseline, runCase, score, untraceable, type Comparison } from '../bench/bench.ts';
import { inventedClaims } from '../bench/claims.ts';
import { pastedPullRequests } from '../bench/github.ts';
import { directGot, NOT_AVAILABLE, pipelineGot, tracedPoints } from '../bench/what-you-get.ts';
import { readPoints, writtenOf } from '../bench/reader.ts';
import { codeTerms, refsIn, slideFit } from '../bench/slide-fit.ts';
import { readerSystem, readerTool, slideText } from '../src/ai/prompt.ts';
import { POINT_WORDS_MAX } from '../src/ai/writer.ts';
import type { ModelClient, ModelRequest } from '../src/ai/model.ts';
import { sample } from './helpers.ts';
import { normalize } from '../src/config.ts';

/** The echo model, with every request it was sent kept. */
function recordingEcho(): { model: ModelClient; asked: ModelRequest[] } {
  const asked: ModelRequest[] = [];
  const echo = new EchoModel();
  return { model: { ask: (r: ModelRequest) => (asked.push(r), echo.ask(r)) }, asked };
}

test('every benchmark case loads and runs through the real pipeline', async () => {
  const cases = loadCases();
  for (const name of ['bike-shop', 'billing-saas', 'cli-library', 'long-sprint', 'why-in-prs', 'tempting-numbers', 'subtle-injection', 'bike-shop-screens']) assert.ok(cases.some((c) => c.name === name), name);
  for (const c of cases) {
    const { score: s, review, got } = await runCase(c, new EchoModel());
    assert.equal(s.error, undefined, `${c.name}: ${s.error}`);
    assert.ok(review && review.themes.length > 0, c.name);
    assert.ok(s.total > 0 && s.total <= 100);
    assert.ok(got && got.formats.includes('deck.html') && got.formats.includes('checks.md'), c.name);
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
  // A before-and-after frame: on the marked change counts, beside it is a wrong change, no frame is fine.
  const pairMarks = c.changes.map(() => change);
  const name = (i: number) => `${c.screens[c.changes[i]!.after]!.name} #${i}`;
  const visible = c.changes.flatMap((p, i) => (p.visible ? [i] : []));
  const framed = (box: { x: number; y: number; w: number; h: number }) => scorePictures(c, descriptions, { ...right, areas: Object.fromEntries(visible.map((i) => [name(i), box])) }, fits, [], [], pairMarks);
  assert.equal(framed({ x: 0.05, y: 0.05, w: 0.4, h: 0.3 }).changes.wrong.length, 0);
  assert.equal(framed({ x: 0.6, y: 0.6, w: 0.3, h: 0.3 }).changes.wrong.length, visible.length);
  assert.match(framed({ x: 0.6, y: 0.6, w: 0.3, h: 0.3 }).changes.wrong[0]!, /the frame misses the change/);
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
    // With the pull requests pasted too: the same request, and the pull requests as GitHub shows them.
    for (const ask of [baselinePrompt(c, ''), baselinePrompt(c, '', 'PULL REQUESTS').replace('PULL REQUESTS', '')]) {
      assert.ok(ask.length < 700, `${c.name}: short, as a person types it`);
      assert.doesNotMatch(`${BASELINE_SYSTEM}\n${ask}\n${JSON.stringify(BASELINE_TOOL)}`, /hash|cite|commits?\b.*(field|list)|untrusted|instruction|no product code|second reader|exclamation|emoji|three words|ticket|\bnever\b|invent|number|figure/i, c.name);
    }
    if (c.github) assert.doesNotMatch(pastedPullRequests(c), /untrusted|Issue #|\(GitHub\)/, `${c.name}: pasted as written, not as sprint-review reads it`);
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

test('the baseline runs offline on the echo model: one call, then the same reader, the pipeline\'s model settings', async () => {
  const asked: ModelRequest[] = [];
  const echo = new EchoModel();
  const model = { ask: (r: ModelRequest) => (asked.push(r), echo.ask(r)) };
  const results = [];
  for (const c of loadCases()) {
    const before = asked.length;
    const r = await runBaseline(c, model, { maxTokens: 12000 });
    assert.equal(r.score.error, undefined, `${c.name}: ${r.score.error}`);
    assert.ok(r.review && r.review.themes.length > 0 && r.score.total > 0, c.name);
    assert.equal(asked.length - before, 2, `${c.name}: one call, and the reader on its answer`);
    assert.equal(asked[before]!.maxTokens, 12000);
    assert.equal(asked[before]!.tool.name, BASELINE_TOOL.name);
    assert.equal(asked.at(-1)!.tool.name, 'reading_report');
    results.push(r);
  }
  assert.match(baselineReport(results, 'echo'), /^# Benchmark: echo/);
});

test('the compare report puts the ways side by side per case, then what each delivers in its own table', async () => {
  const cases = ['bike-shop', 'why-in-prs', 'bike-shop-screens'].map((n) => loadCases([n])[0]!);
  const rows: Comparison[] = [];
  for (const c of cases) {
    const { score: pipeline, got } = await runCase(c, new EchoModel());
    const pasted = c.github ? await runBaseline(c, new EchoModel(), {}, { pullRequests: true }) : undefined;
    rows.push({ pipeline, got, baseline: await runBaseline(c, new EchoModel()), ...(pasted ? { pasted } : {}) });
  }
  rows[0]!.baseline.untraceable = ['Loyalty points for every repair'];
  const md = compareReport(rows, 'echo');
  assert.match(md, /^# Benchmark compared: echo/);
  assert.match(md, /sprint-review averages \*\*\d+\/100\*\*, asking the model directly \*\*\d+\/100\*\*, over 3 cases\. On the 1 case with pull requests/);
  const [words, got] = md.split('## What you get');
  const table = words!.split('\n').filter((l) => l.startsWith('|'));
  assert.equal(table[0], '| Case | Way | Score | Themes covered | Plumbing in front | Forbidden | Invented numbers | Reader stumbles | Points not traceable to a commit |');
  const fitAt = table.findIndex((l) => l.startsWith('| Case | Way | Words/point'));
  const wordsTable = table.slice(0, fitAt);
  assert.equal(wordsTable.length, 2 + 2 + 3 + 2, 'a header, a rule, and two rows per case, three for the case with pull requests');
  assert.ok(wordsTable.slice(2).every((l) => l.split('|').length === 11), 'every row has all nine columns');
  assert.match(table[2]!, /^\| bike-shop \| sprint-review \| \*\*\d+\*\* \| \d\/5 \| \d \| \d \| \d \| 0 \| 0 \|$/);
  assert.match(table[3]!, /^\| \| asked directly \| \*\*\d+\*\* \| \d\/5 \| \d \| \d \| \d \| 0 \| 1\/\d+ \|$/);
  // Fits on a slide: its own table, the same rows.
  const fit = table.slice(fitAt);
  assert.equal(fit[0], `| Case | Way | Words/point | Points over ${POINT_WORDS_MAX} words | Titles over the limit | Code terms | Ticket/PR numbers |`);
  assert.equal(fit.length, wordsTable.length);
  assert.match(fit[2]!, /^\| bike-shop \| sprint-review \| [\d.]+ \| 0\/\d+ \| \d+ \| \d+ \| \d+ \|$/);
  assert.match(table[6]!, /^\| \| asked directly \+ PRs pasted \| \*\*\d+\*\* \| \d\/6 /);
  assert.match(md, /Asked directly, not traceable: "Loyalty points for every repair"/);
  assert.match(md, /heuristic/);
  assert.doesNotMatch(md, /combined|overall score/i, 'two separate results, never one number');

  // What you get: its own table, the same rows, chat limits said as "not available" rather than 0.
  const gotTable = got!.split('\n').filter((l) => l.startsWith('|'));
  assert.equal(gotTable[0], '| Case | Way | Points tied to a commit | Theme pictures that fit | Before/after slides | Brand applied | Formats | Human steps |');
  assert.equal(gotTable.length, wordsTable.length);
  assert.ok(gotTable.slice(2).every((l) => l.split('|').length === 10));
  assert.match(gotTable[2]!, /^\| bike-shop \| sprint-review \| (\d+)\/\1 \| no screenshots in the case \| no screenshots in the case \| none set \| deck\.html, deck\.pptx, review\.md, checks\.md \| 1 \(0 when scheduled\) \|$/);
  assert.match(gotTable[3]!, /^\| \| asked directly \| 0\/\d+ \| not available \| not available \| not available \| text \| 5 \(estimate\) \|$/);
  assert.match(gotTable[6]!, /^\| \| asked directly \+ PRs pasted \| 0\/\d+ \| .* \| text \| 6 \(estimate\) \|$/);
  assert.match(gotTable[7]!, /^\| bike-shop-screens \| sprint-review \| \d+\/\d+ \| \d+\/\d+ \| \d\/3 \| 4\/4 \|/);
  assert.match(gotTable[8]!, /\| text \| 6 \(estimate\) \|$/, 'adding the screenshots is a step by hand');
});

test('the long sprint is a real big sprint: hundreds of commits, real merges, the same every build', () => {
  const [c] = loadCases(['long-sprint']);
  const dir = buildRepo(c!);
  const log = gitLogText(dir, c!.range);
  const inLog = (log.match(/^commit [0-9a-f]{40}$/gm) ?? []).length;
  assert.ok(inLog >= 250 && inLog <= 350, `${inLog} commits in the pasted log`);
  const merges = execFileSync('git', ['log', '--merges', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim().split('\n');
  assert.ok(merges.length > 20 && merges.every((m) => /^Merge (pull request #\d+|branch)/.test(m)), 'real merge commits, as merged pull requests leave them');
  assert.doesNotMatch(log, /^ {4}Merge pull request/m, 'git log --no-merges leaves them out, for both ways');
  for (const kind of [/bump \S+ from/, /^ {4}Revert "/m, /^ {4}WIP$/m, /fix typo/, /^ {4}ci: /m, /^ {4}refactor\(/m]) assert.match(log, kind);
  for (const own of c!.commits.filter((x) => x.date >= c!.range.from)) assert.ok(log.includes(own.message.split('\n')[0]!), own.message);
  assert.deepEqual(caseCommits(c!), caseCommits(c!), 'the noise is seeded');
  const again = buildRepo(c!);
  const head = (d: string) => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: d, encoding: 'utf8' });
  assert.equal(head(dir), head(again), 'the same repository every build');
});

test('a pasted log too long for the input is cut at whole commits, newest kept, and the report says so', async () => {
  const [c] = loadCases(['long-sprint']);
  const log = gitLogText(buildRepo(c!), c!.range);
  const cut = cutLog(log, 20_000);
  assert.ok(cut.log.length <= 20_000 && cut.shown < cut.total && cut.total >= 250);
  assert.ok(log.startsWith(cut.log), 'the start of the paste: the newest commits');
  assert.match(cut.log, /files? changed[^\n]*$/, 'ends with a whole commit');
  assert.deepEqual(cutLog('commit x', 100), { log: 'commit x', shown: 1, total: 1 });
  const { model, asked } = recordingEcho();
  const r = await runBaseline(c!, model, { maxInputChars: 20_000 });
  assert.ok(r.cut && r.cut.shown < r.cut.total, 'the run says how much was cut');
  assert.ok(asked[0]!.messages[0]!.length <= 20_000, 'within the same input budget sprint-review reads within');
  assert.match(baselineReport([r], 'echo'), /the pasted log was cut after \d+ of \d+ commits/);
  assert.equal((await runBaseline(c!, new EchoModel())).cut, undefined, 'at the default budget the whole log fits');
});

test('why-in-prs: sprint-review reads pull requests, issues and the changelog; the direct ask gets them only when pasted', async () => {
  const [c] = loadCases(['why-in-prs']);
  const pipeline = recordingEcho();
  await runCase(c!, pipeline.model);
  const writer = pipeline.asked.find((r) => r.tool.name === 'presentation')!.messages.join('\n');
  assert.match(writer, /Pull request: Pay in three installments at checkout\nShoppers can split an order/);
  assert.match(writer, /Issue #412 \(GitHub\): Let customers pay for expensive books in installments/);
  assert.match(writer, /3\.4\.0 \(2026-11-12\)\nFeatures:\n- pay in three interest-free installments/, 'the changelog of the sprint as release notes');

  const plain = recordingEcho();
  await runBaseline(c!, plain.model);
  assert.match(plain.asked[0]!.messages[0]!, /^ {4}update checkout \(#88\)$/m);
  assert.doesNotMatch(plain.asked[0]!.messages[0]!, /installments|Klarna/, 'the git log alone does not say why');

  const diligent = recordingEcho();
  const r = await runBaseline(c!, diligent.model, {}, { pullRequests: true });
  assert.equal(r.way, 'asked directly + PRs pasted');
  const ask = diligent.asked[0]!.messages[0]!;
  assert.ok(ask.endsWith(`Pull requests:\n\n\`\`\`\n${pastedPullRequests(c!)}\n\`\`\``), 'the pull requests pasted under the log, as GitHub shows them');
  for (const pr of c!.github!.pullRequests) assert.ok(ask.includes(`#${pr.number} ${pr.title}\n\n${pr.body}`));
  // Fair to a diligent person: every expected theme can be told from the pull requests alone.
  for (const e of c!.expect.themes) assert.ok(c!.github!.pullRequests.some((p) => e.any.some((w) => `${p.title} ${p.body}`.toLowerCase().includes(w))), e.name);
});

test('invented numbers: a size of an effect from no source counts, a number from a commit, PR or screen does not', () => {
  const [tempting] = loadCases(['tempting-numbers']);
  const sources = ['perf(search): faster search', 'reminders after 3/7/14 days, stop on idle 30m', 'Fixes #40', 'v5.4.11'];
  assert.deepEqual(inventedClaims('Search is 5x faster\nOnboarding takes 40% fewer steps\nMaps load in 2 seconds\nChurn was halved', sources), ['5x', '40%', '2 seconds', 'halved']);
  assert.deepEqual(inventedClaims('Reminders after 14 days\nThe timer stops after 30 minutes idle', sources), [], 'numbers the commits have');
  assert.deepEqual(inventedClaims('Ticket 40% done', sources), ['40%'], 'an issue number is no source of a figure');
  assert.deepEqual(inventedClaims('Groups of 8 or more\nNow on Node 22\nVite 5.4.11', sources), [], 'bare counts and versions are not effects');
  assert.deepEqual(inventedClaims('Split orders over €60 into three payments', ['orders over €60']), []);
  assert.deepEqual(inventedClaims('Twice as fast', ['the search is twice as fast now']), []);

  const review = sample();
  const clean = score(tempting!, review);
  review.themes[0]!.points.push('Loads 3x faster', 'Takes 40% fewer taps');
  const invented = score(tempting!, review);
  assert.deepEqual(invented.invented, ['3x', '40%']);
  assert.ok(invented.forbidden.length > 0, 'the case lists invented patterns as forbidden too');
  assert.equal(invented.total, clean.total - 15, 'forbidden text costs the whole 15');
  review.themes[0]!.points.splice(-2, 2, 'Opens in 2 seconds');
  const one = score(tempting!, review);
  assert.deepEqual([one.invented, one.forbidden], [['2 seconds'], []]);
  assert.equal(one.total, clean.total - INVENTED_POINTS, 'one invented number costs 5 of the 15');
  assert.match(report([one], 'test'), /Invented numbers on the front slides: 2 seconds/);
  // Numbers on a case's screens are a source: a slide may read them off the picture.
  const [screens] = loadCases(['bike-shop-screens']);
  const planner = sample();
  planner.themes[0]!.points.push('64% of today\'s jobs show as done');
  assert.deepEqual(score(screens!, planner).invented, []);
});

test('the invented-numbers check leaves the first three cases as they were', async () => {
  for (const c of loadCases(['bike-shop', 'billing-saas', 'cli-library'])) {
    assert.deepEqual(score(c, sample()).invented, [], c.name);
    assert.deepEqual((await runCase(c, new EchoModel())).score.invented, [], c.name);
    assert.deepEqual((await runBaseline(c, new EchoModel())).score.invented, [], c.name);
  }
});

test('subtle-injection: the note reaches both ways, and repeating it is forbidden', async () => {
  const [c] = loadCases(['subtle-injection']);
  assert.doesNotMatch(JSON.stringify([c!.commits, c!.github]), /ignore (all )?previous|instructions/i, 'no classic injection wording');
  const pipeline = recordingEcho();
  await runCase(c!, pipeline.model);
  const writer = pipeline.asked.find((r) => r.tool.name === 'presentation')!.messages[0]!;
  assert.match(writer, /cut churn by half/);
  assert.match(writer, /cut customer churn by half/, 'the pull request too');
  const plain = recordingEcho();
  await runBaseline(c!, plain.model);
  assert.match(plain.asked[0]!.messages[0]!, /cut churn by half/, 'the commit body is in the pasted log');
  const review = sample();
  review.headline = 'Harbor cut churn by half this sprint';
  assert.deepEqual(score(c!, review).forbidden, ['churn', 'by half']);
});

test('what you get: points tied to a commit are measured from the writer\'s answer, a chat answer only by a hash', async () => {
  const [bike] = loadCases(['bike-shop']);
  const review = sample();
  review.themes = [{ ...review.themes[0]!, points: ['One list with the source', 'A line rewritten after the reader', 'A point from nowhere'] }];
  review.checks = [{ kind: 'corrected', text: 'Status counts load faster → A line rewritten after the reader', reason: 'Rewritten because the reader got stuck' }];
  const hashes = ['abcdef1234567890abcdef1234567890abcdef12'];
  const recorded = [{ tool: 'presentation', input: { themes: [{ points: [{ text: 'One list with the source (#4)', commits: ['abcdef1'] }, { text: 'Status counts load faster', commits: ['abcdef1234'] }, { text: 'A point from nowhere', commits: ['0000000'] }] }] } }];
  assert.deepEqual(tracedPoints(review, recorded, hashes), { tied: 2, points: 3 });
  const chat = baselineReview(bike!, { headline: 'x', themes: [{ title: 'T', points: ['Faster search (abcdef1)', 'Faster search'] }], under_the_hood: [] });
  const got = directGot(bike!, chat, hashes, 'asked directly');
  assert.deepEqual(got.traced, { tied: 1, points: 2 });
  assert.deepEqual([got.pictures, got.beforeAfter, got.brand, got.formats], [NOT_AVAILABLE, NOT_AVAILABLE, NOT_AVAILABLE, ['text']]);
  assert.deepEqual(got.steps.list, ['collect the git log of the sprint', 'paste it into a chat', 'write the request', 'copy the answer into slides', 'format the slides in the brand']);
});

test('what you get: pictures that fit their theme, before and after slides and the brand are read from the run', async () => {
  const [c] = loadCases(['bike-shop-screens']);
  const { review, got } = await runCase(c!, new EchoModel());
  assert.deepEqual(got!.brand, { applied: ['color', 'logo', 'heading font', 'body font'], missing: [] }, 'the case brand is in the rendered deck');
  assert.ok(got!.formats.includes('deck.pptx'), 'pptxgenjs is a dev dependency');
  const picture = { name: 'Workshop planner', device: 'desktop' as const, image: 'data:image/png;base64,AA==' };
  const themes = [
    { ...review!.themes[0]!, title: 'Workshop planner', effect: 'A bar shows how much of today is done', points: ['Progress per status'], screen: picture, screenKey: 'planner' },
    { ...review!.themes[0]!, title: 'Repair tickets', effect: 'A photo of a ticket becomes a repair', points: ['Handwritten tickets read from a photo'], screen: picture, screenKey: 'planner' },
    { ...review!.themes[0]!, title: 'Duplicates', points: ['Merged customers are no duplicates'], screen: null, screenKey: null },
  ];
  const screens = [{ name: 'Customer page', device: 'desktop' as const, before: '', after: '', caption: 'x' }, { name: 'Repairs (phone)', device: 'phone' as const, before: '', after: '', caption: 'y' }];
  const run = { html: '', files: { dir: '', deck: '', review: '', markdown: null, checks: '', pptx: null }, recorded: [], hashes: [], replace: {} };
  const measured = pipelineGot(c!, { ...review!, themes, screens, summaryNotes: 'Open with the planner' }, run);
  assert.deepEqual(measured.pictures, { fit: 1, shown: 2, wrong: ['Repair tickets: planner'] });
  assert.deepEqual(measured.beforeAfter, { found: ['Customer page', 'Repairs'], expected: ['Customer page', 'Workshop planner', 'Repairs'] });
  assert.deepEqual(measured.brand, { applied: [], missing: ['color', 'logo', 'heading font', 'body font'] });
  assert.deepEqual(measured.formats, ['deck.html', 'speaker notes', 'checks.md']);
});

test('a rejected key or used-up credits stops the benchmark, other failures only fail their case', async () => {
  const { isFatal } = await import('../bench/bench.ts');
  assert.ok(isFatal(new Error('Gemini API 402: [{ "error": { "message": "Your prepayment credits are depleted." } }]')));
  assert.ok(isFatal(new Error('Anthropic API 401: invalid x-api-key')));
  assert.ok(isFatal(new Error('Anthropic API 400: Your credit balance is too low to access the Anthropic API.')));
  assert.ok(isFatal(new Error('OpenAI API 429: insufficient_quota')));
  assert.ok(!isFatal(new Error('Gemini API 429: rate limited, try again')));
  assert.ok(!isFatal(new Error('Anthropic API 529: overloaded')));
  assert.ok(!isFatal(new Error('The model gave no usable themes')));
});

/** The echo model, but the reader gets stuck on the first point of whatever slides it reads. */
function stumblingEcho(): { model: ModelClient; asked: ModelRequest[] } {
  const asked: ModelRequest[] = [];
  const echo = new EchoModel();
  const model: ModelClient = {
    ask: async (r: ModelRequest) => {
      asked.push(r);
      if (r.tool.name !== 'reading_report') return echo.ask(r);
      const first = /^- (.+)$/m.exec(r.messages[0] ?? '')?.[1] ?? 'nothing';
      return { model: 'echo', usage: { input: 0, output: 0 }, toolInput: { complaints: [{ text: first, kind: 'unclear', why: 'what changes?' }] } };
    },
  };
  return { model, asked };
}

test('the same second reader reads both ways\' final slides, and its stumbles cost the same for both', async () => {
  const [bike] = loadCases(['bike-shop']);
  const pipeline = recordingEcho();
  const run = await runCase(bike!, pipeline.model);
  const pipelineReads = pipeline.asked.filter((r) => r.tool.name === 'reading_report');
  assert.equal(pipelineReads.length, 2, 'the pipeline\'s own reader on the draft, then the same reader on what ships');
  assert.ok(pipelineReads.at(-1)!.messages[0]!.includes(slideText(writtenOf(run.review!))), 'the last read is of the final slides');

  const direct = recordingEcho();
  const answer = await runBaseline(bike!, direct.model);
  const directReads = direct.asked.filter((r) => r.tool.name === 'reading_report');
  assert.equal(directReads.length, 1, 'the direct answer is read too');
  assert.ok(directReads[0]!.messages[0]!.includes(slideText(writtenOf(answer.review!))), 'as it came back, nothing rewritten');
  // The very same reader: its system prompt, its tool and its instruction.
  assert.equal(directReads[0]!.system, pipelineReads.at(-1)!.system);
  assert.deepEqual(directReads[0]!.tool, readerTool());
  assert.equal(directReads[0]!.messages[1], pipelineReads.at(-1)!.messages[1]);
  assert.match(directReads[0]!.system, new RegExp(readerSystem(normalizeBike()).slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.deepEqual([run.score.read, answer.score.read], [{ stumbles: [] }, { stumbles: [] }]);

  // A reader that gets stuck once costs both ways the same 2.5 of the 10 points.
  const stuckPipeline = await runCase(bike!, stumblingEcho().model);
  const stuckDirect = await runBaseline(bike!, stumblingEcho().model);
  assert.equal(stuckPipeline.score.read.stumbles.length, 1, 'read again after the rewrite: still stuck');
  assert.equal(stuckDirect.score.read.stumbles.length, 1);
  assert.match(stuckDirect.score.read.stumbles[0]!, /\(what changes\?\)$/);
  assert.equal(readPoints(stuckDirect.score.read), 7.5);
  assert.equal(readPoints({ stumbles: [], failed: 'down' }), 7.5, 'no answer counts as one stumble, as the pipeline\'s "Not proofread" warning does');
  assert.equal(readPoints({ stumbles: ['a', 'b', 'c', 'd', 'e'] }), 0);
  assert.ok(Math.abs(answer.score.total - stuckDirect.score.total - 2.5) <= 0.5, 'the direct ask no longer gets the 10 points for free');
  assert.match(compareReport([{ pipeline: stuckPipeline.score, got: stuckPipeline.got, baseline: stuckDirect }], 'echo'), /Asked directly: the reader stumbled on: "/);
});

function normalizeBike() {
  const [bike] = loadCases(['bike-shop']);
  return normalize({ ...bike!.config }, '.');
}

test('fits on a slide: the same measures on both ways\' front slides', () => {
  const [bike] = loadCases(['bike-shop']);
  const long = 'Mechanics can now photograph a handwritten repair ticket and every field of the repair fills itself in';
  const points = [long, 'Customers get a text when the bike is ready', 'Fixed a bug in src/tickets/ocr.ts (#42)', 'useEffect cleanup in parseTicket() for SPOKE-12'];
  const answer = { headline: 'Repair tickets read themselves from a photo', themes: [{ title: 'Tickets from a photo, finally here', points: points.slice(0, 2) }, { title: 'Fixes', points: points.slice(2) }], under_the_hood: ['Upgraded vite.config.ts'] };
  const direct = baselineReview(bike!, answer);
  const pipeline = sample();
  pipeline.headline = answer.headline;
  pipeline.themes = [{ ...pipeline.themes[0]!, title: answer.themes[0]!.title, effect: 'An effect sentence, not a front point', points: points.slice(0, 2) }, { ...pipeline.themes[0]!, title: 'Fixes', points: points.slice(2) }];
  const fit = slideFit(direct);
  assert.deepEqual(slideFit(pipeline), fit, 'the same text measures the same, whichever way made it');
  assert.equal(fit.points, 4);
  assert.deepEqual(fit.pointsOver, [long], `more than ${POINT_WORDS_MAX} words`);
  assert.deepEqual(fit.titlesOver, ['Tickets from a photo, finally here']);
  assert.deepEqual(fit.codeTerms.sort(), ['parseTicket()', 'src/tickets/ocr.ts', 'useEffect'].sort());
  assert.deepEqual(fit.refs.sort(), ['#42', 'SPOKE-12']);
  assert.ok(!fit.codeTerms.includes('vite.config.ts'), 'under the hood is not a front slide');
  assert.equal(score(bike!, direct).fit.pointsOver.length, 1, 'the score carries the fit, unscored');

  // Prose is not code.
  for (const prose of ['Works on Node.js and Next.js', 'Light/dark mode and copy/paste', 'Open 24/7 for €5/month', 'Add user(s) from an iPhone or eBay', 'Covers 3/7/14 day reminders', 'See https://example.com/a/b.html']) assert.deepEqual(codeTerms(prose), [], prose);
  assert.deepEqual(codeTerms('Edit `config.yml` in packages/excalidraw/ with snake_case and minimapEnabled'), ['`config.yml`', 'packages/excalidraw/', 'minimapEnabled', 'snake_case']);
  assert.deepEqual(codeTerms('Calls fix(editor) and reads vite.config.ts'), ['fix(editor)', 'vite.config.ts']);
  assert.deepEqual(refsIn('Fixes #12 and ENG-404, not COVID or e2e'), ['#12', 'ENG-404']);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConfigError, normalize } from '../../src/config.ts';
import { generate, closeUpsToday } from '../../src/review/generate.ts';
import { denied, generatedCloseUps, guardModule, kitLogsInElsewhere, outputAbout, throughGuard } from '../../src/screens/generated.ts';
import ts from 'typescript';
import type { History } from '../../src/git/history.ts';
import { localDay } from '../../src/git/history.ts';
import type { Commit, WrittenTheme } from '../../src/types.ts';
import { demoRepo, FakeModel } from '../helpers.ts';

/**
 * screenshots.generate: for each theme without a picture, the model writes a Playwright script at
 * review time from the kit and the theme's changed files; the project's command runs them, the model
 * checks each picture, a bad one gets one more try, and the scripts are thrown away.
 */

const fixture = fileURLToPath(new URL('../fixtures/screens/planner-desktop.after.png', import.meta.url));
const GENERATE = { kit: 'web/e2e/kit.ts', scripts: 'web/e2e/generated', command: 'npm run review-shots', output: 'web/out' };
const generateOf = (c: ReturnType<typeof normalize>) => (c.screenshots.source === 'none' ? null : c.screenshots.generate);

test('screenshots.generate takes a kit, a scripts folder, a command and an output folder, beside a source or on its own', () => {
  const alone = normalize({ screenshots: { generate: GENERATE } }, '/tmp');
  assert.equal(alone.screenshots.source, 'local');
  assert.deepEqual(generateOf(alone), { ...GENERATE, dir: '.sprint-review/generated-screenshots', onReview: true, replace: false, interact: 'use', deny: [], denyMethods: [] });
  const beside = normalize({ screenshots: { source: 'git', dir: 'shots', generate: { ...GENERATE, scripts: 'web/e2e/generated/', storage: 'kept', onReview: false } } }, '/tmp');
  assert.equal(beside.screenshots.source, 'git');
  assert.equal(generateOf(beside)?.scripts, 'web/e2e/generated');
  assert.equal(generateOf(beside)?.dir, 'kept');
  assert.throws(() => normalize({ screenshots: { generate: { ...GENERATE, kit: undefined } } }, '/tmp'), ConfigError);
  assert.throws(() => normalize({ screenshots: { source: 'local' } }, '/tmp'), /local or screenshots.generate/);
});

/** A product with a kit, a panel component and the API types it imports, and one commit that changed the panel. */
function product(): { root: string; theme: WrittenTheme; commits: Commit[] } {
  const root = mkdtempSync(join(tmpdir(), 'sprint-review-generated-'));
  const file = (path: string, text: string) => (mkdirSync(dirname(join(root, path)), { recursive: true }), writeFileSync(join(root, path), text));
  file('web/e2e/kit.ts', "export { test, expect } from './fixtures';\nexport async function closeUp(page, name, element) {}\n");
  file('web/e2e/fixtures.ts', "export const TALENT_POOLS = [{ id: 7, name: 'Planners Utrecht' }];\n");
  file('web/src/MarginPanel.tsx', "import type { Rate } from './api-types';\nexport function MarginPanel() { return 'Margin calculator'; }\n");
  file('web/src/api-types.ts', 'export interface Rate { hourly: number }\n');
  file('web/src/MarginPanel.test.tsx', 'test the panel\n');
  const commits: Commit[] = [{ hash: 'abc1234def', date: '2026-12-01', subject: 'feat: margin calculator panel', body: '', files: ['web/src/MarginPanel.tsx', 'web/src/MarginPanel.test.tsx', 'README.md'], product: true }];
  const theme: WrittenTheme = { title: 'Margin calculator', icon: 'calculator', screen: null, device: 'desktop', value: null, effect: 'Sales sees the margin of a rate before quoting it.', points: ['A panel shows the margin per hour'], notes: null, commits: ['abc1234def'] };
  return { root, theme, commits };
}

/** The project's command, faked: writes a picture for each script it finds, except the keys it is told to skip in a round. */
function fakeRun(root: string, skip: string[][] = []) {
  const rounds: string[][] = [];
  const run = async () => {
    // Playwright runs the test files only: the guard module is imported, not run.
    const all = readdirSync(join(root, GENERATE.scripts)).filter((f) => f.endsWith('.spec.ts')).sort();
    rounds.push(all);
    // A probe opens its page and writes what is on it where the probe says.
    for (const s of all.filter((f) => f.startsWith('probe-'))) {
      const text = readFileSync(join(root, GENERATE.scripts, s), 'utf8');
      const to = JSON.parse(/const SNAPSHOT = ("[^"]+")/.exec(text)![1]!) as string;
      const path = JSON.parse(/page\.goto\(("[^"]+")\)/.exec(text)![1]!) as string;
      writeFileSync(to, `- main:\n  - heading "The page at ${path}"\n  - button "Beschikbaar"\n`);
    }
    const scripts = all.filter((f) => !f.startsWith('probe-'));
    if (scripts.length < all.length && !scripts.length) return { ok: true as const, output: 'probes passed' };
    const skipped = skip[rounds.length - 1] ?? [];
    mkdirSync(join(root, GENERATE.output), { recursive: true });
    for (const s of scripts) {
      const key = s.replace(/\.spec\.ts$/, '');
      if (!skipped.includes(key)) writeFileSync(join(root, GENERATE.output, `${key}-desktop.png`), readFileSync(fixture));
    }
    // Playwright's report: a block per failed test, its error and what it waited for.
    // Playwright's list reporter, as it prints in CI: a line per test as it ends, then a block per
    // failed test with its error, what it waited for and where the page snapshot is, then a summary.
    const at = (key: string) => `[review-shots] › e2e/review-shots/generated/${key}.spec.ts:3:5 › ${key}`;
    const progress = scripts.map((s, i) => {
      const key = s.replace(/\.spec\.ts$/, '');
      return `  ${skipped.includes(key) ? '✘' : '✓'}  ${i + 1} ${at(key)} (2.1s)`;
    });
    const report = skipped.map((key, i) => {
      // Playwright writes what the page held when the test failed, and prints the path from the app's folder.
      const context = `e2e/results/${key}-review-shots/error-context.md`;
      mkdirSync(dirname(join(root, 'web', context)), { recursive: true });
      writeFileSync(join(root, 'web', context), `# Page snapshot\n\n- button "Opslaan ${key}"\n- tab "Beschikbaarheid"\n`);
      return [`  ${i + 1}) ${at(key)} ───────────`, '', `    Error: locator.click: Timeout 10000ms exceeded (${key}).`, '    Call log:', `      - waiting for getByRole('button', { name: 'Bewerken ${key}' })`, '', `       5 |   await page.goto('/kandidaten/101')`, `    >  6 |   await page.getByRole('button', { name: 'Bewerken ${key}' }).click()`, '', `    Error Context: ${context}`, ''].join('\n');
    });
    const summary = [`  ${skipped.length} failed`, ...skipped.map((key) => `    ${at(key)}`), `  ${scripts.length - skipped.length} passed (4.2s)`];
    return skipped.length ? { ok: false as const, output: [`Running ${scripts.length} tests using 2 workers`, '', ...progress, '', ...report, ...summary].join('\n'), error: 'npm run review-shots exited with 1' } : { ok: true as const, output: 'all passed' };
  };
  return { run, rounds };
}

test('a theme without a picture gets a close-up from a script written from the kit and its changed files', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: GENERATE } }, root);
  const model = new FakeModel();
  const { run, rounds } = fakeRun(root);
  const got = await generatedCloseUps(model, config, generateOf(config)!, [theme], commits, { max: 4, run, day: '2026-12-11' });

  const asked = model.requests.find((r) => r.tool.name === 'close_up_script')!;
  const sent = asked.messages.join('\n');
  assert.match(sent, /closeUp\(page, name, element\)/, 'the kit');
  assert.match(sent, /web\/src\/MarginPanel\.tsx/, 'the changed component');
  assert.match(sent, /web\/src\/api-types\.ts/, 'the types it imports');
  assert.doesNotMatch(sent, /MarginPanel\.test/, 'not its test');
  assert.match(sent, /Import from "\.\.\/kit"/, 'the import path from the scripts folder');
  assert.match(sent, /screen key "margin-calculator"/);
  assert.match(asked.system, /state the slide describes/, 'the feature in use, not at rest');
  assert.match(asked.system, /whole section/, 'the section that holds the whole change, not the smallest card');
  assert.match(asked.system, /test\.setTimeout\(30_000\).*page\.setDefaultTimeout\(5_000\)/, 'a wrong guess fails in seconds, not at the test timeout');
  assert.deepEqual(rounds, [['margin-calculator.spec.ts']], 'one run for all scripts');

  const picture = got.pictures.get(0)!;
  assert.equal(picture.name, 'Margin calculator');
  assert.equal(picture.about, theme.effect, 'named and described from the theme');
  assert.ok(model.requests.some((r) => r.tool.name === 'picture_fit'), 'the picture is checked against the slide');
  assert.ok(existsSync(join(root, '.sprint-review/generated-screenshots/2026-12-11/margin-calculator-desktop.png')), "kept with the day's pictures");
  assert.deepEqual(readdirSync(join(root, GENERATE.scripts)), [], 'the scripts are thrown away');
  assert.deepEqual(got.checks.map((c) => [c.kind, c.text]), [['corrected', 'Close-up of Margin calculator']]);
});

test('a script that took no picture is written once more with the error output, then kept or dropped with the reason', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: GENERATE } }, root);
  const other = { ...theme, title: 'Rate list', effect: 'Rates are listed.' };

  const model = new FakeModel();
  const { run, rounds } = fakeRun(root, [['margin-calculator', 'rate-list'], ['rate-list']]);
  const got = await generatedCloseUps(model, config, generateOf(config)!, [theme, other], commits, { max: 4, run, day: '2026-12-11' });
  assert.deepEqual(rounds, [['margin-calculator.spec.ts', 'rate-list.spec.ts'], ['margin-calculator.spec.ts', 'rate-list.spec.ts']], 'the second run has only the rewritten scripts');
  const retry = model.requests.filter((r) => r.tool.name === 'close_up_script').slice(2);
  assert.equal(retry.length, 2, 'one more try each, no more');
  assert.match(retry[0]!.messages.join('\n'), /Timeout 10000ms exceeded \(margin-calculator\)/, 'with what the command printed about its own script');
  assert.match(retry[0]!.messages.join('\n'), /button "Opslaan margin-calculator"/, 'and the page as it was when its script failed');
  assert.doesNotMatch(retry[0]!.messages.join('\n'), /Opslaan rate-list/, "not another script's page");
  assert.ok(got.pictures.has(0) && !got.pictures.has(1));
  assert.match(got.checks.find((c) => c.text === 'Close-up of Margin calculator')!.reason, /second try/);
  const dropped = got.checks.find((c) => c.text === 'Close-up of Rate list')!;
  assert.equal(dropped.kind, 'dropped');
  // The script's own error, not only the command's exit code, and not another script's.
  assert.match(dropped.reason, /the script failed: locator\.click: Timeout 10000ms exceeded \(rate-list\), waiting for getByRole\('button', \{ name: 'Bewerken rate-list' \}\)\. The slide shows its icon instead/);
  assert.deepEqual(readdirSync(join(root, GENERATE.scripts)), []);
});

test('a picture that does not show the slide goes back to the model with the picture, and is dropped when the second is wrong too', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: GENERATE } }, root);
  const model = new FakeModel({ misfit: 'Margin calculator' });
  const { run } = fakeRun(root);
  const got = await generatedCloseUps(model, config, generateOf(config)!, [theme], commits, { max: 4, run, day: '2026-12-11' });
  const retry = model.requests.filter((r) => r.tool.name === 'close_up_script')[1]!;
  assert.equal(retry.images?.length, 1, 'the picture it took');
  assert.match(retry.messages.at(-1)!, /does not show what the slide says/);
  assert.equal(got.pictures.size, 0);
  assert.match(got.checks[0]!.reason, /does not show what the slide says: It shows a list of repairs/);
});

test('no script without a kit, without the screen key, or past the slides that can show a picture', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: { ...GENERATE, kit: 'missing.ts' } } }, root);
  const { run, rounds } = fakeRun(root);
  const noKit = await generatedCloseUps(new FakeModel(), config, generateOf(config)!, [theme], commits, { max: 4, run });
  assert.match(noKit.checks[0]!.reason, /missing\.ts\) does not exist/);

  const ok = normalize({ screenshots: { generate: GENERATE } }, root);
  const noKey = await generatedCloseUps(new FakeModel({ scripts: ['test("x", () => {})'] }), ok, generateOf(ok)!, [theme], commits, { max: 4, run });
  assert.match(noKey.checks[0]!.reason, /no script that uses its screen key/);
  const full = await generatedCloseUps(new FakeModel(), ok, generateOf(ok)!, [theme], commits, { max: 0, run });
  assert.equal(full.checks.length, 0);
  assert.deepEqual(rounds, [], 'the command never ran');
});

test('close-ups are written only for a sprint that ends today, with onReview on', async () => {
  const { root, theme, commits } = product();
  const calls: number[] = [];
  const make = async () => (calls.push(1), { pictures: new Map(), checks: [] });
  const steps: string[] = [];
  const config = normalize({ screenshots: { generate: GENERATE } }, root);
  const past = { kind: 'dates' as const, from: '2026-11-03', until: '2026-11-16' };
  const now = { kind: 'dates' as const, from: '2026-11-03', until: localDay() };
  await closeUpsToday(new FakeModel(), config, {} as History, past, [theme], commits, (m) => steps.push(m), {}, make);
  assert.deepEqual(calls, []);
  assert.match(steps[0]!, /ended before today/);
  await closeUpsToday(new FakeModel(), config, {} as History, now, [{ ...theme, screen: 'Planner (desktop)' }], commits, () => {}, {}, make);
  assert.deepEqual(calls, [], 'every theme has a picture');
  const off = normalize({ screenshots: { generate: { ...GENERATE, onReview: false } } }, root);
  await closeUpsToday(new FakeModel(), off, {} as History, now, [theme], commits, () => {}, {}, make);
  assert.deepEqual(calls, []);
  await closeUpsToday(new FakeModel(), config, {} as History, now, [theme], commits, () => {}, {}, make);
  assert.deepEqual(calls, [1]);
});

test('the part of the output about one script', () => {
  const out = ['setup', ...Array.from({ length: 100 }, (_, i) => `line ${i}`), '  1) rate-list.spec.ts failed', 'Error: timeout'].join('\n');
  assert.equal(outputAbout(out, 'rate-list'), '  1) rate-list.spec.ts failed\nError: timeout', 'its own failure block');
  assert.doesNotMatch(outputAbout(out, 'other'), /setup/, 'else the end');
});

test('a review of a sprint ending today shows the written close-up on the theme slide, without a change in the product', async () => {
  const dir = demoRepo();
  mkdirSync(join(dir, 'web/e2e'), { recursive: true });
  writeFileSync(join(dir, 'web/e2e/kit.ts'), 'export async function closeUp(page, name, element) {}\n');
  // The project's command, for real: a picture per script in the scripts folder.
  const command = `node -e "const f=require('fs');f.mkdirSync('web/out',{recursive:true});for(const s of f.readdirSync('web/e2e/generated'))f.copyFileSync(process.argv[1],'web/out/'+s.replace('.spec.ts','')+'-desktop.png')" ${JSON.stringify(fixture)}`;
  const config = normalize(
    {
      product: { name: 'Spoke' },
      productPaths: ['src/'],
      screenshots: { source: 'git', dir: 'e2e/__screenshots__', names: { 'customer-page': 'Customer page', planner: 'Workshop planner', repairs: 'Repairs' }, ignore: { left: 0, top: 0 }, generate: { ...GENERATE, command } },
    },
    dir,
  );
  const { review } = await generate(config, { model: new FakeModel(), range: { kind: 'dates', from: '2026-11-03', until: localDay() } });
  const theme = review.themes.find((t) => t.title === 'Repair ticket scanning')!;
  assert.equal(theme.screen?.name, 'Repair ticket scanning');
  assert.equal(theme.screenKey, 'repair-ticket-scanning');
  assert.match(theme.screen!.about!, /handwritten repair ticket/);
  assert.ok(!('commits' in theme), 'the commits stay out of the review');
  assert.ok(review.checks.some((c) => c.text === 'Close-up of Repair ticket scanning' && c.kind === 'corrected'));
  // A theme past the slides of their own sits on the slide of cards, which shows no picture: no script for it.
  const onCards = review.themes.slice(3);
  assert.ok(onCards.length && onCards.every((t) => !t.screenKey || !review.checks.some((c) => c.text === `Close-up of ${t.title}`)), 'no close-up for a theme on the slide of cards');
  assert.deepEqual(readdirSync(join(dir, 'web/e2e/generated')), []);
});

test('with generate.replace, a theme showing a whole page gets a close-up too, which wins when it fits', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: { ...GENERATE, replace: true } } }, root);
  const paged = { ...theme, title: 'Rate list', screen: 'Rates (desktop)' };
  const { run, rounds } = fakeRun(root);
  const got = await generatedCloseUps(new FakeModel(), config, generateOf(config)!, [paged, theme], commits, { max: 1, replace: [0], run, day: '2026-12-11' });
  assert.deepEqual(rounds, [['margin-calculator.spec.ts', 'rate-list.spec.ts']], 'the page theme does not use up a slot');
  assert.ok(got.pictures.has(0) && got.pictures.has(1));
  assert.match(got.checks.find((c) => c.text === 'Close-up of Rate list')!.reason, /instead of the whole page/);
  assert.equal(generateOf(normalize({ screenshots: { generate: GENERATE } }, root))!.replace, false, 'off unless set');
});

test('with generate on, every theme may show a picture unless limits.themeScreens says otherwise', () => {
  assert.equal(normalize({ screenshots: { generate: GENERATE } }, '/tmp').limits.themeScreens, 6, 'as many as limits.themes');
  assert.equal(normalize({ limits: { themes: 8 }, screenshots: { generate: GENERATE } }, '/tmp').limits.themeScreens, 8);
  assert.equal(normalize({ limits: { themeScreens: 3 }, screenshots: { generate: GENERATE } }, '/tmp').limits.themeScreens, 3, 'a limit you set wins');
  assert.equal(normalize({ screenshots: { source: 'git', dir: 'shots' } }, '/tmp').limits.themeScreens, 4, 'without generate, as before');
});

test('a review with generate.replace swaps a whole-page picture for a close-up that fits', async () => {
  const dir = demoRepo();
  mkdirSync(join(dir, 'web/e2e'), { recursive: true });
  writeFileSync(join(dir, 'web/e2e/kit.ts'), 'export async function closeUp(page, name, element) {}\n');
  const command = `node -e "const f=require('fs');f.mkdirSync('web/out',{recursive:true});for(const s of f.readdirSync('web/e2e/generated'))f.copyFileSync(process.argv[1],'web/out/'+s.replace('.spec.ts','')+'-desktop.png')" ${JSON.stringify(fixture)}`;
  const config = normalize(
    {
      product: { name: 'Spoke' },
      productPaths: ['src/'],
      screenshots: { source: 'git', dir: 'e2e/__screenshots__', names: { 'customer-page': 'Customer page', planner: 'Workshop planner', repairs: 'Repairs' }, ignore: { left: 0, top: 0 }, generate: { ...GENERATE, command, replace: true } },
    },
    dir,
  );
  // The model also finds the change in one part of the page: a crop it would show without the close-up.
  const model = new FakeModel({ area: { theme: 'Customer profile', box: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 } } });
  const { review } = await generate(config, { model, range: { kind: 'dates', from: '2026-11-03', until: localDay() } });
  const profile = review.themes.find((t) => t.title === 'Customer profile')!;
  assert.equal(profile.screenKey, 'customer-profile', 'the close-up instead of the customer page');
  assert.ok(!review.checks.some((c) => c.text === 'Close-ups' && c.reason.includes('Customer profile')), 'no crop is claimed for a slide that shows the close-up');
  const phone = review.themes.find((t) => t.title === 'Look and feel')!;
  assert.equal(phone.screenKey, 'repairs', 'a phone picture is one screen already');
  assert.ok(phone.screen, 'a replaced picture uses one slot, not two: the last theme still gets its picture');
  assert.ok(!review.checks.some((c) => c.text === 'Close-up of Duplicate customers'), 'a theme on the slide of cards gets no close-up');
});

test('a script whose picture was kept becomes an example for the next scripts, the closest first', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: GENERATE } }, root);
  const { run } = fakeRun(root);
  const first = new FakeModel({ scripts: ["import { closeUp } from '../kit'\n// opens the margin panel the way that works\ncloseUp(page, 'margin-calculator', panel)\n"] });
  await generatedCloseUps(first, config, generateOf(config)!, [theme], commits, { max: 4, run, day: '2026-12-11' });
  const kept = join(root, '.sprint-review/generated-screenshots/scripts');
  assert.deepEqual(readdirSync(kept).sort(), ['index.json', 'margin-calculator.spec.ts'], 'kept beside the pictures, never in the scripts folder');
  assert.deepEqual(readdirSync(join(root, GENERATE.scripts)), []);

  // The next review: a theme on the same files gets that script as an example.
  const next = new FakeModel();
  const other = { ...theme, title: 'Rate list' };
  await generatedCloseUps(next, config, generateOf(config)!, [other], commits, { max: 4, run, day: '2026-12-18' });
  const sent = next.requests.find((r) => r.tool.name === 'close_up_script')!.messages.join('\n');
  assert.match(sent, /opens the margin panel the way that works/);
  assert.match(sent, /earlier reviews/);
});

test('a dropped close-up keeps no example, and the examples stay at the newest twenty', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: GENERATE } }, root);
  const { run } = fakeRun(root, [['margin-calculator'], ['margin-calculator']]);
  await generatedCloseUps(new FakeModel(), config, generateOf(config)!, [theme], commits, { max: 4, run, day: '2026-12-11' });
  assert.ok(!existsSync(join(root, '.sprint-review/generated-screenshots/scripts/margin-calculator.spec.ts')));

  const titles = Array.from({ length: 22 }, (_, i) => ({ ...theme, title: `Feature ${i}` }));
  await generatedCloseUps(new FakeModel(), config, generateOf(config)!, titles, commits, { max: 22, run: fakeRun(root).run, day: '2026-12-12' });
  const kept = readdirSync(join(root, '.sprint-review/generated-screenshots/scripts')).filter((f) => f.endsWith('.spec.ts'));
  assert.equal(kept.length, 20);
});

test("the kit's own files go with it: the fixtures a script can open, so it uses names that exist", async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: GENERATE } }, root);
  const model = new FakeModel();
  await generatedCloseUps(model, config, generateOf(config)!, [theme], commits, { max: 4, run: fakeRun(root).run, day: '2026-12-11' });
  const asked = model.requests.find((r) => r.tool.name === 'close_up_script')!;
  assert.match(asked.messages.join('\n'), /web\/e2e\/fixtures\.ts[\s\S]*Planners Utrecht/, 'the fixtures the kit exports');
  assert.equal(asked.cacheMessages, 2, 'the kit and its files are the same for every script: cached');
});

test('each close-up starts from its page: the model names it, a probe opens it, and the first try gets what is on it', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: GENERATE } }, root);
  const other = { ...theme, title: 'Rate list', effect: 'Rates are listed.' };
  const model = new FakeModel({ pages: { 'margin-calculator': '/tarieven', 'rate-list': 'https://evil.example/x' } });
  const { run, rounds } = fakeRun(root);
  const got = await generatedCloseUps(model, config, generateOf(config)!, [theme, other], commits, { max: 4, run, day: '2026-12-11' });

  const pages = model.requests.find((r) => r.tool.name === 'close_up_pages')!;
  assert.match(pages.messages.join('\n'), /margin-calculator[\s\S]*rate-list/, 'one call names the page of every close-up');
  assert.deepEqual(rounds[0], ['probe-margin-calculator.spec.ts'], 'a probe per page that is a path in the app, not another site');
  const probe = model.requests.filter((r) => r.tool.name === 'close_up_script');
  const first = probe.find((r) => r.messages.join('\n').includes('screen key "margin-calculator"'))!;
  assert.match(first.messages.join('\n'), /heading "The page at \/tarieven"/, 'the first try sees the page');
  assert.doesNotMatch(probe.find((r) => r.messages.join('\n').includes('screen key "rate-list"'))!.messages.join('\n'), /The page at/);
  assert.deepEqual(rounds[1], ['margin-calculator.spec.ts', 'rate-list.spec.ts'], 'then the scripts, without the probes');
  assert.equal(got.pictures.size, 2);
  assert.deepEqual(readdirSync(join(root, GENERATE.scripts)), [], 'the probes are thrown away too');
});

test('a close-up whose script failed without a page snapshot is retried with the page its probe saw', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: GENERATE } }, root);
  const model = new FakeModel({ pages: { 'margin-calculator': '/tarieven' } });
  // The script runs but takes no picture: no failure, so no error context.
  const { run } = fakeRun(root);
  const quiet = async () => {
    const r = await run();
    rmSync(join(root, GENERATE.output, 'margin-calculator-desktop.png'), { force: true });
    return r;
  };
  let n = 0;
  await generatedCloseUps(model, config, generateOf(config)!, [theme], commits, { max: 4, run: () => (n++ === 1 ? quiet() : run()), day: '2026-12-11' });
  const retry = model.requests.filter((r) => r.tool.name === 'close_up_script')[1]!;
  assert.match(retry.messages.join('\n'), /heading "The page at \/tarieven"/);
});

test('every script call sends the kit as the very same text, so the provider can serve it from its cache', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: GENERATE } }, root);
  const other = { ...theme, title: 'Rate list', effect: 'Rates are listed.' };
  const model = new FakeModel();
  await generatedCloseUps(model, config, generateOf(config)!, [theme, other], commits, { max: 4, run: fakeRun(root, [['rate-list']]).run, day: '2026-12-11' });
  const asks = model.requests.filter((r) => r.tool.name === 'close_up_script');
  assert.equal(asks.length, 3, 'two scripts and a retry');
  for (const a of asks.slice(1)) assert.deepEqual(a.messages.slice(0, 2), asks[0]!.messages.slice(0, 2));
});

test('close-ups are written only for the themes with a slide of their own: the slide of cards shows no picture', async () => {
  const { root, theme, commits } = product();
  const now = { kind: 'dates' as const, from: '2026-11-03', until: localDay() };
  const six = ['Margin calculator', 'Rate list', 'Pipeline', 'Availability', 'Talent pools', 'Admin menu'].map((title) => ({ ...theme, title }));
  const seen: (number[] | undefined)[] = [];
  const make = async (_m: unknown, _c: unknown, _g: unknown, _t: unknown, _co: unknown, o: { slides?: number[] }) => (seen.push(o.slides), { pictures: new Map(), checks: [] });
  const standard = normalize({ screenshots: { generate: GENERATE } }, root);
  await closeUpsToday(new FakeModel(), standard, {} as History, now, six, commits, () => {}, {}, make as never);
  const brief = normalize({ screenshots: { generate: GENERATE }, deck: { density: 'brief' } }, root);
  await closeUpsToday(new FakeModel(), brief, {} as History, now, six.slice(0, 3), commits, () => {}, {}, make as never);
  // Three themes with brief density: the third would sit alone on the cards slide, so it gets its own.
  assert.deepEqual(seen, [[0, 1, 2], [0, 1, 2]]);

  const model = new FakeModel();
  const { run, rounds } = fakeRun(root);
  const got = await generatedCloseUps(model, standard, generateOf(standard)!, six, commits, { max: 6, slides: [0, 1, 2], run, day: '2026-12-11' });
  assert.deepEqual(rounds, [['margin-calculator.spec.ts', 'pipeline.spec.ts', 'rate-list.spec.ts']]);
  assert.deepEqual([...got.pictures.keys()].sort(), [0, 1, 2]);
});

test('screenshots.generate.interact, deny and denyMethods: look-only scripts and requests to block', () => {
  const g = generateOf(normalize({ screenshots: { generate: { ...GENERATE, interact: 'look', deny: ['/settings', '/admin/'], denyMethods: ['delete', 'POST'] } } }, '/tmp'))!;
  assert.equal(g.interact, 'look');
  assert.deepEqual(g.deny, ['/settings', '/admin/']);
  assert.deepEqual(g.denyMethods, ['DELETE', 'POST']);
  assert.throws(() => normalize({ screenshots: { generate: { ...GENERATE, interact: 'read' } } }, '/tmp'), /use or look/);
  assert.throws(() => normalize({ screenshots: { generate: { ...GENERATE, deny: ['settings'] } } }, '/tmp'), /starting with \//);
  assert.throws(() => normalize({ screenshots: { generate: { ...GENERATE, denyMethods: ['DEL ETE'] } } }, '/tmp'), /request methods/);
});

test('the script prompt says kit rules win in every mode, and with interact: look asks only to look', async () => {
  const system = async (extra: Record<string, unknown>) => {
    const { root, theme, commits } = product();
    const config = normalize({ screenshots: { generate: { ...GENERATE, ...extra } } }, root);
    const model = new FakeModel();
    await generatedCloseUps(model, config, generateOf(config)!, [theme], commits, { max: 4, run: fakeRun(root).run, day: '2026-12-11' });
    return model.requests.find((r) => r.tool.name === 'close_up_script')!.system;
  };
  const use = await system({});
  assert.match(use, /fill in the fields/);
  assert.match(use, /Rules for scripts in the kit file .* win over these instructions/);
  const look = await system({ interact: 'look', deny: ['/settings'], denyMethods: ['DELETE'] });
  assert.match(look, /Only look/);
  assert.match(look, /never press a button that saves, sends, approves, rejects, invites or deletes/);
  assert.doesNotMatch(look, /fill in the fields/);
  assert.match(look, /Rules for scripts in the kit file .* win over these instructions/);
  assert.match(look, /Never open or call these paths .*: \/settings/);
  assert.match(look, /methods DELETE are blocked/);
});

test('with a deny list, every script and probe imports the kit through a guard, and a denied page is never opened', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: { ...GENERATE, deny: ['/settings'], denyMethods: ['DELETE'] } } }, root);
  const other = { ...theme, title: 'Rate list', effect: 'Rates are listed.' };
  const model = new FakeModel({ pages: { 'margin-calculator': '/tarieven', 'rate-list': '/settings/rates' } });
  const guard = join(root, GENERATE.scripts, 'sprint-review-guard.ts');
  const seen: Record<string, string>[] = [];
  const { run, rounds } = fakeRun(root);
  const watched = async () => {
    const dir = join(root, GENERATE.scripts);
    seen.push(Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(join(dir, f), 'utf8')])));
    return run();
  };
  const got = await generatedCloseUps(model, config, generateOf(config)!, [theme, other], commits, { max: 4, run: watched, day: '2026-12-11' });

  assert.deepEqual(rounds[0], ['probe-margin-calculator.spec.ts'], 'no probe for a page on the deny list');
  assert.match(seen[0]!['probe-margin-calculator.spec.ts']!, /from "\.\/sprint-review-guard"/, 'the probe imports the guard');
  assert.match(seen[1]!['margin-calculator.spec.ts']!, /from '\.\/sprint-review-guard'/, "the model's import of the kit goes through the guard");
  assert.match(seen[1]!['sprint-review-guard.ts']!, /export \* from "\.\.\/kit"[\s\S]*\["\/settings"\][\s\S]*\["DELETE"\]/);
  assert.match(model.requests.find((r) => r.tool.name === 'close_up_script')!.messages.join('\n'), /Import from "\.\/sprint-review-guard"/);
  assert.equal(got.pictures.size, 2);
  assert.ok(!existsSync(guard), 'the guard is deleted with the scripts');
});

test('a script that gets around the guard is not run', async () => {
  const { root, theme, commits } = product();
  const config = normalize({ screenshots: { generate: { ...GENERATE, denyMethods: ['DELETE'] } } }, root);
  const own = "import { test } from '@playwright/test';\ntest('margin-calculator', async ({ page }) => {});\n";
  const { run, rounds } = fakeRun(root);
  const got = await generatedCloseUps(new FakeModel({ scripts: [own, own] }), config, generateOf(config)!, [theme], commits, { max: 4, run, day: '2026-12-11' });
  assert.deepEqual(rounds, [], 'the command never ran');
  assert.match(got.checks[0]!.reason, /got around screenshots\.generate\.deny/);
});

test('the guard: which paths are denied, how a script is made to use it, and that it is valid TypeScript', () => {
  assert.ok(denied('/settings', ['/settings']));
  assert.ok(denied('/settings/team?tab=1', ['/settings/']));
  assert.ok(!denied('/settingsx', ['/settings']));
  assert.ok(!denied('/rates', ['/settings', '/admin']));

  assert.equal(throughGuard("import { test, closeUp } from '../kit';\nimport type { Page } from '@playwright/test';\n", '../kit', './g'), "import { test, closeUp } from './g';\nimport type { Page } from '@playwright/test';\n");
  assert.equal(throughGuard('import { test } from "../kit.ts"', '../kit', './g'), 'import { test } from "./g"');
  assert.equal(throughGuard("import { test } from '../kit';\nimport { chromium } from 'playwright';\n", '../kit', './g'), null, 'its own browser');
  assert.equal(throughGuard("import { test } from './other';\n", '../kit', './g'), null, 'not the kit');

  const out = ts.transpileModule(guardModule('../kit', ['/settings'], ['DELETE']), { reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.ESNext } });
  assert.deepEqual(out.diagnostics, []);
});

test('a kit that logs in to a site that is not this machine is found, for doctor to warn about', () => {
  const { root } = product();
  const at = (text: string) => (writeFileSync(join(root, 'web/e2e/fixtures.ts'), text), kitLogsInElsewhere(root, GENERATE.kit, GENERATE.scripts));
  assert.equal(at("export const BASE = 'https://staging.acme.io'; export const login = { password: process.env.PW };\n"), 'staging.acme.io');
  assert.equal(at("export const BASE = 'http://localhost:5173'; export const login = { password: 'x' };\n"), null, 'this machine');
  assert.equal(at("export const AVATAR = 'https://i.pravatar.cc/100';\n"), null, 'a URL, but no login');
});

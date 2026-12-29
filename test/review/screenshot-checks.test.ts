import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from '../../src/config.ts';
import { captureToday, generate, localToday } from '../../src/review/generate.ts';
import { CaptureError } from '../../src/screens/capture.ts';
import { doctorChecks } from '../../src/surfaces/doctor.ts';
import { localDay, type History } from '../../src/git/history.ts';
import { demoRepo, FakeModel } from '../helpers.ts';

/**
 * Screenshots that were asked for but not taken show outside the log: as a check in checks.md
 * (the job summary, the editor), and with screenshots.required they fail the run. doctor says
 * when the browser can't start.
 */

const today = { kind: 'dates' as const, from: '2026-01-01', until: localDay() };
const CAPTURE = { source: 'capture', pages: { app: '/', rates: '/rates' }, storage: 'shots' };

test('a browser that cannot start is a warning in the checks, not only a line in the log', async () => {
  const dir = demoRepo();
  const config = normalize({ screenshots: CAPTURE }, dir);
  const steps: string[] = [];
  const failing = async () => {
    throw new CaptureError('Could not start the browser: browserType.launch: Executable doesn\'t exist at /home/runner/.cache/ms-playwright/chromium_headless_shell-1259/x');
  };
  const checks = await captureToday(config, {} as History, today, (m) => steps.push(m), failing);
  assert.match(steps.at(-1)!, /^Screenshots not taken: Could not start the browser/, 'still in the log');
  assert.equal(checks.length, 1);
  assert.equal(checks[0]!.kind, 'warning');
  assert.equal(checks[0]!.text, 'Screenshots not taken');
  assert.match(checks[0]!.reason, /Could not start the browser[\s\S]*Executable doesn't exist/);
});

test('pages that capture skipped are named in a warning', async () => {
  const dir = demoRepo();
  const config = normalize({ screenshots: CAPTURE }, dir);
  const day = localDay();
  const some = async () => [join(dir, 'shots', day, 'app-desktop.png')];
  const checks = await captureToday(config, {} as History, today, () => {}, some);
  assert.equal(checks.length, 1);
  assert.equal(checks[0]!.text, 'Some screenshots not taken');
  assert.match(checks[0]!.reason, /1 of 2[\s\S]*rates \(desktop\)/);
  assert.deepEqual(await captureToday(normalize({ screenshots: { ...CAPTURE, storage: 'other' } }, dir), {} as History, today, () => {}, async () => [join(dir, 'other', day, 'app-desktop.png'), join(dir, 'other', day, 'rates-desktop.png')]), [], 'all taken: no check');
});

test("a local command that fails is a warning in the checks", async () => {
  const dir = demoRepo();
  const config = normalize({ screenshots: { local: { command: 'x', output: 'out' } } }, dir);
  const checks = await localToday(config, {} as History, today, () => {}, async () => {
    throw new Error('the command exited with 1');
  });
  assert.deepEqual(checks.map((c) => [c.kind, c.text]), [['warning', 'Screenshots not taken']]);
  assert.match(checks[0]!.reason, /exited with 1/);
});

test('a review whose screenshots failed says so in checks.md, and screenshots.required fails the run before any model call', async () => {
  const dir = demoRepo();
  const screenshots = { local: { command: 'node -e "process.exit(1)"', output: 'out' } };
  const { review } = await generate(normalize({ productPaths: ['src/'], screenshots }, dir), { model: new FakeModel(), range: today });
  const texts = review.checks.filter((c) => c.kind === 'warning').map((c) => c.text);
  assert.ok(texts.includes('Screenshots not taken'), texts.join(', '));
  assert.ok(texts.includes('No screenshots in the deck'), 'screenshots were set up, but the deck has none');

  const model = new FakeModel();
  await assert.rejects(generate(normalize({ productPaths: ['src/'], screenshots: { ...screenshots, required: true } }, dir), { model, range: today }), (e: unknown) => e instanceof CaptureError && /screenshots\.required[\s\S]*exited with 1/.test((e as Error).message));
  assert.equal(model.requests.length, 0, 'nothing paid for');
});

test('screenshots.required does not fail a deck whose pictures were taken but fit no slide', async () => {
  const dir = demoRepo();
  const folder = join(dir, 'shots', localDay());
  mkdirSync(folder, { recursive: true });
  // A screen no theme is about: the writer picks no picture.
  copyFileSync(fileURLToPath(new URL('../fixtures/screens/planner-desktop.after.png', import.meta.url)), join(folder, 'unrelated-desktop.png'));
  const steps: string[] = [];
  const screenshots = { source: 'capture', pages: { unrelated: '/' }, storage: 'shots', required: true };
  const { review } = await generate(normalize({ productPaths: ['src/'], screenshots }, dir), { model: new FakeModel(), range: today, onStep: (m) => steps.push(m) });
  assert.ok(!review.themes.some((t) => t.screen), 'no slide shows it');
  assert.ok(review.checks.some((c) => c.kind === 'warning' && c.text === 'No screenshots in the deck'));
  assert.ok(steps.some((m) => /^No screenshots in the deck/.test(m)), 'also in the log');
});

test('a usage file that is set but missing is a warning, not silence', async () => {
  const dir = demoRepo();
  const { review } = await generate(normalize({ productPaths: ['src/'], usage: 'usage.json' }, dir), { model: new FakeModel(), range: today });
  const check = review.checks.find((c) => c.text === 'Usage numbers not found');
  assert.ok(check, review.checks.map((c) => c.text).join(', '));
  assert.match(check.reason, /usage\.json/);
  writeFileSync(join(dir, 'usage.json'), '[]');
  const again = await generate(normalize({ productPaths: ['src/'], usage: 'usage.json' }, dir), { model: new FakeModel(), range: today });
  assert.ok(!again.review.checks.some((c) => c.text === 'Usage numbers not found'));
});

test('screenshots.required is read from the config', () => {
  const off = normalize({ screenshots: CAPTURE }, '/tmp').screenshots;
  assert.ok(off.source !== 'none' && off.required === false, 'off by default');
  const on = normalize({ screenshots: { ...CAPTURE, required: true } }, '/tmp').screenshots;
  assert.ok(on.source !== 'none' && on.required);
  assert.throws(() => normalize({ screenshots: { ...CAPTURE, required: 'yes' } }, '/tmp'), /screenshots\.required/);
});

test('doctor starts the browser for capture, and gives the fix when it cannot', async () => {
  const dir = demoRepo();
  const config = normalize({ screenshots: CAPTURE }, dir);
  const before = process.env.SPRINT_REVIEW_CHROME;
  process.env.SPRINT_REVIEW_CHROME = join(dir, 'no-such-chrome');
  try {
    const line = (await doctorChecks(config, dir, {})).find((l) => /browser/i.test(l.text));
    assert.equal(line?.ok, false, line?.text);
    assert.match(line!.fix ?? '', /npx playwright install --with-deps chromium/);
  } finally {
    if (before === undefined) delete process.env.SPRINT_REVIEW_CHROME;
    else process.env.SPRINT_REVIEW_CHROME = before;
  }
  const ok = (await doctorChecks(config, dir, {})).find((l) => /browser/i.test(l.text));
  assert.ok(ok?.ok, `with Chrome installed: ${ok?.text} ${ok?.fix ?? ''}`);
});

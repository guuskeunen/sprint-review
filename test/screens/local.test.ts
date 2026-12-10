import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConfigError, normalize } from '../../src/config.ts';
import { History } from '../../src/git/history.ts';
import { screens } from '../../src/screens/screenshots.ts';
import { takeLocal } from '../../src/screens/local.ts';
import { localToday } from '../../src/review/generate.ts';

/**
 * screenshots.local: pictures a project's own script takes (Playwright with test data, say), kept
 * on this machine one folder per day, never in git or CI. They sit beside the main source's pictures.
 */

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/screens/${name}.png`, import.meta.url));
const labels = { phone: 'phone', desktop: 'desktop' };
const range = { kind: 'dates' as const, from: '2026-11-03', until: '2026-11-16' };
const localOf = (c: ReturnType<typeof normalize>) => (c.screenshots.source === 'none' ? null : c.screenshots.local);

test('screenshots.local takes a command and the folder it writes to, beside a source or on its own', () => {
  const both = normalize({ screenshots: { source: 'folder', before: 'b', after: 'a', local: { command: 'npm run shots', output: 'web/shots' } } }, '/tmp');
  assert.equal(both.screenshots.source, 'folder');
  assert.deepEqual(localOf(both), { command: 'npm run shots', output: 'web/shots', dir: '.sprint-review/local-screenshots', onReview: true });
  const alone = normalize({ screenshots: { local: { command: 'npm run shots', output: 'web/shots', storage: 'shots-kept', onReview: false } } }, '/tmp');
  assert.equal(alone.screenshots.source, 'local');
  assert.equal(localOf(alone)?.dir, 'shots-kept');
  assert.throws(() => normalize({ screenshots: { local: { output: 'web/shots' } } }, '/tmp'), ConfigError);
  assert.throws(() => normalize({ screenshots: { local: { command: 'npm run shots' } } }, '/tmp'), ConfigError);
});

test("takeLocal runs the command and keeps the pictures it wrote in the day's folder", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-review-local-'));
  const write = `node -e "const f=require('fs');f.mkdirSync('out',{recursive:true});f.copyFileSync(process.argv[1],'out/rates-desktop.png');f.writeFileSync('out/notes.txt','x')" ${JSON.stringify(fixture('planner-desktop.after'))}`;
  const files = await takeLocal({ command: write, output: 'out', dir: 'kept', onReview: true }, dir, '2026-11-16');
  assert.deepEqual(files, [join(dir, 'kept', '2026-11-16', 'rates-desktop.png')]);
  assert.deepEqual(readdirSync(join(dir, 'kept', '2026-11-16')), ['rates-desktop.png'], 'only the pictures');
  await assert.rejects(takeLocal({ command: 'node -e "process.exit(3)"', output: 'out2', dir: 'kept', onReview: true }, dir, '2026-11-17'), /exited with 3/);
  await assert.rejects(takeLocal({ command: 'node -e ""', output: 'nothing', dir: 'kept', onReview: true }, dir, '2026-11-18'), /no PNG files in nothing/);
});

test("a review takes today's local pictures when its sprint ends today and there are none yet", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-review-local-today-'));
  const c = normalize({ screenshots: { local: { command: 'x', output: 'out' } } }, dir);
  const today = new Date().toISOString().slice(0, 10);
  const now = { kind: 'dates' as const, from: '2026-01-01', until: today };
  const calls: string[] = [];
  const steps: string[] = [];
  const take = async (_l: unknown, _r: string, day = '') => {
    calls.push(day);
    return [join(dir, day, 'app-desktop.png')];
  };
  await localToday(c, {} as History, range, (m: string) => steps.push(m), take);
  assert.deepEqual(calls, [], 'a sprint that ended earlier');
  await localToday(c, {} as History, now, (m: string) => steps.push(m), take);
  assert.deepEqual(calls, [today]);
  mkdirSync(join(dir, '.sprint-review/local-screenshots', today), { recursive: true });
  writeFileSync(join(dir, '.sprint-review/local-screenshots', today, 'app-desktop.png'), '');
  await localToday(c, {} as History, now, (m: string) => steps.push(m), take);
  assert.equal(calls.length, 1, 'pictures of today already there');
  const failing = async () => {
    throw new Error('the command exited with 1');
  };
  const other = normalize({ screenshots: { local: { command: 'x', output: 'out', storage: 'elsewhere' } } }, dir);
  await localToday(other, {} as History, now, (m: string) => steps.push(m), failing);
  assert.match(steps.at(-1)!, /^Local screenshots not taken: the command exited with 1/);
});

test('local pictures sit beside the main source: the newest by the sprint end, compared with the last before it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-review-local-screens-'));
  // The main source: the customer page in two folders.
  for (const side of ['before', 'after'] as const) {
    mkdirSync(join(dir, side));
    copyFileSync(fixture(`customer-page-desktop.${side}`), join(dir, side, 'customer-page-desktop.png'));
  }
  // Local: the planner panel before the sprint and during it, and a close-up that is new this sprint.
  const kept = join(dir, '.sprint-review/local-screenshots');
  for (const [day, side] of [['2026-11-01', 'before'], ['2026-11-15', 'after']] as const) {
    mkdirSync(join(kept, day), { recursive: true });
    copyFileSync(fixture(`planner-desktop.${side}`), join(kept, day, 'planner-panel-desktop.png'));
  }
  copyFileSync(fixture('planner-desktop.after'), join(kept, '2026-11-15', 'rates-desktop.png'));
  mkdirSync(join(kept, '2026-11-20'));
  copyFileSync(fixture('planner-desktop.before'), join(kept, '2026-11-20', 'later-desktop.png'));
  const config = normalize({ screenshots: { source: 'folder', before: 'before', after: 'after', local: { command: 'x', output: 'out' }, names: { rates: 'Rates' } } }, dir);
  const shots = await screens(config.screenshots, dir, new History(dir), range, labels);
  assert.deepEqual([...shots.available().keys()].sort(), ['Customer page (desktop)', 'Planner panel (desktop)', 'Rates (desktop)']);
  assert.ok(shots.picture('rates', 'desktop'), 'a new close-up is there for a theme slide');
  assert.deepEqual((await shots.changed()).map((s) => s.name).sort(), ['Customer page', 'Planner panel'], 'changed in either: before and after');
  assert.ok(!existsSync(join(dir, 'out')));
});

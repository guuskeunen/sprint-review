import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from '../../src/config.ts';
import { History } from '../../src/git/history.ts';
import { screens } from '../../src/screens/screenshots.ts';

const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/screens/${name}.png`, import.meta.url));

/** Before and after folders; the planner also in dark mode, the customer page only at the end. */
function folders(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-review-dark-'));
  for (const side of ['before', 'after'] as const) {
    mkdirSync(join(dir, side));
    copyFileSync(fixture(`planner-desktop.${side}`), join(dir, side, 'planner-desktop.png'));
    // The dark pictures here are the light ones swapped, so the test can tell which pair was compared.
    copyFileSync(fixture(`planner-desktop.${side === 'before' ? 'after' : 'before'}`), join(dir, side, 'planner-desktop-dark.png'));
  }
  copyFileSync(fixture('customer-page-desktop.after'), join(dir, 'after', 'customer-page-desktop-dark.png'));
  copyFileSync(fixture('customer-page-desktop.before'), join(dir, 'after', 'customer-page-desktop.png'));
  return dir;
}

test('the dark deck compares the dark pair where both ends have one, and never mixes light and dark', async () => {
  const dir = folders();
  const config = normalize({ screenshots: { source: 'folder', before: 'before', after: 'after' } }, dir);
  const open = (scheme: 'light' | 'dark') => screens(config.screenshots, dir, new History(dir), { kind: 'dates', from: '2026-11-01', until: '2026-11-14' }, { phone: 'phone', desktop: 'desktop' }, scheme);
  const [light] = await (await open('light')).changed();
  const [dark] = await (await open('dark')).changed();
  assert.equal(light!.name, 'Planner');
  assert.equal(dark!.name, 'Planner');
  assert.ok(!light!.after.equals(dark!.after), 'the dark deck got the dark pictures');
  assert.equal((await (await open('dark')).changed()).length, 1, 'the customer page has no dark picture at the start: no comparison');
  const picture = (await open('dark')).picture('customer-page', 'desktop');
  assert.ok(picture?.equals(await import('node:fs').then((fs) => fs.readFileSync(join(dir, 'after', 'customer-page-desktop-dark.png')))), 'a single picture prefers dark');
});

test('a phone picture of a screen whose desktop picture changed too gets no slide of its own', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-review-phone-'));
  for (const side of ['before', 'after'] as const) {
    mkdirSync(join(dir, side));
    // The planner changed on both; the customer page only on the phone.
    copyFileSync(fixture(`planner-desktop.${side}`), join(dir, side, 'planner-desktop.png'));
    copyFileSync(fixture(`planner-desktop.${side}`), join(dir, side, 'planner-phone.png'));
    copyFileSync(fixture(`planner-desktop.${side}`), join(dir, side, 'customer-page-phone.png'));
  }
  const config = normalize({ screenshots: { source: 'folder', before: 'before', after: 'after' } }, dir);
  const changed = await (await screens(config.screenshots, dir, new History(dir), { kind: 'dates', from: '2026-11-01', until: '2026-11-14' }, { phone: 'phone', desktop: 'desktop' })).changed();
  assert.deepEqual(changed.map((s) => `${s.key} ${s.device}`).sort(), ['customer-page phone', 'planner desktop']);
});

test('a range from one release to the next compares with the pictures of the first release day', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-review-release-'));
  for (const [day, side] of [['2026-11-03', 'before'], ['2026-11-10', 'after']] as const) {
    mkdirSync(join(dir, 'shots', day), { recursive: true });
    copyFileSync(fixture(`planner-desktop.${side}`), join(dir, 'shots', day, 'planner-desktop.png'));
  }
  const config = normalize({ screenshots: { source: 'capture', pages: { planner: '/' }, storage: 'shots' } }, dir);
  const days: Record<string, string> = { 'v1.0.0': '2026-11-03', 'v1.1.0': '2026-11-10', 'v0.9.0': '2026-11-03' };
  const history = { ends: async (r: { from: string; to: string }) => ({ start: r.from, end: r.to }), dayOf: async (rev: string) => days[rev]! } as unknown as History;
  const open = (range: Parameters<typeof screens>[3]) => screens(config.screenshots, dir, history, range, { phone: 'phone', desktop: 'desktop' });

  assert.deepEqual((await (await open({ kind: 'refs', from: 'v1.0.0', to: 'v1.1.0' })).changed()).map((s) => s.key), ['planner']);
  const sameDay = await open({ kind: 'refs', from: 'v0.9.0', to: 'v1.0.0' });
  assert.deepEqual(await sameDay.changed(), [], 'two releases on one day: one set of pictures, nothing to compare');
  assert.equal(sameDay.available().size, 1, 'and it is still there for the slides');
  assert.deepEqual(await (await open({ kind: 'dates', from: '2026-11-03', until: '2026-11-10' })).changed(), [], 'a sprint of days: its first day is inside it');
});

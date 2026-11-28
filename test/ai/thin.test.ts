import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../../src/config.ts';
import { thinness, THIN_HOOD_COMMITS, THIN_PRODUCT_COMMITS, write } from '../../src/ai/writer.ts';
import type { ModelAnswer, ModelClient, ModelRequest } from '../../src/ai/model.ts';
import type { Commit } from '../../src/types.ts';
import { FakeModel } from '../helpers.ts';

const config = normalize({ product: { name: 'Spoke' } }, '/tmp');
let n = 0;
const commit = (subject: string, product = true): Commit => ({ hash: `abc${String(++n).padStart(4, '0')}`, date: '2026-11-05', subject, body: '', files: [product ? 'src/x.ts' : 'ci.yml'], product });

/** A sprint the fake writer knows (timeline, card, tickets, planner, dedupe, badge), with more product work than one theme can hold. */
function bigSprint(extraOther = 0): Commit[] {
  return [
    ...['feat: timeline', 'feat: service card', 'feat: tickets from a photo', 'feat: planner progress', 'fix: dedupe merged', 'style: badge colors', 'feat: export repairs', 'feat: search by frame number', 'feat: receipt shows branch'].map((s) => commit(s)),
    commit('chore: bump vite', false),
    commit('ci: cache browsers', false),
    ...Array.from({ length: extraOther }, (_, i) => commit(`chore: tidy ${i}`, false)),
  ];
}

const writes = (m: FakeModel) => m.requests.filter((r) => r.tool.name === 'presentation');

test('a big sprint that comes back as one theme is asked once more, with a reminder, and the fuller draft is kept', async () => {
  const model = new FakeModel({ thin: 1 });
  const { written, usage } = await write(model, config, bigSprint(), [], []);
  const asked = writes(model);
  assert.equal(asked.length, 2);
  assert.equal(asked[1]!.messages.length, asked[0]!.messages.length + 1, 'the same request, and a reminder after it');
  assert.match(asked[1]!.messages.at(-1)!, /9 commits with product code, and the answer had 1 theme\..*also_shipped/);
  assert.equal(asked[1]!.cacheMessages, asked[0]!.messages.length, 'the cached part is the same, so the retry reads it from the cache');
  assert.ok(written.themes.length > 1);
  assert.ok(written.alsoShipped.length > 0);
  assert.ok(!written.checks.some((c) => c.text === 'Thin deck'));
  // Both writer calls count, and the reader's: 1000 in and 500 out each (the rewrite fails in the fake and costs nothing).
  assert.deepEqual(usage, { input: 3000, output: 1500 });
});

test('a draft that stays thin is kept with a warning that says why', async () => {
  const model = new FakeModel({ thin: 2 });
  const { written } = await write(model, config, bigSprint(), [], []);
  assert.equal(writes(model).length, 2, 'asked once more, never a third time');
  assert.equal(written.themes.length, 1);
  const warning = written.checks.find((c) => c.text === 'Thin deck');
  assert.ok(warning && warning.kind === 'warning');
  assert.match(warning.reason, /1 theme for 9 commits with product code, also after asking twice/);
});

test('a small sprint, or a full draft, is asked once', async () => {
  const small = new FakeModel({ thin: 1 });
  await write(small, config, bigSprint().slice(0, THIN_PRODUCT_COMMITS - 1), [], []);
  assert.equal(writes(small).length, 1, 'one theme is fine for a sprint with few product commits');
  const full = new FakeModel();
  await write(full, config, bigSprint(), [], []);
  assert.equal(writes(full).length, 1);
});

test('an empty hood for a sprint with a lot of work without product code is thin too', async () => {
  const fake = new FakeModel();
  let calls = 0;
  // The first answer has its themes but leaves out the hood.
  const model: ModelClient = {
    ask: async (r: ModelRequest): Promise<ModelAnswer> => {
      const a = await fake.ask(r);
      if (r.tool.name !== 'presentation' || calls++ > 0) return a;
      return { ...a, toolInput: { ...a.toolInput, under_the_hood: [] } };
    },
  };
  const { written } = await write(model, config, bigSprint(THIN_HOOD_COMMITS), [], []);
  assert.equal(calls, 2);
  assert.match(writes(fake)[1]!.messages.at(-1)!, /commits without product code, and the answer had nothing under the hood/);
  assert.ok(written.underTheHood.length > 0, 'the second draft, with its hood, is kept');
  assert.equal(thinness(written, bigSprint(THIN_HOOD_COMMITS)), null);
});

test('also shipped goes through the business-result filter and the second reader like every line on a slide', async () => {
  const fake = new FakeModel();
  const model: ModelClient = {
    ask: async (r: ModelRequest): Promise<ModelAnswer> => {
      const usage = { input: 1000, output: 500 };
      if (r.tool.name === 'reading_report') return { model: 'fake', usage, toolInput: { complaints: [{ text: 'Source labels show on the phone too', kind: 'unclear', why: 'Which labels?' }] } };
      if (r.tool.name === 'revisions') {
        assert.match(r.messages[0]!, /Also shipped: Source labels show on the phone too/, 'the reader and the rewrite see also shipped');
        return { model: 'fake', usage, toolInput: { revisions: [{ original: 'Source labels show on the phone too', revised: 'The phone shows where each purchase came from' }] } };
      }
      const a = await fake.ask(r);
      if (r.tool.name !== 'presentation') return a;
      const log = r.messages[0] ?? '';
      const hash = /^([0-9a-f]{7,}) \S+ feat: export/m.exec(log)![1]!;
      const also = (a.toolInput!.also_shipped as unknown[]).concat([{ text: 'Sign-ups doubled with the new export', commits: [hash] }]);
      return { ...a, toolInput: { ...a.toolInput, also_shipped: also } };
    },
  };
  const { written } = await write(model, config, bigSprint(), [], []);
  assert.deepEqual(written.alsoShipped, ['The phone shows where each purchase came from']);
  assert.ok(written.checks.some((c) => c.kind === 'dropped' && c.text === 'Sign-ups doubled with the new export' && /nothing in the sprint measures/.test(c.reason)));
  assert.ok(written.checks.some((c) => c.kind === 'dropped' && c.text === 'Lines nobody can trace'), 'a line that cites no sprint commit is dropped');
});

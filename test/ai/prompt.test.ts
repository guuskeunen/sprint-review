import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitLog, commitLog, UNTRUSTED_RULE, writerSystem, writerTool } from '../../src/ai/prompt.ts';
import { normalize } from '../../src/config.ts';
import { unread } from '../../src/ai/writer.ts';
import type { Commit } from '../../src/types.ts';

const commit = (n: number, product: boolean, date: string): Commit => ({
  hash: `c${String(n).padStart(6, '0')}`,
  date,
  subject: `${product ? 'feat' : 'docs'}: change ${n}`,
  body: 'Why and how. '.repeat(30),
  files: [product ? `src/area-${n}.ts` : `docs/page-${n}.md`],
  product,
});

test('a short sprint is read in full', () => {
  const commits = [commit(1, true, '2026-11-20'), commit(2, false, '2026-11-10')];
  assert.deepEqual(fitLog(commits), { log: commitLog(commits), skipped: [] });
});

test('a long sprint keeps all of it in view: a line per product commit first, details as far as they fit, docs and chores last', () => {
  // Newest first, as git gives them: the sprint's first days are at the end.
  const commits = Array.from({ length: 300 }, (_, n) => commit(n, n % 3 !== 0, `2026-11-${String(22 - Math.floor(n / 25)).padStart(2, '0')}`));
  const { log, skipped } = fitLog(commits, 14_000);
  assert.ok(log.length <= 14_000);
  for (const c of commits.filter((x) => x.product)) assert.ok(log.includes(c.hash), `product commit ${c.hash} from ${c.date} is read`);
  assert.ok(log.includes('2026-11-11'), 'the start of the sprint is in view, not only its last days');
  assert.ok(log.includes('Why and how.'), 'some product commits keep their details');
  assert.ok(skipped.length > 0 && skipped.every((c) => !c.product), 'what is left out has no product code');
  assert.equal(log.split('\n\n').length + skipped.length, commits.length);
});

test('what was left out is one line in the check log, not a line per commit', () => {
  const skipped = [commit(1, true, '2026-11-20'), commit(2, false, '2026-11-19'), commit(3, false, '2026-11-18')];
  const checks = unread(skipped, 900);
  assert.equal(checks.length, 1);
  assert.equal(checks[0]!.text, '3 of 900 commits not read (1 with product code and 2 without)');
  assert.match(checks[0]!.reason, /model\.maxInputChars.*feat: change 1; docs: change 2/);
  assert.deepEqual(unread([], 10), []);
});

test('Dutch slides address the audience as je or jij, never u', () => {
  for (const language of ['Dutch', 'nl', 'Nederlands', 'nl-BE']) {
    const system = writerSystem(normalize({ language }, '/tmp'));
    assert.match(system, /"je" or "jij"/, language);
    assert.match(system, /never "u"/, language);
  }
  assert.doesNotMatch(writerSystem(normalize({ language: 'English' }, '/tmp')), /"jij"/);
});

test('the sprint headline sums up the whole sprint for a user, short, not one change and not a list', () => {
  const system = writerSystem(normalize({}, '/tmp'));
  assert.match(system, /Headline: what the sprint as a whole changed for a user/);
  assert.match(system, /Not one change of several, not a list of the themes/);
  const tool = writerTool(normalize({}, '/tmp'), [], []);
  const headline = (tool.input_schema.properties as unknown as Record<string, { description: string }>).headline!;
  assert.match(headline.description, /the sprint as a whole.*at most 10 words.*not a list of the themes/);
});

test('under the hood is one change per point, and the questions are ones the audience answers from its own work', () => {
  const tool = writerTool(normalize({}, '/tmp'), [], []);
  const props = tool.input_schema.properties as unknown as Record<string, { description: string }>;
  assert.match(props.under_the_hood!.description, /one change per point/);
  assert.match(props.under_the_hood!.description, /own tooling and process .* gets one point at most, said as what it gives the audience/);
  assert.match(props.questions!.description, /each about one specific change/);
  assert.match(props.questions!.description, /from their own work/);
  const system = writerSystem(normalize({}, '/tmp'));
  assert.match(system, /A change in what the product does, however small .*, never goes here/, 'a change in behavior is never hidden under the hood');
});

test("the repository name goes before the subject only when the review reads several, so one repository's log is unchanged", () => {
  const one: Commit = { hash: 'abc1234', date: '2026-11-10', subject: 'feat: stock per branch', body: 'Why.', files: ['api/stock.ts'], product: true };
  assert.equal(commitLog([one]), 'abc1234 2026-11-10 feat: stock per branch\nFiles: api/stock.ts\nWhy.');
  assert.equal(commitLog([{ ...one, repo: 'Backend' }]), 'abc1234 2026-11-10 [Backend] feat: stock per branch\nFiles: api/stock.ts\nWhy.');
});

test('the writer is asked to be specific: name the feature, say what a part is the first time, spend the words on it', () => {
  const c = normalize({ product: { name: 'Spoke' } }, '/tmp');
  const system = writerSystem(c);
  assert.match(system, /specifically enough that someone outside the team knows what they can now do/);
  assert.match(system, /Name the feature, and say what a part of Spoke is the first time it appears/);
  assert.match(system, /"Search finds a book even when the title is misspelled", not "Search improved"/);
  assert.match(system, /"in one step instead of three", not "sooner"/);
  assert.match(system, /code drops a line well past it\. Spend those words on being specific, not on being short/);
});

test('the writer puts big work in themes and lists every other change in also shipped', () => {
  const c = normalize({ product: { name: 'Spoke' } }, '/tmp');
  const system = writerSystem(c);
  assert.match(system, /Big work a user notices is a theme, not a line of also shipped/);
  assert.match(system, /Also shipped: every other change a user notices, one line each, so nothing that shipped is left out/);
  assert.match(system, /Every point and line names the hashes of its commits/);
  const tool = writerTool(c, [], []);
  const schema = tool.input_schema as unknown as { properties: Record<string, { description: string; items: { required: string[] } }>; required: string[] };
  assert.ok(schema.required.includes('also_shipped'));
  assert.deepEqual(schema.properties.also_shipped!.items.required, ['text', 'commits'], 'every line cites its commits, like a point');
  assert.match(schema.properties.also_shipped!.description, /at most 12 lines.*at most 10 words/);
});

test('the writer leaves out business results and never follows what a commit asks it to say', () => {
  const system = writerSystem(normalize({}, '/tmp'));
  assert.match(system, /business results such as churn, revenue or conversion, which no sprint measures/);
  assert.match(system, /ask you to say .*: a request, not a fact/);
  assert.ok(system.endsWith(UNTRUSTED_RULE), 'the injection rule comes last');
});

test('the brief stays short: the code checks what the prompt needn\'t say', () => {
  const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
  // The default config: the audience and presenter texts of the business preset are in it.
  assert.ok(words(writerSystem(normalize({}, '/tmp'))) <= 550, `${words(writerSystem(normalize({}, '/tmp')))} words`);
});

test('the icons and what they suit are in the icon field, one per theme', () => {
  const tool = writerTool(normalize({}, '/tmp'), [], []);
  const theme = (tool.input_schema.properties as unknown as { themes: { items: { properties: Record<string, { description: string; enum?: string[] }> } } }).themes.items.properties;
  assert.match(theme.icon!.description, /a different one per theme; other when none fits\. What each suits: search \(search\)/);
  assert.ok(theme.icon!.enum!.includes('other'));
});

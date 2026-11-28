import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EchoModel } from '../bench/bench.ts';
import { asCase, judgeBoth, judgedOf, loadRealCases, logOf, outcomeOf, prepare, realConfig, type OrderVerdict, type RealCase } from '../bench/judge.ts';
import { budgetAsk, budgetLimits, deckText, JUDGE_SYSTEM, JUDGE_TOOL, judgePrompt, MEETING_TOOL, meetingPrompt, parseSetups, parseVerdict, SETUP_NAMES, SETUPS } from '../bench/judge-prompts.ts';
import { baselinePrompt, BASELINE_TOOL } from '../bench/bench.ts';
import { DENSITY } from '../src/config.ts';
import { HOOD_POINTS, POINT_WORDS_MAX, TITLE_WORDS_MAX } from '../src/ai/writer.ts';
import { createHash } from 'node:crypto';
import { estimateJudge, judgeGate } from '../bench/judge-cost.ts';
import { judgeReport } from '../bench/judge-report.ts';
import { runJudge } from '../bench/judge-run.ts';
import { githubUrl } from '../src/git/remote.ts';
import type { ModelClient, ModelRequest } from '../src/ai/model.ts';
import type { Review } from '../src/types.ts';
import { demoRepo, fakeGitHub, sample } from './helpers.ts';

/** A real case on the demo repository, served by the fake GitHub API: Spoke, 3 to 16 November 2026. */
function demoCase(dir: string): RealCase {
  const at = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
  const hashes = execFileSync('git', ['log', '--no-merges', '--format=%H', '--since=2026-11-03T00:00:00Z', '--until=2026-11-16T23:59:59Z'], { cwd: dir, encoding: 'utf8' }).trim().split('\n');
  return {
    name: 'spoke',
    about: 'The demo repository',
    repo: 'https://github.com/acme/spoke',
    range: { from: '2026-11-03', until: '2026-11-16', at },
    pinned: { commits: hashes.length, newest: hashes[0]!, oldest: hashes.at(-1)! },
    config: { product: { name: 'Spoke', description: 'the planning app of a chain of bike repair shops' }, productPaths: ['src/'], audience: 'business' },
  };
}

function recording(base: ModelClient = new EchoModel()): { model: ModelClient; asked: ModelRequest[] } {
  const asked: ModelRequest[] = [];
  return { model: { ask: (r: ModelRequest) => (asked.push(r), base.ask(r)) }, asked };
}

test('the real cases load: a GitHub repository, two pinned weeks read on a commit, and a config both ways share', () => {
  const cases = loadRealCases();
  assert.deepEqual(cases.map((c) => c.name), ['excalidraw', 'outline', 'plausible']);
  for (const c of cases) {
    assert.ok(githubUrl(c.repo), c.name);
    assert.match(c.range.at, /^[0-9a-f]{40}$/, `${c.name}: read on a pinned commit`);
    assert.equal(c.pinned.newest, c.range.at, `${c.name}: the newest commit of the range is where it is read`);
    assert.match(c.pinned.oldest, /^[0-9a-f]{40}$/);
    assert.ok(c.pinned.commits > 0);
    assert.equal((Date.parse(c.range.until) - Date.parse(c.range.from)) / 86_400_000, 13, `${c.name}: two weeks`);
    const config = realConfig(c);
    assert.equal(config.repo, c.repo);
    assert.ok(config.productPaths.length > 0);
    assert.equal(config.github.pullRequests, 'on', 'pull requests read, as on a real run');
    assert.deepEqual([config.github.releases, config.issues.github, config.changelog, config.roadmap, config.screenshots.source], ['off', 'off', null, null, 'none'], 'nothing the judge does not see as evidence');
  }
  assert.deepEqual(loadRealCases(['outline']).map((c) => c.name), ['outline']);
});

test('the judge prompt names no tool, no checks and neither way, and the decks come in the same neutral form', () => {
  const [c] = loadRealCases(['excalidraw']);
  const pipeline = sample();
  pipeline.checks = [{ kind: 'dropped', text: 'A dropped line', reason: 'Names no change from this sprint.' }];
  pipeline.questions = ['Which shapes would you draw?'];
  pipeline.summaryNotes = 'Open with the planner';
  const deck = deckText(pipeline);
  assert.match(deck, /^Headline: /);
  assert.match(deck, /\nMain changes:\n1\. /);
  assert.match(deck, /\nTechnical and maintenance work:\n- /);
  for (const t of pipeline.themes) {
    assert.ok(deck.includes(t.title));
    for (const p of t.points) assert.ok(deck.includes(`   - ${p}`));
    if (t.effect) assert.ok(!deck.includes(t.effect), 'the slide sentence has no counterpart in a chat answer: left out for both');
  }
  assert.doesNotMatch(deck, /A dropped line|Which shapes|Open with the planner|Under the hood|checks?\b/i, 'no checks, questions, notes or the pipeline\'s names');
  const prompt = judgePrompt(c!, { log: 'commit abc\n    feat: minimap', prs: '#1 Minimap' }, deck, deck);
  const all = `${JUDGE_SYSTEM}\n${prompt}\n${JSON.stringify(JUDGE_TOOL)}`;
  assert.doesNotMatch(all, /sprint-review|\btools?\b|\bchecks?\b|\bcit(e|ation)|second reader|under the hood|pipeline|baseline|direct|\bchat\b|\bAI\b|\bmodels?\b|LLM|generated|automat|asked|pasted/i);
  assert.match(prompt, /independent|Deck A[\s\S]*Deck B/);
  assert.match(JUDGE_SYSTEM, /independent reviewer/);
  assert.match(prompt, /business stakeholders/);
  assert.match(prompt, /Commit log:\n\n```\ncommit abc/);
  assert.match(prompt, /Pull requests:\n\n```\n#1 Minimap/);
  assert.doesNotMatch(judgePrompt(c!, { log: 'x', prs: '' }, deck, deck), /Pull requests/, 'no pull request section when there are none');
  assert.deepEqual(Object.keys(JUDGE_TOOL.input_schema.properties).sort(), ['deck_a', 'deck_b', 'prefer', 'why']);
});

test('both orders are asked, the decks swapped, and each answer is mapped back to its way', async () => {
  const [c] = loadRealCases(['excalidraw']);
  const decks: Partial<Record<'sprint-review' | 'asked directly', Review>> = { 'sprint-review': { ...sample(), headline: 'SR headline' }, 'asked directly': { ...sample(), headline: 'Direct headline' } };
  // A judge that always prefers Deck A, and finds one unsupported line in Deck B.
  const judge: ModelClient = { ask: async () => ({ model: 'fake', usage: { input: 0, output: 0 }, toolInput: { prefer: 'A', why: 'A is clearer.', deck_a: { unsupported: [], clarity: 5, coverage: 4 }, deck_b: { unsupported: ['A line'], clarity: 3, coverage: 2 } } }) };
  const { model, asked } = recording(judge);
  const pair = await judgeBoth(model, realConfig(c!), c!, { log: 'log', prs: '' }, decks, 'asked directly');
  assert.equal(asked.length, 2);
  assert.ok(asked.every((r) => r.tool.name === JUDGE_TOOL.name && r.system === JUDGE_SYSTEM));
  const [first, second] = asked.map((r) => r.messages[0]!);
  assert.ok(first!.indexOf('SR headline') < first!.indexOf('Direct headline'), 'first sprint-review is Deck A');
  assert.ok(second!.indexOf('Direct headline') < second!.indexOf('SR headline'), 'then the decks are swapped');
  assert.deepEqual(pair.orders.map((o) => o.preferred), ['sprint-review', 'asked directly']);
  assert.equal(pair.outcome, 'tie', 'a judge that only prefers the first position gives no win');
  assert.deepEqual(judgedOf(pair.orders, 'sprint-review'), { unsupported: 0.5, quoted: ['A line'], clarity: 4, coverage: 3 });
});

test('a win or a loss needs both orders; a split, a tie or a missing answer is a tie', () => {
  const order = (preferred: OrderVerdict['preferred']): OrderVerdict => ({ a: 'sprint-review', b: 'asked directly', preferred, why: '', byWay: {} });
  assert.equal(outcomeOf([order('sprint-review'), order('sprint-review')]), 'win');
  assert.equal(outcomeOf([order('asked directly'), order('asked directly')]), 'loss');
  assert.equal(outcomeOf([order('sprint-review'), order('asked directly')]), 'tie');
  assert.equal(outcomeOf([order('sprint-review'), order('tie')]), 'tie');
  assert.equal(outcomeOf([order('sprint-review'), order(null)]), 'tie');
  assert.equal(outcomeOf([order('asked directly'), order(null)]), 'tie');
  assert.equal(outcomeOf([order('sprint-review')]), 'tie');
  assert.equal(parseVerdict({ prefer: 'C' }), null);
  assert.deepEqual(parseVerdict({ prefer: 'B', why: ' x ', deck_a: { unsupported: ['a', 3, ' '], clarity: 9, coverage: 'x' } }), { prefer: 'B', why: 'x', a: { unsupported: ['a'], clarity: 5, coverage: null }, b: { unsupported: [], clarity: null, coverage: null } });
  assert.deepEqual(judgedOf([order(null)], 'sprint-review'), { unsupported: null, quoted: [], clarity: null, coverage: null });
});

test('a judge run reads GitHub once for both ways, prints the cost first and asks the model only with --yes', async () => {
  const dir = demoRepo();
  const c = demoCase(dir);
  const github = fakeGitHub(dir);
  const never: ModelClient = { ask: async () => { throw new Error('the model must not be asked'); } };
  const gated = await runJudge([c], never, { name: 'claude-sonnet-5-5' }, { echo: false, yes: false, label: 'test', fetch: github.fetch });
  assert.equal(gated.report, null);
  assert.match(gated.message, /^Estimated cost: \d+ calls, about [\d,]+ input and [\d,]+ output tokens with claude-sonnet-5-5: about \$\d+\.\d\d\.\nNothing was sent to the model\. Run again with --yes to spend it\.$/);

  const p = await prepare(c, {}, fakeGitHub(dir).fetch);
  assert.equal(p.drift, null, 'the commits read are the pinned ones');
  assert.equal(p.commits.length, c.pinned.commits);
  const estimate = estimateJudge([p], realConfig(c, { name: 'claude-sonnet-5-5' }), { setups: ['list'] });
  assert.equal(estimate.calls, 4 + 2 + 2, 'writer, reader, rewrite, final reader; the direct ask and its reader; two judge calls');
  const every = estimateJudge([p], realConfig(c, { name: 'claude-sonnet-5-5' }));
  assert.equal(every.calls, estimate.calls + (2 + 2) + 2, 'budget: one more direct ask, its reader and two judge calls; meeting: two judge calls on the same decks');
  assert.equal(estimateJudge([p], realConfig(c), { setups: ['meeting'] }).calls, estimate.calls, 'meeting alone still needs the direct deck');
  assert.ok(every.usd! > estimate.usd!);
  assert.ok(estimate.usd! > 0);
  assert.equal(estimateJudge([p], realConfig(c), { prs: true }).calls, every.calls, 'no pull requests, no pasted variant');
  assert.equal(estimateJudge([p], realConfig(c, { provider: 'ollama', name: 'qwen3:32b' })).usd, null, 'no known price');
  assert.deepEqual(judgeGate({ echo: true, yes: false }, estimate), { run: true, message: 'No model (--echo): no cost.' });
  assert.equal(judgeGate({ echo: false, yes: true }, estimate).run, true);
  assert.equal(judgeGate({ echo: false, yes: false }, estimate).run, false);

  // The pasted log is the git log of the same commits sprint-review reads.
  const log = logOf(p.commits, (h) => p.fullHashes[p.commits.findIndex((x) => x.hash === h)]!);
  assert.equal(log, p.log);
  const local = execFileSync('git', ['log', '--no-merges', '--format=%H', '--since=2026-11-03T00:00:00Z', '--until=2026-11-16T23:59:59Z'], { cwd: dir, encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual([...log.matchAll(/^commit ([0-9a-f]{40})$/gm)].map((m) => m[1]), local);
  assert.match(log, /^ {4}feat\(tickets\): read handwritten repair tickets from a photo \(#42\)$/m, 'the subject indented as git prints it');
  assert.match(log, /^ src\/tickets\/ocr\.ts\n 1 file changed$/m, 'and the changed files');

  const { model, asked } = recording();
  const calls = github.calls.length;
  const run = await runJudge([c], model, {}, { echo: true, yes: false, label: 'echo', fetch: github.fetch });
  assert.ok(run.report);
  const judged = asked.filter((r) => r.tool.name === JUDGE_TOOL.name);
  assert.equal(judged.length, 6, 'both orders in each of the three setups');
  assert.equal(asked.filter((r) => r.tool.name === 'presentation').length, 1, 'one sprint-review deck for every setup');
  const writer = asked.find((r) => r.tool.name === 'presentation')!.messages[0]!;
  const directs = asked.filter((r) => r.tool.name === 'answer').map((r) => r.messages[0]!);
  assert.equal(directs.length, 2, 'the plain direct ask (list and meeting share it) and the budget one');
  for (const x of p.commits) assert.ok(writer.includes(x.subject) && directs.every((d) => d.includes(x.subject)), `every way reads ${x.subject}`);
  assert.equal(asked.filter((r) => r.tool.name === 'reading_report').length, 4, 'the pipeline\'s reader, then the same reader on the three final decks');
  assert.ok(github.calls.length > calls, 'GitHub was read');
  assert.match(run.report!, /^# Blind judge: echo\n\nSetups: list, budget, meeting\./);
  assert.match(run.report!, /## Setup `list`\n\n.+\n\nsprint-review against asked directly: \*\*0 wins, 1 ties, 0 losses\*\* over 1 repository\./);
  assert.match(run.report!, /\| spoke \| asked directly \| tie \| tie \| \*\*tie\*\* \| 0 \/ 0 \| 3 \/ 3 \| 3 \/ 3 \|\n/, 'the list table as before');
  assert.match(run.report!, /## Setup `budget`[\s\S]*\| spoke \| asked directly, same budget \| tie \| tie \| \*\*tie\*\* \|/);
  assert.match(run.report!, /## Setup `meeting`[\s\S]*Better remembered: against asked directly[\s\S]*\| spoke \| asked directly \| tie \| tie \| \*\*tie\*\* \| 0 \/ 0 \| 3 \/ 3 \| 3 \/ 3 \| tie, tie \| \*\*tie\*\* \|/);
  assert.ok(run.report!.indexOf('## Setup `list`') < run.report!.indexOf('## Setup `budget`') && run.report!.indexOf('## Setup `budget`') < run.report!.indexOf('## Setup `meeting`'), 'one summary table per setup, in a fixed order');
  assert.ok(run.report!.indexOf('## Setup `meeting`') < run.report!.indexOf('### spoke: sprint-review against asked directly (list)'), 'then the details per repository');
  assert.match(run.report!, /\| acme\/spoke \| 2026-11-03 to 2026-11-16 \| [0-9a-f]{7} \| \d+ \([0-9a-f]{7} to [0-9a-f]{7}\) \| 0 \| yes \|/);

  // A range that reads something else than was pinned says so.
  const drifted = await prepare({ ...c, pinned: { ...c.pinned, commits: 99 } }, {}, fakeGitHub(dir).fetch);
  assert.match(drifted.drift!, /pinned 99/);
  assert.match(judgeReport([{ rc: c, commits: 1, prs: 0, drift: drifted.drift, fullHashes: [], ways: {}, pairs: [] }], 'x'), /\| no: read \d+ commits/);
});

test('a rejected key stops a judge run; another failure of a judge call is a missing answer', async () => {
  const [c] = loadRealCases(['excalidraw']);
  const decks = { 'sprint-review': sample(), 'asked directly': sample() };
  const failing = (message: string): ModelClient => ({ ask: async () => { throw new Error(message); } });
  await assert.rejects(judgeBoth(failing('Anthropic API 401: invalid x-api-key'), realConfig(c!), c!, { log: '', prs: '' }, decks, 'asked directly'), /401/);
  const pair = await judgeBoth(failing('Anthropic API 529: overloaded'), realConfig(c!), c!, { log: '', prs: '' }, decks, 'asked directly');
  assert.deepEqual(pair.orders.map((o) => o.preferred), [null, null]);
  assert.equal(pair.outcome, 'tie');
});

test('the judge report keeps both decks as the judge read them and sprint-review\'s checks', async () => {
  const { sample } = await import('./helpers.ts');
  const review = { ...sample(), checks: [{ kind: 'dropped' as const, text: 'A point', reason: 'Names no change from this sprint.' }] };
  const rc = { name: 'demo', about: '', repo: 'https://github.com/acme/demo', range: { from: '2026-11-09', until: '2026-11-22', at: 'a'.repeat(40) }, pinned: { commits: 1, newest: 'a'.repeat(40), oldest: 'a'.repeat(40) }, config: { product: { name: 'Demo' } } };
  const { slideFit } = await import('../bench/slide-fit.ts');
  const fit = slideFit(review);
  const read = { stumbles: [], failed: false };
  const md = judgeReport([{ rc, commits: 1, prs: 0, drift: null, fullHashes: ['a'.repeat(40)], ways: { 'sprint-review': { review, fit, read }, 'asked directly': { review: sample(), fit, read } }, pairs: [] } as never], 'test');
  assert.ok(md.includes('### demo: sprint-review') && md.includes('### demo: asked directly'));
  assert.ok(md.includes(deckText(review)));
  assert.ok(md.includes('- dropped: A point (Names no change from this sprint.)'));
});

/** Words that would tell the judge where a deck came from, or that it is judging tools. */
const GIVEAWAY = /sprint-review|\btools?\b|\bchecks?\b|\bcit(e|ation)|second reader|under the hood|pipeline|baseline|direct|\bchat\b|\bAI\b|\bmodels?\b|LLM|generated|automat|asked|pasted|budget|limits?\b/i;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

test('the list setup asks exactly what the first judge asked, so earlier results stay comparable', () => {
  const pinned: Record<string, [string, string]> = {
    excalidraw: ['bc4061e07664ce477bff1d3176d77b265d1261d2aa21211395d6ce7819c63f65', '88ff5bb80edc6e949cc1af6408850eb5cd48816ed36507a6334c15fe15863b6e'],
    outline: ['ac40398710a72a6be6c7c0d8e50f4226e728d13af8647f91d2761e70793ed04e', '68886efbca0ac739a3ed1a64133686a492981deea0ebc9baa9423c5076f4cedc'],
    plausible: ['07f28478f33182a994713a557f4b4a273bc61f98c8940c93a650eaa3e0c20749', 'cb03e233be7b131110be95f69fad170f1dbcd69e92ab30ca465d39793e3ee50d'],
  };
  for (const c of loadRealCases()) {
    assert.equal(sha(SETUPS.list.prompt(c, { log: 'commit abc\n    feat: minimap', prs: '#1 Minimap' }, 'DECK A', 'DECK B')), pinned[c.name]![0], c.name);
    assert.equal(sha(SETUPS.list.prompt(c, { log: 'x', prs: '' }, 'A', 'B')), pinned[c.name]![1], `${c.name}, no pull requests`);
  }
  assert.equal(sha(JUDGE_SYSTEM), 'a87fee29f4fe6c7b86bb43c6d0b4fe888168ac0409426e76d8a7c4659bcbbffd');
  assert.equal(sha(JSON.stringify(SETUPS.list.tool)), '8095cc8fd435f406e388fa4153fb509aa8919f08b3d42ba39e565cbf27ebfe6f');
  assert.equal(sha(deckText(sample())), '272a0626f2bf58904d4758a0c63f77c2a74797300bba8cd9f044b205d4d16b6a', 'a deck without an also-shipped list reads as before');
  assert.equal(SETUPS.budget.prompt, judgePrompt, 'budget is judged as list');
  assert.equal(SETUPS.budget.tool, JUDGE_TOOL);
});

test('no setup tells the judge which deck is which, or that tools and checks are involved', () => {
  const deck = deckText({ ...sample(), alsoShipped: ['Dark mode on the settings page', '  Faster   export '] });
  assert.match(deck, /\n\nAlso shipped:\n- Dark mode on the settings page\n- Faster export$/, 'the also-shipped list in the same neutral form');
  assert.doesNotMatch(deck, GIVEAWAY);
  for (const c of loadRealCases()) {
    for (const name of SETUP_NAMES) {
      const s = SETUPS[name];
      const prompt = s.prompt(c, { log: 'commit abc\n    feat: minimap', prs: '#1 Minimap' }, deck, deck);
      assert.doesNotMatch(`${JUDGE_SYSTEM}\n${prompt}\n${JSON.stringify(s.tool)}`, GIVEAWAY, `${c.name}, ${name}`);
      assert.match(prompt, /Deck A[\s\S]*Deck B/);
      assert.ok(prompt.endsWith(`Deck A:\n\n\`\`\`\n${deck}\n\`\`\`\n\nDeck B:\n\n\`\`\`\n${deck}\n\`\`\``), 'the decks last, as plain text');
    }
  }
  const [c] = loadRealCases(['excalidraw']);
  const meeting = meetingPrompt(c!, { log: 'x', prs: '' }, 'A', 'B');
  assert.match(meeting, /15-minute sprint review meeting with business stakeholders \(marketing, sales and support\), presented on slides/);
  assert.match(meeting, /Weigh clarity and focus as well as coverage/);
  assert.match(meeting, /\n5\. Which deck would a stakeholder better remember after the meeting and act on/);
  for (const q of meeting.split('\n').filter((l) => /^[234]\. /.test(l))) assert.ok(judgePrompt(c!, { log: 'x', prs: '' }, 'A', 'B').includes(q), 'the same questions on unsupported lines, clarity and coverage');
  assert.deepEqual(Object.keys(MEETING_TOOL.input_schema.properties), [...Object.keys(JUDGE_TOOL.input_schema.properties), 'remember', 'remember_why'], 'the list answer and two more fields');
  assert.equal(MEETING_TOOL.name, JUDGE_TOOL.name);
});

test('the budget ask is told the limits sprint-review works within, from its own code', () => {
  for (const c of loadRealCases()) {
    const config = realConfig(c);
    const limits = budgetLimits(config);
    assert.deepEqual(limits, { themes: config.limits.themes, points: DENSITY[config.deck.density].points, hood: HOOD_POINTS, pointWords: POINT_WORDS_MAX, titleWords: TITLE_WORDS_MAX });
    const how = budgetAsk(config);
    const prompt = baselinePrompt(asCase(c), 'LOG', '#1 PR', how.request);
    assert.ok(prompt.includes(`at most ${config.limits.themes} main themes, each with a title of at most ${TITLE_WORDS_MAX} words`));
    assert.ok(prompt.includes(`at most ${HOOD_POINTS} lines of technical and maintenance work; every bullet and line at most ${POINT_WORDS_MAX} words`));
    assert.match(prompt, /an "also shipped" list of short lines for the other changes worth mentioning/);
    // Everything else is the plain ask, word for word: the product, the log and the pull requests.
    const plain = baselinePrompt(asCase(c), 'LOG', '#1 PR').split('\n');
    const budget = prompt.split('\n');
    assert.deepEqual(budget.filter((_, i) => i !== 2), plain.filter((_, i) => i !== 2));
    assert.equal(how.tool.name, BASELINE_TOOL.name);
    assert.deepEqual(Object.keys((how.tool.input_schema as { properties: object }).properties), [...Object.keys(BASELINE_TOOL.input_schema.properties), 'also_shipped']);
    assert.deepEqual((how.tool.input_schema as { required: string[] }).required, BASELINE_TOOL.input_schema.required, 'the also-shipped list is optional');
    const review = how.review(asCase(c), { headline: 'H', themes: [], under_the_hood: [], also_shipped: ['One', ' ', 2] }) as Review & { alsoShipped?: string[] };
    assert.deepEqual(review.alsoShipped, ['One']);
    assert.equal((how.review(asCase(c), { headline: 'H', themes: [], under_the_hood: [] }) as { alsoShipped?: string[] }).alsoShipped, undefined);
  }
});

test('the meeting setup asks both orders and counts a better-remembered deck only when both agree', async () => {
  const [c] = loadRealCases(['excalidraw']);
  const decks: Partial<Record<'sprint-review' | 'asked directly', Review>> = { 'sprint-review': { ...sample(), headline: 'SR headline' }, 'asked directly': { ...sample(), headline: 'Direct headline' } };
  // A judge that prefers the deck with more lines, but would remember the sprint-review deck in either position.
  const judge: ModelClient = {
    ask: async (r) => {
      const srIsA = r.messages[0]!.indexOf('SR headline') < r.messages[0]!.indexOf('Direct headline');
      return { model: 'fake', usage: { input: 0, output: 0 }, toolInput: { prefer: srIsA ? 'B' : 'A', why: 'Covers more.', deck_a: { unsupported: [], clarity: 4, coverage: 5 }, deck_b: { unsupported: [], clarity: 4, coverage: 5 }, remember: srIsA ? 'A' : 'B', remember_why: 'Fewer, clearer themes.' } };
    },
  };
  const { model, asked } = recording(judge);
  const pair = await judgeBoth(model, realConfig(c!), c!, { log: 'log', prs: '' }, decks, 'asked directly', 'meeting');
  assert.equal(asked.length, 2);
  assert.ok(asked.every((r) => r.tool === MEETING_TOOL && r.system === JUDGE_SYSTEM && /15-minute/.test(r.messages[0]!)));
  assert.equal(pair.setup, 'meeting');
  assert.equal(pair.outcome, 'loss');
  assert.equal(pair.remembered, 'win');
  assert.deepEqual(pair.orders.map((o) => o.rememberWhy), ['Fewer, clearer themes.', 'Fewer, clearer themes.']);
  // The list setup's answer is read as before: the extra fields change nothing.
  const listPair = await judgeBoth(judge, realConfig(c!), c!, { log: 'log', prs: '' }, decks, 'asked directly');
  assert.equal(listPair.remembered, undefined);
  assert.ok(listPair.orders.every((o) => o.remembered === undefined));
  assert.deepEqual(parseVerdict({ prefer: 'A', why: 'x', remember: 'B' }), parseVerdict({ prefer: 'A', why: 'x' }));
  // A split on remembering is a tie.
  const split: ModelClient = { ask: async () => ({ model: 'fake', usage: { input: 0, output: 0 }, toolInput: { prefer: 'tie', why: '', remember: 'A' } }) };
  assert.equal((await judgeBoth(split, realConfig(c!), c!, { log: '', prs: '' }, decks, 'asked directly', 'meeting')).remembered, 'tie');
});

test('setups are chosen by name, in a fixed order, all three by default', () => {
  assert.deepEqual(parseSetups(), ['list', 'budget', 'meeting']);
  assert.deepEqual(parseSetups('meeting,list'), ['list', 'meeting']);
  assert.throws(() => parseSetups('list,talk'), /Unknown judge setup talk: choose from list, budget, meeting/);
});

test('another model can judge: only the judge calls go to it, and the estimate and report say so', async () => {
  const dir = demoRepo();
  const c = demoCase(dir);
  const writer = recording();
  const judging = recording();
  const judgeConfig = realConfig(c, { provider: 'gemini', name: 'gemini-3.1-pro-preview' }).model;
  const run = await runJudge([c], writer.model, { name: 'claude-sonnet-5-5' }, { echo: false, yes: true, label: 'test', setups: ['list', 'meeting'], judge: { model: judging.model, config: judgeConfig }, fetch: fakeGitHub(dir).fetch });
  assert.ok(run.report);
  assert.equal(judging.asked.length, 4, 'both orders, list and meeting');
  assert.ok(judging.asked.every((r) => r.tool.name === JUDGE_TOOL.name));
  assert.ok(writer.asked.every((r) => r.tool.name !== JUDGE_TOOL.name), 'the writer is never the judge');
  assert.match(run.message, /\(the 4 judge calls with gemini-3\.1-pro-preview\)/);
  assert.match(run.report!, /Judged by gemini gemini-3\.1-pro-preview\./);
  assert.doesNotMatch(run.report!, /## Setup `budget`/, 'only the chosen setups');
  const p = await prepare(c, { name: 'claude-sonnet-5-5' }, fakeGitHub(dir).fetch);
  const config = realConfig(c, { name: 'claude-sonnet-5-5' });
  assert.equal(estimateJudge([p], config, { judge: config.model }).judge, undefined, 'the same model is no other judge');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { EchoModel } from '../bench/bench.ts';
import { deckText, estimateJudge, JUDGE_SYSTEM, JUDGE_TOOL, judgeBoth, judgedOf, judgeGate, judgePrompt, judgeReport, loadRealCases, logOf, outcomeOf, parseVerdict, prepare, realConfig, runJudge, type OrderVerdict, type RealCase } from '../bench/judge.ts';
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
  const estimate = estimateJudge([p], realConfig(c, { name: 'claude-sonnet-5-5' }));
  assert.equal(estimate.calls, 4 + 2 + 2, 'writer, reader, rewrite, final reader; the direct ask and its reader; two judge calls');
  assert.ok(estimate.usd! > 0);
  assert.equal(estimateJudge([p], realConfig(c), { prs: true }).calls, estimate.calls, 'no pull requests, no pasted variant');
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
  assert.equal(judged.length, 2, 'both orders');
  const writer = asked.find((r) => r.tool.name === 'presentation')!.messages[0]!;
  const direct = asked.find((r) => r.tool.name === 'answer')!.messages[0]!;
  for (const x of p.commits) assert.ok(writer.includes(x.subject) && direct.includes(x.subject), `both ways read ${x.subject}`);
  assert.equal(asked.filter((r) => r.tool.name === 'reading_report').length, 3, 'the pipeline\'s reader, then the same reader on both final decks');
  assert.ok(github.calls.length > calls, 'GitHub was read');
  assert.match(run.report!, /^# Blind judge: echo\n\nsprint-review against asked directly: \*\*0 wins, 1 ties, 0 losses\*\* over 1 repository\. A win needs both orders\./);
  assert.match(run.report!, /\| spoke \| asked directly \| tie \| tie \| \*\*tie\*\* \| 0 \/ 0 \| 3 \/ 3 \| 3 \/ 3 \|/);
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
  const { judgeReport, deckText } = await import('../bench/judge.ts');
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

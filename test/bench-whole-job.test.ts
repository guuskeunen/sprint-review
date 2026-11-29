import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { BASELINE_SYSTEM, EchoModel, loadCases } from '../bench/bench.ts';
import { type RealCase } from '../bench/judge.ts';
import { JUDGE_SYSTEM } from '../bench/judge-prompts.ts';
import {
  askByHand,
  attachments,
  BY_HAND,
  byHandImages,
  byHandRequest,
  byHandSteps,
  dropIn,
  estimateWholeJob,
  HTML_TOOL,
  htmlOf,
  IMAGE_TOKENS,
  judgeWholeOnce,
  ratedOf,
  realJob,
  runWholeJob,
  sampleJob,
  wholeJobCase,
  WholeJobEcho,
  wholeJobReport,
  wholeJudgePrompt,
  wholeJudgeTool,
  wholeOutcome,
  type Job,
  type Way,
  type WholeOrder,
} from '../bench/whole-job.ts';
import { MAX_SLIDES, measuresOf, openBrowser, rgbOf, type Capture, type CapturedDeck } from '../bench/whole-job-capture.ts';
import sharp from 'sharp';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderDeck } from '../src/deck/render.ts';
import { normalize } from '../src/config.ts';
import type { ModelClient, ModelRequest } from '../src/ai/model.ts';
import { demoRepo, fakeGitHub, sample } from './helpers.ts';

const screensCase = () => loadCases(['bike-shop-screens'])[0]!;

function recording(base: ModelClient = new WholeJobEcho(new EchoModel())): { model: ModelClient; asked: ModelRequest[] } {
  const asked: ModelRequest[] = [];
  return { model: { ask: (r: ModelRequest) => (asked.push(r), base.ask(r)) }, asked };
}

/** A real case on the demo repository, served by the fake GitHub API, as in the judge's tests. */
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

/** Small slide pictures, each its own shade, so a test can tell them apart. */
const PNGS = await Promise.all(Array.from({ length: 8 }, (_, i) => sharp({ create: { width: 64, height: 36, channels: 3, background: { r: i * 30, g: 100, b: 200 - i * 20 } } }).png().toBuffer()));

/** A captured deck without a browser, for the judge and the report; `from` picks its shades. */
function fakeDeck(n: number, total = n, from = 0): CapturedDeck {
  return { rule: 'slides', selector: '.slide', total, slides: Array.from({ length: n }, (_, i) => ({ png: PNGS[from + i]!, overflow: false, smallText: false, images: [], pictures: [], brand: null, logo: null, lines: [] })), unreached: 0 };
}

test('the request by hand is a natural message: no sprint-review rules, and the log, the pull requests, the brand and the screens exactly as given', async () => {
  const job = { ...(await sampleJob(screensCase(), {})), prs: '#88 Pay in three installments at checkout\n\nShoppers can split an order.\n\n---\n\n#90 Show stock' };
  const request = byHandRequest(job, job.log);
  assert.ok(request.includes(`\`\`\`\n${job.log}\n\`\`\``), 'the git log as copied');
  assert.ok(request.includes(`Pull requests:\n\n\`\`\`\n${job.prs}\n\`\`\``), 'the pull requests as copied');
  assert.match(request, /^Can you make a slide deck for our sprint review \(2026-11-03 to 2026-11-16\)\? It's for our business stakeholders \(marketing, sales and support\)\. We are Northside Cycles\. Spoke is the planning and customer app of a chain of bike repair shops\./);
  assert.match(request, /one self-contained HTML file that I can open in a browser and present from: one slide per screen, arrow keys to move\./);
  assert.match(request, /Please use our brand: color #0f766e, heading font Fraunces, body font Source Sans 3 and the logo attached\./);
  assert.deepEqual(job.screens.map((s) => s.key), ['customer-page-desktop', 'customer-page-phone', 'planner-desktop', 'repairs-phone'], 'the after-screenshots of the four screens the sprint changed');
  assert.match(request, /1\. Our logo: \{\{logo\}\}\n2\. Customer page \(desktop\): \{\{screenshot:customer-page-desktop\}\}\n3\. Customer page \(phone\): \{\{screenshot:customer-page-phone\}\}\n4\. Workshop planner \(desktop\): \{\{screenshot:planner-desktop\}\}\n5\. Repairs \(phone\): \{\{screenshot:repairs-phone\}\}/);
  // What sprint-review's writer is told and a person wouldn't write.
  const asking = request.slice(0, request.indexOf('Git log:'));
  for (const rule of [/sprint-review/i, /\bcit(e|ation)/i, /commit hash/i, /under the hood/i, /maintenance/i, /plain language/i, /at most/i, /\bwords?\b/i, /ticket/i, /invent/i, /jargon/i, /headline/i, /theme/i, /\bchecks?\b/i, /evidence/i, /numbers?\b/i, /instruction/i]) assert.doesNotMatch(asking, rule);

  // Each screenshot the case changed is the picture at the end of the sprint, the logo a PNG for the model.
  const images = await byHandImages(job);
  assert.equal(images.length, 5);
  assert.ok(images.every((i) => i.mediaType === 'image/jpeg' && i.data.length > 100));
  assert.equal(attachments(job)[0]!.placeholder, '{{logo}}');

  const { model, asked } = recording();
  const got = await askByHand(job, model);
  const r = asked[0]!;
  assert.equal(r.system, BASELINE_SYSTEM);
  assert.equal(r.tool.name, HTML_TOOL.name);
  assert.equal(r.images?.length, 5);
  assert.equal(r.messages.length, 1);
  assert.ok(r.maxTokens >= 32_000, 'room for a whole HTML file');
  assert.equal(got.replaced, 1, 'the echo deck uses one screenshot, dropped in');
  assert.ok(!got.html.includes('{{'));
});

test('a real repository without screenshots or a brand gets the same request without them', async () => {
  const dir = demoRepo();
  const job = await realJob(demoCase(dir), {}, fakeGitHub(dir).fetch);
  assert.deepEqual([job.screens.length, job.brand], [0, null]);
  const request = byHandRequest(job, job.log);
  assert.doesNotMatch(request, /attached|brand|placeholder/i);
  assert.match(request, /^Can you make a slide deck for our sprint review \(2026-11-03 to 2026-11-16\)\? It's for our business stakeholders \(marketing, sales and support\)\. Spoke is the planning app/);
  assert.equal((await byHandImages(job)).length, 0);
  assert.ok(request.includes(job.log));
  assert.deepEqual(byHandSteps(job).slice(0, 1), ['collect the git log of the sprint']);
  assert.ok(byHandSteps(job).length < byHandSteps(await sampleJob(screensCase(), {})).length, 'no screenshots to export or drop in');
});

test('the placeholders are replaced with the real pictures; unknown ones are kept and listed', async () => {
  const job = await sampleJob(screensCase(), {});
  const html = '<img src="{{screenshot:planner-desktop}}"><img src="{{ screenshot:repairs-phone }}"><img src="{{logo}}"><img src="{{screenshot:nope}}">';
  const out = dropIn(html, job);
  assert.equal(out.replaced, 3);
  assert.deepEqual(out.unknown, ['{{screenshot:nope}}']);
  assert.ok(out.html.includes(`src="data:image/png;base64,${job.screens.find((s) => s.key === 'planner-desktop')!.png.toString('base64')}"`));
  assert.ok(out.html.includes(`src="${job.brand!.logo!.uri}"`));
  assert.equal(htmlOf({ html: '```html\n<!doctype html><body>x</body>\n```' }), '<!doctype html><body>x</body>');
  assert.equal(htmlOf({ html: 'Sorry, I cannot.' }), null);
  assert.equal(htmlOf(null), null);
});

test('both decks are taken by the same rule: slide markup moved through with the arrow keys, else sections, else pages', async (t) => {
  const browser = await openBrowser();
  if (!browser) return t.skip('needs Chrome');
  try {
    const color = '#0f766e';
    const review = sample();
    const sr = await browser.capture(renderDeck(review, { color }), { brandColor: color });
    assert.equal(sr.rule, 'slides');
    assert.equal(sr.selector, '.slide');
    assert.ok(sr.total > MAX_SLIDES, 'the demo deck is longer than the cap');
    assert.equal(sr.slides.length, MAX_SLIDES);
    const m = measuresOf(sr);
    assert.deepEqual([m.overflowing, m.smallText, m.unreached], [0, 0, 0], 'sprint-review keeps its own design rules at 1280 x 720');
    assert.ok(m.screenshots > 0);
    assert.equal(m.brandSlides, MAX_SLIDES);
    assert.ok(sr.slides.every((s, i) => i === 0 || !s.png.equals(sr.slides[i - 1]!.png)), 'a new picture per slide');

    const echo = (await new WholeJobEcho(new EchoModel()).ask({ system: '', messages: ['color #0f766e {{screenshot:x}}'], tool: HTML_TOOL, maxTokens: 1 })).toolInput!.html as string;
    const byHand = await browser.capture(echo, { brandColor: color });
    assert.deepEqual([byHand.rule, byHand.selector, byHand.total, byHand.slides.length], ['slides', '.slide', 4, 4], 'the same rule finds the slides of a deck made by hand');

    const stacked = await browser.capture('<!doctype html><style>body{margin:0}section{height:720px;font:32px sans-serif}</style><section>One</section><section>Two <small style="font-size:10px">tiny</small></section><section><p style="position:relative;top:690px">Off the slide</p></section>');
    assert.deepEqual([stacked.rule, stacked.selector, stacked.slides.length], ['slides', 'section', 3], 'stacked sections are scrolled into view');
    assert.deepEqual(stacked.slides.map((s) => [s.smallText, s.overflow, s.brand]), [[false, false, null], [true, false, null], [false, true, null]]);

    const paged = await browser.capture('<!doctype html><body style="margin:0;font:30px sans-serif"><div style="height:2000px">A long page</div></body>');
    assert.deepEqual([paged.rule, paged.slides.length], ['pages', 3]);
    assert.equal(rgbOf('#0F766E'), 'rgb(15, 118, 110)');
  } finally {
    await browser.close();
  }
});

test('the judge sees only "Deck A" and "Deck B": nothing names a way, and both orders are asked with the slides swapped', async () => {
  const job = await sampleJob(screensCase(), {});
  const prompt = wholeJudgePrompt(job, { a: 3, b: 2, aMore: true, bMore: false });
  const tool = JSON.stringify(wholeJudgeTool(job));
  for (const text of [prompt.slice(0, prompt.indexOf('Commit log:')), JUDGE_SYSTEM, tool]) {
    assert.doesNotMatch(text, /sprint-review|by hand|chat|person|pipeline|tool|checks?\b|model|placeholder|generated|automat|claude|gpt|gemini|html/i);
  }
  assert.match(prompt, /The pictures come in this order: first the product's logo, a screenshot of Customer page \(desktop\), .*, then the 3 slides of Deck A, in order \(its first 3; it has more\), then the 2 slides of Deck B, in order\./);
  assert.match(prompt, /15-minute sprint review with business stakeholders/);
  assert.match(prompt, /use of the product's real screens/);
  assert.deepEqual(wholeJudgeTool(job).input_schema.properties.deck_a.required, ['unsupported', 'clarity', 'visual', 'screens', 'coverage']);
  const noScreens: Job = { ...job, screens: [], brand: null };
  const plain = wholeJudgePrompt(noScreens, { a: 1, b: 1, aMore: false, bMore: false });
  assert.doesNotMatch(plain.slice(0, plain.indexOf('Commit log:')), /real screens|brand|screenshot/);
  assert.deepEqual(wholeJudgeTool(noScreens).input_schema.properties.deck_a.required, ['unsupported', 'clarity', 'visual', 'coverage']);

  const decks = { 'sprint-review': fakeDeck(3, 14), [BY_HAND]: fakeDeck(2, 2, 3) } as Record<Way, CapturedDeck>;
  const asked: ModelRequest[] = [];
  const judge: ModelClient = {
    ask: async (r) => {
      asked.push(r);
      // Prefers whichever deck is A: a position bias, which the swap turns into a tie.
      return { model: 'm', usage: { input: 1, output: 1 }, toolInput: { prefer: 'A', why: 'First.', deck_a: { unsupported: ['A made-up line'], clarity: 5, visual: 4, screens: 4, coverage: 3 }, deck_b: { unsupported: [], clarity: 2, visual: 2, screens: 1, coverage: 2 } } };
    },
  };
  const first = await judgeWholeOnce(judge, job, decks, 'sprint-review', BY_HAND);
  const second = await judgeWholeOnce(judge, job, decks, BY_HAND, 'sprint-review');
  const evidence = attachments(job).length;
  assert.equal(asked[0]!.images!.length, evidence + 5);
  assert.equal(asked[0]!.system, JUDGE_SYSTEM);
  // The same slides, the other way round: A's three, then B's two; then B's two, then A's three.
  const slidesOf = (r: ModelRequest) => r.images!.slice(evidence).map((i) => i.data);
  assert.deepEqual(slidesOf(asked[1]!), [...slidesOf(asked[0]!).slice(3), ...slidesOf(asked[0]!).slice(0, 3)]);
  assert.match(asked[1]!.messages[0]!, /the 2 slides of Deck A, in order, then the 3 slides of Deck B, in order \(its first 3; it has more\)/);
  assert.deepEqual([first.preferred, second.preferred], ['sprint-review', BY_HAND]);
  assert.equal(wholeOutcome([first, second]), 'tie');
});

test('a win needs both orders; the ratings are averaged over both', () => {
  const order = (a: Way, preferred: WholeOrder['preferred'], sr: number, bh: number): WholeOrder => ({
    a,
    b: a === 'sprint-review' ? BY_HAND : 'sprint-review',
    preferred,
    why: '',
    byWay: { 'sprint-review': { unsupported: sr > 3 ? [] : ['x'], clarity: sr, visual: sr, screens: null, coverage: sr }, [BY_HAND]: { unsupported: [], clarity: bh, visual: bh, screens: null, coverage: bh } },
  });
  assert.equal(wholeOutcome([order('sprint-review', 'sprint-review', 5, 3), order(BY_HAND, 'sprint-review', 4, 3)]), 'win');
  assert.equal(wholeOutcome([order('sprint-review', BY_HAND, 2, 4), order(BY_HAND, BY_HAND, 2, 4)]), 'loss');
  assert.equal(wholeOutcome([order('sprint-review', 'sprint-review', 5, 3), order(BY_HAND, 'tie', 4, 3)]), 'tie');
  assert.equal(wholeOutcome([order('sprint-review', 'sprint-review', 5, 3), order(BY_HAND, null, 4, 3)]), 'tie');
  assert.equal(wholeOutcome([order('sprint-review', 'sprint-review', 5, 3)]), 'tie', 'one order is no win');
  const r = ratedOf([order('sprint-review', 'sprint-review', 5, 3), order(BY_HAND, 'sprint-review', 3, 2)], 'sprint-review');
  assert.deepEqual(r, { unsupported: 0.5, quoted: ['x'], clarity: 4, visual: 4, screens: null, coverage: 4 });
  assert.equal(ratedOf([], BY_HAND).clarity, null);
});

test('the cost is estimated with the pictures and asked for first; a rejected key stops the run', async () => {
  const job = await sampleJob(screensCase(), {});
  const config = normalize({ model: { name: 'claude-sonnet-5-5' } }, process.cwd());
  const e = estimateWholeJob([job], config);
  const pictures = attachments(job).length;
  // Three calls of the writer, its reader and a rewrite; three picture calls per screenshot... up to 6 picks; one by hand; two judge calls.
  assert.equal(e.calls, 3 + 2 * job.screens.length + Math.min(6, job.screens.length) + 1 + 2);
  assert.ok(e.input > (pictures + 2 * (pictures + 2 * MAX_SLIDES)) * IMAGE_TOKENS, 'the pictures of the request and of both judge calls');
  assert.ok(e.usd! > 0);
  assert.equal(estimateWholeJob([job], normalize({ model: { provider: 'ollama', name: 'qwen3:32b' } }, process.cwd())).usd, null);
  assert.match(estimateWholeJob([job], config, normalize({ model: { provider: 'gemini', name: 'gemini-3.1-pro-preview' } }, process.cwd())).model, /claude-sonnet-5-5, judged by gemini-3\.1-pro-preview/);

  const never: ModelClient = { ask: async () => { throw new Error('the model must not be asked'); } };
  const gated = await runWholeJob({ samples: [screensCase()], reals: [] }, never, { name: 'claude-sonnet-5-5' }, { echo: false, yes: false, label: 'test', capture: async () => fakeDeck(1) });
  assert.equal(gated.report, null);
  assert.match(gated.message, /^Estimated cost: \d+ calls, about [\d,]+ input and [\d,]+ output tokens with claude-sonnet-5-5: about \$\d+\.\d\d\.\nNothing was sent to the model\. Run again with --yes to spend it\.$/);

  const rejected: ModelClient = { ask: async () => { throw new Error('Anthropic API 401: invalid x-api-key'); } };
  await assert.rejects(wholeJobCase(job, rejected, rejected, async () => fakeDeck(1)), /401/);
  // Any other failure is that way's error: nothing to judge, no verdict.
  const broken: ModelClient = { ask: async (r) => (r.tool.name === HTML_TOOL.name ? { model: 'echo', usage: { input: 0, output: 0 }, toolInput: { html: 'no deck' } } : new WholeJobEcho(new EchoModel()).ask(r)) };
  const r = await wholeJobCase(job, broken, broken, async () => fakeDeck(2));
  assert.equal(r.ways[BY_HAND]!.error, 'The answer held no HTML file.');
  assert.equal(r.outcome, null);
  assert.match(wholeJobReport([r], 'x'), /0 wins, 0 ties, 0 losses\*\* over 0 cases \(1 not judged: a way gave no deck\)/);
});

test('--whole-job --echo runs offline end to end: both decks rendered, taken and judged in both orders', async (t) => {
  const browser = await openBrowser();
  if (!browser) return t.skip('needs Chrome');
  try {
    const dir = demoRepo();
    const github = fakeGitHub(dir);
    const { model, asked } = recording();
    const capture: Capture = browser.capture;
    const save = mkdtempSync(join(tmpdir(), 'whole-job-echo-'));
    const run = await runWholeJob({ samples: [screensCase()], reals: [demoCase(dir)] }, model, {}, { echo: true, yes: false, label: 'echo', fetch: github.fetch, capture, save });
    assert.ok(existsSync(join(save, 'bike-shop-screens', 'manifest.json')) && existsSync(join(save, 'spoke', 'manifest.json')), 'a manifest per case');
    assert.match(run.report!, /## Delivery score\n/);
    assert.match(run.report!, /\| Verified lines \| \d+\/\d+ \(100%\) \| 0\/\d+/);
    assert.ok(run.report);
    assert.equal(asked.filter((r) => r.tool.name === 'deck_verdict').length, 4, 'two cases, both orders');
    assert.equal(asked.filter((r) => r.tool.name === HTML_TOOL.name).length, 2);
    assert.match(run.report!, /^# The whole job: echo\n\nsprint-review against by hand in a chat: \*\*0 wins, 2 ties, 0 losses\*\* over 2 cases\. A win needs both orders\./);
    assert.match(run.report!, /\| bike-shop-screens \| tie \| tie \| \*\*tie\*\* \| 0 \/ 0 \| 3 \/ 3 \| 3 \/ 3 \| 3 \/ 3 \| 3 \/ 3 \|/);
    assert.match(run.report!, /\| spoke \| tie \| tie \| \*\*tie\*\* \| 0 \/ 0 \| 3 \/ 3 \| 3 \/ 3 \| no screenshots \| 3 \/ 3 \|/);
    assert.match(run.report!, /\| bike-shop-screens \| sprint-review \| \d+ \/ \d+ \| `\.slide` \| 0 \| 0 \| \d+ \| \d+ of \d+ slides \| n\/a \|/);
    assert.match(run.report!, /\| bike-shop-screens \| by hand in a chat \| 4 \/ 4 \| `\.slide` \| 0 \| 0 \| 1 \| 4 of 4 slides \| 1 \|/);
    assert.match(run.report!, /\| spoke \| by hand in a chat \| 3 \/ 3 \| `\.slide` \| 0 \| 0 \| 0 \| no brand color \| 0 \|/);
    assert.match(run.report!, /\| bike-shop-screens \| by hand in a chat \| 8 \(estimate\) \| [\d.]+ s \| 1 \| 0 \/ 0 \| \$0\.00 \|/);
    assert.match(run.report!, /\| spoke \| real repository \| 2026-11-03 to 2026-11-16 \| \d+ \|/);
  } finally {
    await browser.close();
  }
});

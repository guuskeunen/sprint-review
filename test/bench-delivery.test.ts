import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { EchoModel, loadCases } from '../bench/bench.ts';
import { deliveryOf, deliverySection, jaccard, matchScreen, NOT_SAVED, printScreens, recordOf, reproducibleOf, type DeckRecord, type DeliveryCase, type SlideRecord } from '../bench/delivery.ts';
import { NOT_AVAILABLE, verifiedLines, type Recorded } from '../bench/what-you-get.ts';
import { attachments, BY_HAND, estimateWholeJob, HTML_TOOL, sampleJob, screenFilesOf, wholeJobCase, WholeJobEcho, type Manifest } from '../bench/whole-job.ts';
import { loadSaved, runRejudge } from '../bench/whole-job-saved.ts';
import { openBrowser, type CapturedDeck } from '../bench/whole-job-capture.ts';
import { closeUp } from '../src/screens/close-ups.ts';
import { renderDeck } from '../src/deck/render.ts';
import { normalize } from '../src/config.ts';
import type { ModelClient, ModelRequest } from '../src/ai/model.ts';
import { sample } from './helpers.ts';

const screensCase = () => loadCases(['bike-shop-screens'])[0]!;
const files = screenFilesOf(screensCase());
const file = (id: string) => files.find((f) => f.id === id)!;
const uri = (png: Buffer) => `data:image/png;base64,${png.toString('base64')}`;

test('the case\'s screenshot files: before and after per changed screen, the after ones what the person attaches', () => {
  assert.deepEqual(files.map((f) => f.id), ['customer-page-desktop@before', 'customer-page-desktop@after', 'customer-page-phone@before', 'customer-page-phone@after', 'planner-desktop@before', 'planner-desktop@after', 'repairs-phone@before', 'repairs-phone@after']);
  assert.ok(files.every((f) => f.changed));
  assert.equal(file('planner-desktop@after').name, 'Workshop planner (desktop)');
});

test('a picture on a slide is matched to its screenshot file: the same bytes, re-encoded, without its margin, a close-up; another picture is none', async () => {
  const prints = await printScreens(files);
  const after = file('planner-desktop@after').png;
  assert.equal(await matchScreen(after, prints), 'planner-desktop@after');
  // Smaller and as a JPEG, as a deck may embed it.
  assert.equal(await matchScreen(await sharp(after).resize(600).jpeg({ quality: 70 }).toBuffer(), prints), 'planner-desktop@after');
  assert.equal(await matchScreen(await sharp(file('customer-page-desktop@before').png).jpeg().toBuffer(), prints), 'customer-page-desktop@before', 'before and after are told apart');
  // Without its plain margin, as sprint-review shows a screenshot with screenshots.ignore.
  const meta = await sharp(file('customer-page-desktop@after').png).metadata();
  const trimmed = await sharp(file('customer-page-desktop@after').png).extract({ left: 18, top: 14, width: meta.width! - 36, height: meta.height! - 28 }).png().toBuffer();
  assert.equal(await matchScreen(trimmed, prints), 'customer-page-desktop@after');
  // sprint-review's close-up: a part cut out at the screenshot's own scale.
  const part = (await closeUp(after, { x: 0.55, y: 0.25, w: 0.3, h: 0.25 }))!;
  assert.match((await matchScreen(part, prints)) ?? 'none', /^planner-desktop@/);
  // Not a screen of the product.
  const other = await sharp({ create: { width: 800, height: 450, channels: 3, background: '#336699' } }).composite([{ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><circle cx="400" cy="225" r="150" fill="#ffcc00"/><rect x="40" y="40" width="200" height="80" fill="#fff"/></svg>') }]).png().toBuffer();
  assert.equal(await matchScreen(other, prints), null);
  assert.equal(await matchScreen(await sharp({ create: { width: 400, height: 300, channels: 3, background: '#ffffff' } }).png().toBuffer(), prints), null);
});

test('verified lines: the headline, points, also shipped and under the hood the writer tied to a sprint commit, followed back through a rewrite', () => {
  const hashes = ['aaaaaaa1111111111111111111111111111111111', 'bbbbbbb2222222222222222222222222222222222'];
  const review = {
    ...sample(),
    headline: 'Repairs are faster to book',
    themes: [{ ...sample().themes[0]!, points: ['The planner shows progress', 'Tickets come from a photo'] }],
    alsoShipped: ['Badges share one color'],
    underTheHood: [{ text: 'Builds run on a newer tool', kind: 'maintenance' as const }],
    checks: [{ kind: 'corrected' as const, text: 'Ticket reading from photos → Tickets come from a photo', reason: 'Rewritten' }],
  };
  const recorded: Recorded[] = [
    {
      tool: 'presentation',
      input: {
        headline: { text: 'Repairs are faster to book', commits: ['aaaaaaa'] },
        themes: [{ points: [{ text: 'The planner shows progress', commits: ['bbbbbbb'] }, { text: 'Ticket reading from photos', commits: ['aaaaaaa'] }] }],
        also_shipped: [{ text: 'Badges share one color', commits: ['ccccccc'] }],
        under_the_hood: [{ text: 'Builds run on a newer tool', commits: ['bbbbbbb'] }],
      },
    },
  ];
  assert.deepEqual(verifiedLines(review, recorded, hashes), { tied: 4, lines: 5 }, 'the also-shipped line names no commit of the sprint');
});

/** A slide of a deck record, as the capture would keep it. */
const slide = (lines: [string, boolean, string][], screens: (string | null)[] = [], extra: Partial<SlideRecord> = {}): SlideRecord => ({
  overflow: false,
  smallText: false,
  images: screens.map((_, i) => `img${i}:${screens[i]}`),
  brand: false,
  logo: false,
  lines: lines.map(([text, heading, font]) => ({ text, heading, font })),
  screens,
  ...extra,
});
const deck = (slides: SlideRecord[]): DeckRecord => ({ rule: 'slides', selector: '.slide', total: slides.length, unreached: 0, slides });

const HASH = 'abc1234def5678abc1234def5678abc1234def56';
const caseFor = (): DeliveryCase => ({
  hashes: [HASH],
  sources: ['Cut the wait by 40% at the front desk'],
  screens: files.map((f) => ({ id: f.id, key: f.key, name: f.name, version: f.version, changed: f.changed })),
  pairs: ['planner', 'repairs'],
  brand: { color: '#0f766e', logo: true, heading: 'Fraunces', body: 'Source Sans 3' },
});

const srDeck = deck([
  slide([['Sprint review', true, 'Fraunces'], ['November 3 to 16', false, 'Source Sans 3']], ['customer-page-desktop@after'], { brand: true, logo: true }),
  slide([['The planner shows progress', true, 'Fraunces'], ['Each job shows how far along it is', false, 'Source Sans 3'], ['Waiting is down 40% at the front desk', false, 'Source Sans 3']], ['planner-desktop@before', 'planner-desktop@after'], { brand: true }),
]);
const chatDeck = deck([
  slide([['Sprint Review', true, 'Inter'], ['Shipped in abc1234: the planner shows progress for every job', false, 'Inter']]),
  slide([['Highlights', true, 'Inter'], ['Checkout is 3x faster for every shopper now', false, 'Inter'], ['#42 handwritten tickets are read from a photo at the front desk by the new scanner flow today', false, 'Inter'], ['Two', false, 'Inter']], ['customer-page-desktop@after', null], { overflow: true, smallText: true }),
]);

test('the delivery score of a sprint-review deck and a chat deck, measured the same way, "not available" where a way can\'t', () => {
  const effort = { steps: '1 (0 when scheduled)', seconds: 42, usd: 0.12 };
  const sr = deliveryOf(caseFor(), { pipeline: true, deck: srDeck, verified: { tied: 9, lines: 10 }, effort, formats: ['deck.html', 'deck.pptx'] })!;
  assert.deepEqual(sr.verified, { tied: 9, lines: 10 });
  assert.deepEqual(sr.screenshots, { real: 3, shown: 3, pairs: { found: ['planner'], expected: ['planner', 'repairs'] }, covered: { shown: ['customer-page-desktop', 'planner-desktop'], changed: ['customer-page-desktop', 'customer-page-phone', 'planner-desktop', 'repairs-phone'] } });
  assert.deepEqual(sr.brand, { color: true, logo: true, heading: { on: 2, of: 2 }, body: { on: 3, of: 3 } });
  assert.deepEqual(sr.safe, { invented: [], refs: [] }, '40% is in the sources');
  assert.equal(sr.reproducible, null);

  const bh = deliveryOf(caseFor(), { pipeline: false, deck: chatDeck, effort: { steps: '8 (estimate)', seconds: 30, usd: 0.2 }, formats: ['one HTML file'] })!;
  assert.deepEqual(bh.verified, { tied: 1, lines: 3 }, 'only the line that holds a sprint hash; "Two" is no point');
  assert.deepEqual(bh.screenshots, { real: 1, shown: 2, pairs: NOT_AVAILABLE, covered: { shown: ['customer-page-desktop'], changed: ['customer-page-desktop', 'customer-page-phone', 'planner-desktop', 'repairs-phone'] } });
  assert.deepEqual(bh.brand, { color: false, logo: false, heading: { on: 0, of: 2 }, body: { on: 0, of: 4 } });
  assert.deepEqual(bh.readable, { slides: 2, overflowing: 1, smallText: 1, points: 3, over: ['#42 handwritten tickets are read from a photo at the front desk by the new scanner flow today'] });
  assert.deepEqual(bh.safe, { invented: ['3x'], refs: ['#42'] });

  assert.equal(deliveryOf(caseFor(), { pipeline: true, deck: srDeck, verified: null, effort: null, formats: null })!.verified, NOT_SAVED, 'a folder without the record says so');
  assert.equal(deliveryOf(caseFor(), { pipeline: true, deck: null, effort: null, formats: null }), null);
  const plain = deliveryOf({ ...caseFor(), screens: [], pairs: [], brand: null }, { pipeline: false, deck: chatDeck, effort: null, formats: null })!;
  assert.deepEqual([plain.screenshots, plain.brand], [null, null]);

  const md = deliverySection([
    { name: 'bike-shop-screens', ways: [{ label: 'sprint-review', delivery: sr }, { label: BY_HAND, delivery: bh }] },
    { name: 'excalidraw', ways: [{ label: 'sprint-review', delivery: sr }, { label: BY_HAND, delivery: null, error: 'The answer held no HTML file.' }] },
  ]);
  assert.match(md, /^## Delivery score\n/);
  assert.match(md, /### bike-shop-screens\n\n\| Measure \| sprint-review \| by hand in a chat \|\n\|---\|---\|---\|\n\| Verified lines \| 9\/10 \(90%\) \| 1\/3 \(33%\) \|/);
  assert.match(md, /\| Before\/after pairs \| 1\/2 \| not available \|/);
  assert.match(md, /\| Real screenshots \(of shown\) \| 3\/3 \| 1\/2 \|/);
  assert.match(md, /\| Heading font \| 2\/2 headings \| 0\/2 headings \|/);
  assert.match(md, /\| Reproducible \| not measured \(--repeat 2\) \| not measured \(--repeat 2\) \|/);
  assert.match(md, /\| Formats \| deck\.html, deck\.pptx \| one HTML file \|/);
  assert.match(md, /\| Verified lines \| 9\/10 \(90%\) \| failed: The answer held no HTML file\. \|/);
  assert.match(md, /- by hand in a chat, invented numbers: 3x/);
  assert.match(md, /### All 2 cases[\s\S]*\| Verified lines \| 18\/20 \(90%\) \| 1\/3 \(33%\) \|[\s\S]*\| Model cost \| \$0\.24 \| \$0\.20 \|/);
  assert.match(md, /How each measure is computed:[\s\S]*\*\*Verified lines\*\*[\s\S]*\*\*Real screenshots\*\*[\s\S]*\*\*Brand\*\*[\s\S]*\*\*Readable\*\*[\s\S]*\*\*Safe\*\*[\s\S]*\*\*Reproducible\*\*[\s\S]*\*\*Effort\*\*/);
});

test('reproducible: the overlap of normalized titles between runs', () => {
  assert.equal(jaccard(['Customer page', 'Planner!'], ['customer page', 'Repairs']), 1 / 3);
  assert.equal(jaccard([], []), 1);
  assert.equal(reproducibleOf([{ titles: ['A'], verified: 100 }]), null, 'one run measures nothing');
  assert.deepEqual(reproducibleOf([{ titles: ['A', 'B'], verified: 100 }, { titles: ['a', 'C'], verified: 90 }]), { titles: 0.33, counts: [2, 2], verified: [100, 90] });
});

test('the capture reads each slide\'s lines, fonts, logo and pictures; sprint-review\'s deck pairs its before and after pictures', async (t) => {
  const browser = await openBrowser();
  if (!browser) return t.skip('needs Chrome');
  try {
    const logo = screensCase().config.brand as { logo: string };
    const shot = uri(file('repairs-phone@after').png);
    const chat = `<!doctype html><style>body{margin:0}.slide{height:720px;padding:40px;font:28px "Source Sans 3",sans-serif}h2{font-family:"Fraunces",serif}</style>
<section class="slide"><img src="${logo.logo}" style="width:40px"><h2>Sprint <em>review</em></h2><p>Shipped in <b>abc1234</b>: progress per job</p><aside style="display:none">Hidden notes</aside></section>
<section class="slide"><h2>Repairs</h2><ul><li>Tables scroll <i>sideways</i> on a phone</li><li>Badges share one color</li></ul><img src="${shot}" style="height:500px"></section>`;
    const captured = await browser.capture(chat, { brandColor: '#0f766e', logo: logo.logo });
    const record = await recordOf(captured, files);
    assert.deepEqual(record.slides.map((s) => s.lines.map((l) => [l.text, l.heading, l.font])), [
      [['Sprint review', true, 'Fraunces'], ['Shipped in abc1234: progress per job', false, 'Source Sans 3']],
      [['Repairs', true, 'Fraunces'], ['Tables scroll sideways on a phone', false, 'Source Sans 3'], ['Badges share one color', false, 'Source Sans 3']],
    ]);
    assert.deepEqual(record.slides.map((s) => s.logo), [true, false]);
    assert.deepEqual(record.slides[1]!.screens, ['repairs-phone@after']);

    const brand = { color: '#0f766e', logo: logo.logo, fonts: { heading: 'Fraunces', body: 'Source Sans 3' } };
    const sr = await recordOf(await browser.capture(renderDeck(sample(), brand), { brandColor: brand.color, logo: brand.logo }), files);
    const d = deliveryOf({ ...caseFor(), pairs: ['customer-page', 'planner', 'repairs'] }, { pipeline: true, deck: sr, verified: { tied: 1, lines: 1 }, effort: null, formats: null })!;
    assert.deepEqual(d.screenshots && d.screenshots.pairs, { found: ['customer-page', 'planner', 'repairs'], expected: ['customer-page', 'planner', 'repairs'] }, 'the before and after slides, with their margins trimmed and parts left out');
    assert.equal(d.screenshots!.real, d.screenshots!.shown);
    assert.deepEqual([d.brand!.color, d.brand!.logo, d.brand!.heading!.on === d.brand!.heading!.of, d.brand!.body!.on === d.brand!.body!.of], [true, true, true, true]);
  } finally {
    await browser.close();
  }
});

/** A captured deck without a browser: plain slides with one line each. */
const fakeCapture = async (): Promise<CapturedDeck> => {
  const png = await sharp({ create: { width: 64, height: 36, channels: 3, background: '#888888' } }).png().toBuffer();
  return { rule: 'slides', selector: '.slide', total: 2, unreached: 0, slides: [0, 1].map((i) => ({ png, overflow: false, smallText: false, images: [], pictures: [], brand: true, logo: null, lines: [{ text: `Slide ${i} says what changed`, heading: false, font: 'Fraunces' }] })) };
};

function recording(base: ModelClient = new WholeJobEcho(new EchoModel())): { model: ModelClient; asked: ModelRequest[] } {
  const asked: ModelRequest[] = [];
  return { model: { ask: (r: ModelRequest) => (asked.push(r), base.ask(r)) }, asked };
}

test('--from: a saved run is loaded from its manifest and only the judge is asked, in both orders, with the estimate first', async () => {
  const job = await sampleJob(screensCase(), {});
  const save = mkdtempSync(join(tmpdir(), 'whole-job-saved-'));
  const echo = new WholeJobEcho(new EchoModel());
  const made = await wholeJobCase(job, echo, echo, fakeCapture, { save });
  const dir = join(save, 'bike-shop-screens');
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Manifest;
  assert.equal(made.saved, dir);
  assert.deepEqual([manifest.version, manifest.case, manifest.evidence.log, manifest.ways['sprint-review']!.html, manifest.ways[BY_HAND]!.slides], [1, 'bike-shop-screens', job.log, 'sprint-review.html', ['by-hand-in-a-chat-01.png', 'by-hand-in-a-chat-02.png']]);
  assert.ok(manifest.screens.every((s) => existsSync(join(dir, s.file))) && existsSync(join(dir, 'sprint-review-files', 'review.json')));
  assert.deepEqual(manifest.attached, job.screens.map((s) => `${s.key}@after`));

  const gemini = normalize({ model: { provider: 'gemini', name: 'gemini-3.1-pro-preview' } }, process.cwd());
  const never: ModelClient = { ask: async () => { throw new Error('the model must not be asked'); } };
  const gated = await runRejudge(save, { model: never, config: gemini }, { echo: false, yes: false, label: 'x' });
  assert.equal(gated.report, null);
  assert.match(gated.message, /^Estimated cost: 2 calls, about [\d,]+ input and [\d,]+ output tokens with gemini-3\.1-pro-preview: about \$\d+\.\d\d\.\nNothing was sent/);

  const { model, asked } = recording();
  const run = await runRejudge(save, { model, config: gemini }, { echo: false, yes: true, label: 'run judged again by gemini gemini-3.1-pro-preview' });
  assert.deepEqual(asked.map((r) => r.tool.name), ['deck_verdict', 'deck_verdict'], 'no generation, only the judge in both orders');
  const evidence = attachments(job).length;
  assert.equal(asked[0]!.images!.length, evidence + 4, 'the evidence pictures and the saved slides');
  assert.ok(asked[0]!.messages[0]!.includes(job.log));
  assert.equal(asked[0]!.maxTokens, gemini.model.maxTokens);
  assert.match(run.report!, /^# The whole job: run judged again by gemini gemini-3\.1-pro-preview\n/);
  assert.match(run.report!, /\| bike-shop-screens \| tie \| tie \| \*\*tie\*\* \|/);
  assert.match(run.report!, /## Delivery score[\s\S]*\| Verified lines \| \d+\/\d+ \(100%\) \| 0\/2 \(0%\) \|/);
  assert.match(run.report!, /Judged again from .*without making the decks again/);
  const loaded = await loadSaved(dir, gemini);
  assert.deepEqual(loaded.result.delivery, made.delivery, 'the delivery score measured again from the saved records is the same');

  const rejected: ModelClient = { ask: async () => { throw new Error('Gemini API 403: API key not valid'); } };
  await assert.rejects(runRejudge(save, { model: rejected, config: gemini }, { echo: false, yes: true, label: 'x' }), /403/);
});

test('--repeat 2 runs each way twice, judges the first, and counts both in the estimate', async () => {
  const job = await sampleJob(screensCase(), {});
  const { model, asked } = recording();
  const r = await wholeJobCase(job, model, model, fakeCapture, { repeat: 2 });
  assert.equal(asked.filter((x) => x.tool.name === HTML_TOOL.name).length, 2);
  assert.equal(asked.filter((x) => x.tool.name === 'deck_verdict').length, 2, 'the judge looks at the first run only');
  assert.deepEqual(r.delivery['sprint-review']!.reproducible!.verified, [100, 100]);
  assert.equal(r.delivery['sprint-review']!.reproducible!.titles, 1, 'the echo writer writes the same themes twice');
  assert.equal(r.delivery[BY_HAND]!.reproducible!.titles, 1);
  const config = normalize({ model: { name: 'claude-sonnet-5-5' } }, process.cwd());
  const once = estimateWholeJob([job], config);
  const twice = estimateWholeJob([job], config, config, undefined, 2);
  assert.equal(twice.calls, 2 * once.calls - 2, 'both ways twice, the two judge calls once');
});

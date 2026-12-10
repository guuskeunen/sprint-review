import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalize } from '../../src/config.ts';
import { renderDeck } from '../../src/deck/render.ts';
import { planDeck } from '../../src/deck/plan.ts';
import { renderMarkdown } from '../../src/deck/markdown.ts';
import { lastTime, previousReview } from '../../src/review/previous.ts';
import { validReview } from '../../src/review/review.ts';
import { sample } from '../helpers.ts';

function outputs(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-review-prev-'));
  const write = (day: string, done: boolean[]) => {
    mkdirSync(join(dir, 'sprint-reviews', day), { recursive: true });
    const r = { ...sample(), until: day, milestones: ['Book online', 'Planner', 'Text message', 'Reorder parts', 'Loyalty'].map((text, i) => ({ text, done: done[i] ?? false })) };
    writeFileSync(join(dir, 'sprint-reviews', day, 'review.json'), JSON.stringify(r));
  };
  write('2026-10-19', [true]);
  write('2026-11-02', [true, true]);
  write('2026-11-16', [true, true, true, true]);
  return dir;
}

test('last sprint we said: the previous review\'s next milestones, and whether they are done now', () => {
  const dir = outputs();
  const config = normalize({}, dir);
  const prev = previousReview(config, '2026-11-16');
  assert.equal(prev?.until, '2026-11-02', 'the newest review before this one, not this one itself');
  const now = ['Book online', 'Planner', 'Text message', 'Reorder parts', 'Loyalty'].map((text, i) => ({ text, done: i < 3 }));
  const said = lastTime(prev, now, [])!;
  assert.deepEqual(said.items, [{ text: 'Text message', done: true }, { text: 'Reorder parts', done: false }, { text: 'Loyalty', done: false }]);
  assert.equal(lastTime(null, now, []), undefined);
  assert.equal(previousReview(normalize({}, mkdtempSync(join(tmpdir(), 'sr-empty-'))), '2026-11-16'), null);

  const html = renderDeck({ ...sample(), lastTime: said });
  assert.match(html, /How far we got on what we said was next/);
  assert.doesNotMatch(html, /1 of 3/, 'no score: milestones take several sprints');
  assert.ok(html.indexOf('data-ref="lastTime"') < html.indexOf('data-ref="theme-0"'), 'before the new work');
});

test('last sprint we said: each item shows the themes that moved it this sprint, and the slide is left out when nothing moved', () => {
  const prev = { ...sample(), until: '2026-11-02', milestones: ['Book online', 'Planner', 'Text message'].map((text) => ({ text, done: false })) };
  const now = ['Book online', 'Planner', 'Text message'].map((text) => ({ text, done: false }));
  const themes = [
    { ...sample().themes[0]!, title: 'Booking without a phone call', milestone: 0 },
    { ...sample().themes[0]!, title: 'Booking on a phone', milestone: 0 },
    { ...sample().themes[0]!, title: 'A faster till', milestone: null },
  ];
  const said = lastTime(prev, now, themes)!;
  assert.deepEqual(said.items, [
    { text: 'Book online', done: false, moved: ['Booking without a phone call', 'Booking on a phone'] },
    { text: 'Planner', done: false },
    { text: 'Text message', done: false },
  ]);
  const review = { ...sample(), lastTime: said };
  const html = renderDeck(review);
  assert.match(html, /<li class="rise moved"[^>]*><span class="tag">In progress<\/span><span>Book online<\/span><small>Booking without a phone call · Booking on a phone<\/small>/);
  assert.match(html, /<span class="tag">Not yet<\/span><span>Planner<\/span>/);
  assert.match(renderMarkdown(review), /- \[ \] Book online \(In progress: Booking without a phone call · Booking on a phone\)/);
  const finished = { ...review, lastTime: { ...said, items: [{ ...said.items[0]!, done: true }] } };
  assert.match(renderMarkdown(finished), /- \[x\] Book online \(Booking without a phone call · Booking on a phone\)$/m, 'done, with the themes that finished it');
  assert.match(renderDeck(finished), /<li class="rise done"[^>]*><span class="tag">Done<\/span><span>Book online<\/span><small>/);
  assert.equal(validReview(review).lastTime, said, 'moved is valid in review.json');
  assert.throws(() => validReview({ ...review, lastTime: { ...said, items: [{ text: 'x', done: false, moved: 'all' }] } }), /lastTime/);

  // Nothing done and nothing moved reads as "the team got nothing done": no slide, also for an older review.json.
  const still = lastTime(prev, now, [themes[2]!])!;
  assert.equal(planDeck({ ...sample(), lastTime: still }).some((p) => p.kind === 'lastTime'), false);
  assert.doesNotMatch(renderDeck({ ...sample(), lastTime: still }), /data-ref="lastTime"/);
  assert.doesNotMatch(renderMarkdown({ ...sample(), lastTime: still }), /Last sprint/);
});

test('a theme with a clip plays it muted in a loop, its picture as the poster; anything but a video is refused', () => {
  const r = sample();
  r.themes[0]!.screen = { name: 'Planner', device: 'desktop', image: r.screens[1]!.after, video: 'data:video/mp4;base64,AAAA' };
  const html = renderDeck(r);
  assert.match(html, /<video src="data:video\/mp4;base64,AAAA" poster="data:image\/png;base64,[^"]+" muted loop playsinline/);
  assert.throws(() => validReview({ ...r, themes: [{ ...r.themes[0], screen: { ...r.themes[0]!.screen, video: 'javascript:alert(1)' } }] }), /video/);
  assert.throws(() => normalize({ screenshots: { source: 'folder', before: 'a', after: 'b', videos: { planner: 'clip.gif' } } }, '/tmp'), /mp4 or .webm/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unmeasuredResult, withoutUnmeasured } from '../../src/ai/results.ts';
import type { WrittenReview } from '../../src/types.ts';

test('a business result with a size is an unmeasured claim; naming the metric is not', () => {
  for (const claim of ['This sprint cut churn by half.', 'Revenue grew 20% after the new checkout', 'Conversion doubled', 'twice as many sign-ups', 'Support tickets dropped 3x']) assert.ok(unmeasuredResult(claim), claim);
  for (const fine of ['Managers see churn per month', 'Reduced the orders that fail at checkout', 'Search is 2 seconds faster in the test', 'Sales can export a list of leads', 'Revenue reports load faster']) assert.ok(!unmeasuredResult(fine), fine);
});

test('a number that is part of the feature is not a result; a metric that moves by a size is', () => {
  for (const claim of ['Churn dropped 12%', 'Revenue grew by a third', 'Support tickets halved', 'Cut costs by 20%', 'Conversion up 5%', 'This sprint doubled sign-ups']) assert.ok(unmeasuredResult(claim), claim);
  for (const fine of ['Orders now show the 21% VAT on each line', 'The orders list loads twice as fast', 'Bookings can now be made up to 3 times per day', 'Sales reps see a 10% discount field on quotes']) assert.ok(!unmeasuredResult(fine), fine);
});

test('such a claim is taken off every place it can go on a slide, and logged', () => {
  const w: WrittenReview = {
    headline: 'This sprint cut churn by half',
    summaryNotes: 'A calm sprint. Sales can say churn halved. Thanks to the team.',
    themes: [
      { title: 'Forwarding', icon: 'other', screen: null, device: 'desktop', value: null, effect: 'Attachments stay when forwarding', points: ['Forwarded mails keep their files', 'Retention is up 30%'], notes: 'Show a forward. This doubled conversion for trials.' },
      { title: 'Revenue up 50%', icon: 'other', screen: null, device: 'desktop', value: null, effect: null, points: ['Something'], notes: null },
    ],
    underTheHood: [{ text: 'Upgraded the mail library', kind: 'maintenance' }],
    alsoShipped: ['Signatures show on forwarded mails', 'Sign-ups doubled after the new form'],
    questions: ['Did churn drop by half for you?', 'What do you forward most?'],
    screenCaptions: {},
    roadmap: [],
    answered: [],
    forAudience: [{ group: 'sales', lines: ['Sales can tell trials that forwarding keeps files', 'Sales closes twice as many deals with it'] }],
    checks: [],
  };
  const out = withoutUnmeasured(w);
  assert.equal(out.headline, null);
  assert.equal(out.summaryNotes, 'A calm sprint. Thanks to the team.');
  assert.deepEqual(out.themes.map((t) => t.title), ['Forwarding'], 'a title that is a claim takes its theme off');
  assert.deepEqual(out.themes[0]!.points, ['Forwarded mails keep their files']);
  assert.equal(out.themes[0]!.notes, 'Show a forward.');
  assert.deepEqual(out.questions, ['What do you forward most?']);
  assert.deepEqual(out.alsoShipped, ['Signatures show on forwarded mails'], 'also shipped is on a slide too');
  assert.deepEqual(out.forAudience, [{ group: 'sales', lines: ['Sales can tell trials that forwarding keeps files'] }], 'the lines for the audience too');
  assert.equal(out.checks.length, 8, "headline, a summary sentence, a point, a notes sentence, a title, a line of also shipped, a question, a line for the audience");
  assert.ok(out.checks.every((c) => c.kind === 'dropped' && /nothing in the sprint measures/.test(c.reason)));
});

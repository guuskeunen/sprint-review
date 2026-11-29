import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize } from '../../src/config.ts';
import { renderDeck } from '../../src/deck/render.ts';
import { renderMarkdown } from '../../src/deck/markdown.ts';
import { renderPptx } from '../../src/deck/pptx.ts';
import { planDeck } from '../../src/deck/plan.ts';
import { readZip } from '../../src/brand/zip.ts';
import { validReview } from '../../src/review/review.ts';
import type { Review } from '../../src/types.ts';
import { sample } from '../helpers.ts';

/** The sample review with lines for three groups of the audience. */
function withGroups(): Review {
  return {
    ...sample(),
    forAudience: [
      { group: 'marketing', lines: ['Service reminders can start from each bike card'] },
      { group: 'sales', lines: ['The front desk sees which bikes a customer owns', 'Online orders and repairs show together'] },
      { group: 'hr', lines: ['Nothing to type in from paper tickets'] },
    ],
  };
}

test('what changes for you: one slide after before and after, before the rest that shipped, a column per group', () => {
  const kinds = planDeck(withGroups()).map((s) => s.kind);
  assert.ok(kinds.lastIndexOf('screen') < kinds.indexOf('audience') && kinds.indexOf('audience') < kinds.indexOf('hood'));
  assert.ok(!planDeck(sample()).some((s) => s.kind === 'audience'), 'a review without it has no such slide');
  const off = normalize({ deck: { sections: { audience: false } } }, '/tmp').deck;
  assert.ok(!planDeck(withGroups(), off).some((s) => s.kind === 'audience'), 'deck.sections.audience: false leaves it out');
  const html = renderDeck(withGroups(), {});
  assert.match(html, /data-ref="audience"[\s\S]*What changes for you[\s\S]*<h3>Marketing<\/h3>[\s\S]*<h3>Sales<\/h3>[\s\S]*<h3>HR<\/h3>/);
  assert.match(renderDeck(withGroups(), {}).replace(/\s+/g, ' '), /<li>Online orders and repairs show together<\/li>/);
  assert.match(renderDeck({ ...withGroups(), language: 'Dutch' }, {}), /Wat er voor jou verandert/);
});

test('the lines for the audience are in the Markdown and the PowerPoint too', async () => {
  const md = renderMarkdown(withGroups());
  assert.match(md, /## What changes for you\n\n\*\*Marketing\*\*\n\n- Service reminders can start from each bike card/);
  const entries = readZip(await renderPptx(withGroups()));
  const slides = [...entries.keys()].filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k));
  assert.equal(slides.length, planDeck(withGroups()).length);
  const all = slides.map((k) => entries.get(k)!().toString('utf8')).join('');
  assert.ok(all.includes('The front desk sees which bikes a customer owns'));
});

test('a stored review without lines for the audience still opens; a broken list is refused, empty lines go', () => {
  const old = sample() as unknown as Record<string, unknown>;
  delete old.forAudience;
  assert.equal(validReview(old).forAudience, undefined);
  assert.throws(() => validReview({ ...sample(), forAudience: [{ group: 'sales', lines: 'x' }] }), /forAudience/);
  const kept = validReview({ ...sample(), forAudience: [{ group: 'sales', lines: ['A line', ' '] }, { group: 'support', lines: [''] }] });
  assert.deepEqual(kept.forAudience, [{ group: 'sales', lines: ['A line'] }]);
});

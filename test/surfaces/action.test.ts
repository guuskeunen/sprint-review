import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

interface Step { id?: string; name: string; run?: string }
const action = parse(readFileSync(new URL('../../action.yml', import.meta.url), 'utf8')) as { runs: { steps: Step[] } };
const step = (name: string): Step => action.runs.steps.find((s) => s.name === name)!;

/** The node script the run step hands the CLI's JSON to, to fill GITHUB_OUTPUT. */
function outputsFor(result: Record<string, unknown>): string {
  const script = /node -e '([\s\S]*?)' "\$result"/.exec(step('Generate the sprint review').run!)![1]!;
  const out = join(mkdtempSync(join(tmpdir(), 'sr-action-')), 'output');
  writeFileSync(out, '');
  execFileSync('node', ['-e', script, JSON.stringify(result)], { env: { ...process.env, GITHUB_OUTPUT: out } });
  return readFileSync(out, 'utf8');
}

test('the checks output is the path of checks.md, also from a CLI that gives the number of checks there', () => {
  const dir = '/work/sprint-reviews/2026-12-07';
  const deck = `${dir}/deck.html`;
  assert.match(outputsFor({ deck, dir, checks: 31 }), new RegExp(`^checks=${dir}/checks.md$`, 'm'));
  assert.match(outputsFor({ deck, dir, checks: `${dir}/checks.md`, checkCount: 31 }), new RegExp(`^checks=${dir}/checks.md$`, 'm'));
});

test('the job summary step writes what is there and does not fail the job over a missing file', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'sr-summary-'));
  const summary = join(tmp, 'summary.md');
  const checks = join(tmp, 'checks.md');
  writeFileSync(checks, '- dropped: a claim\n');
  const run = (env: Record<string, string>) => execFileSync('bash', ['-e', '-c', step('Write the job summary').run!], { env: { ...process.env, GITHUB_STEP_SUMMARY: summary, ...env } });

  run({ SR_MD: join(tmp, 'review.md'), SR_CHECKS: checks });
  assert.match(readFileSync(summary, 'utf8'), /## Checks[\s\S]*a claim/);
  assert.doesNotThrow(() => run({ SR_MD: '', SR_CHECKS: '31' }));
});

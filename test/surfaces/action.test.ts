import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

interface Step { id?: string; name: string; run?: string; env?: Record<string, string> }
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

/**
 * Runs the generate step as GitHub would: the step's env (with the inputs filled in) over the job's env,
 * and a fake npx that prints the keys the CLI would see.
 */
function keysSeen(inputs: Record<string, string>, jobEnv: Record<string, string>): Record<string, string | null> {
  const s = step('Generate the sprint review');
  const bin = mkdtempSync(join(tmpdir(), 'sr-npx-'));
  writeFileSync(join(bin, 'npx'), `#!/usr/bin/env node
const e = process.env;
console.log(JSON.stringify({ deck: '/x/deck.html', dir: '/x', seen: { anthropic: e.ANTHROPIC_API_KEY ?? null, openai: e.OPENAI_API_KEY ?? null, github: e.GITHUB_TOKEN || e.GH_TOKEN || null } }));
`);
  chmodSync(join(bin, 'npx'), 0o755);
  const stepEnv = Object.fromEntries(Object.entries(s.env ?? {}).map(([k, v]) => [k, v.replace(/\$\{\{\s*inputs\.([\w-]+)\s*\}\}/g, (_, name: string) => inputs[name] ?? '').replace(/\$\{\{\s*github\.token\s*\}\}/g, 'ghs_default')]));
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/API_KEY|TOKEN/.test(k))) as Record<string, string>;
  const out = join(bin, 'output');
  writeFileSync(out, '');
  const stdout = execFileSync('bash', ['-e', '-c', s.run!], { env: { ...base, ...jobEnv, ...stepEnv, PATH: `${bin}:${process.env.PATH}`, GITHUB_OUTPUT: out } }).toString();
  return JSON.parse(stdout.split('\n')[0]!).seen;
}

test('a key set in the workflow env is kept when the input is left empty; the input wins when both are set', () => {
  const inputs = { version: '0', 'github-token': 'ghs_default' };
  assert.deepEqual(keysSeen(inputs, { ANTHROPIC_API_KEY: 'sk-ant-env', OPENAI_API_KEY: 'sk-oai-env' }), { anthropic: 'sk-ant-env', openai: 'sk-oai-env', github: 'ghs_default' });
  assert.deepEqual(keysSeen({ ...inputs, 'anthropic-api-key': 'sk-ant-input' }, { ANTHROPIC_API_KEY: 'sk-ant-env' }), { anthropic: 'sk-ant-input', openai: null, github: 'ghs_default' });
  assert.equal(keysSeen({ ...inputs, 'github-token': '' }, { GH_TOKEN: 'ghp_env' }).github, null, 'github-token: empty string turns the token off, GH_TOKEN too');
});

test('a token set in the workflow env wins over the default github-token, but not over one given as the input', () => {
  const inputs = { version: '0', 'github-token': 'ghs_default' };
  assert.equal(keysSeen(inputs, {}).github, 'ghs_default');
  assert.equal(keysSeen(inputs, { GH_TOKEN: 'ghp_env' }).github, 'ghp_env');
  assert.equal(keysSeen(inputs, { GITHUB_TOKEN: 'ghp_env' }).github, 'ghp_env');
  assert.equal(keysSeen({ ...inputs, 'github-token': 'ghp_input' }, { GH_TOKEN: 'ghp_env' }).github, 'ghp_input');
});

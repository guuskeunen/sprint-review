import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { demoRepo } from './helpers.ts';

test('an unknown option is a short message with a pointer to --help, not a stack trace', () => {
  const cli = new URL('../src/cli.ts', import.meta.url).pathname;
  let out = '';
  try {
    execFileSync('node', [cli, '--sinse', '2026-06-01'], { stdio: 'pipe' });
  } catch (e) {
    out = String((e as { stderr: Buffer }).stderr);
  }
  assert.match(out, /Unknown option '--sinse'/);
  assert.match(out, /sprint-review --help/);
  assert.doesNotMatch(out, /\n\s+at /);
});

test('a dry run reads the pull requests too, and says when it skips them', () => {
  const cli = new URL('../src/cli.ts', import.meta.url).pathname;
  const dir = demoRepo();
  execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', 'https://github.com/acme/spoke.git']);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['GITHUB_TOKEN', 'GH_TOKEN', 'GITHUB_REPOSITORY'].includes(k)));
  const out = execFileSync('node', [cli, 'generate', '--dry-run', '--since', '2026-11-03', '--until', '2026-11-16'], { cwd: dir, env, stdio: 'pipe' }).toString();
  assert.match(out, /Pull requests skipped: no GITHUB_TOKEN or GH_TOKEN/);
});

test('--require-screenshots without screenshots in the config is an error, before anything is read or paid for', () => {
  const dir = demoRepo();
  const cli = new URL('../src/cli.ts', import.meta.url).pathname;
  let failed: { status?: number; stderr?: Buffer } = {};
  try {
    execFileSync('node', [cli, 'generate', '--require-screenshots', '--no-edit'], { cwd: dir, stdio: 'pipe', env: { ...process.env, ANTHROPIC_API_KEY: '' } });
  } catch (e) {
    failed = e as typeof failed;
  }
  assert.equal(failed.status, 1);
  assert.match(String(failed.stderr), /--require-screenshots needs screenshots in the config/);
});


import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findConfigFile, loadConfig, normalize } from '../src/config.ts';

test('the config is found from a subfolder up to the repository root, and never above it', () => {
  const outside = mkdtempSync(join(tmpdir(), 'sprint-review-find-'));
  writeFileSync(join(outside, 'sprint-review.config.yml'), 'product:\n  name: Not this one\n');
  const repo = join(outside, 'repo');
  mkdirSync(join(repo, '.git'), { recursive: true });
  mkdirSync(join(repo, 'apps', 'web'), { recursive: true });
  assert.equal(findConfigFile(join(repo, 'apps', 'web')), null, 'a config above the repository is not this project');
  writeFileSync(join(repo, 'sprint-review.config.yml'), 'product:\n  name: Spoke\n');
  assert.equal(findConfigFile(join(repo, 'apps', 'web')), join(repo, 'sprint-review.config.yml'));
  const config = loadConfig(null, join(repo, 'apps', 'web'));
  assert.equal(config.product.name, 'Spoke');
  assert.equal(config.root, repo);
});

test('the changelog is looked for by its usual names, one file can be set, false turns it off; GitHub releases follow a token', () => {
  const c = normalize({}, '/tmp');
  assert.deepEqual(c.changelog, ['CHANGELOG.md', 'CHANGES.md', 'HISTORY.md']);
  assert.deepEqual(c.github, { pullRequests: 'auto', releases: 'auto', repo: null });
  assert.deepEqual(normalize({ changelog: 'docs/RELEASES.md' }, '/tmp').changelog, ['docs/RELEASES.md']);
  assert.equal(normalize({ changelog: false }, '/tmp').changelog, null);
  assert.equal(normalize({ github: { releases: false } }, '/tmp').github.releases, 'off');
  assert.equal(normalize({ github: { releases: true, pullRequests: false } }, '/tmp').github.releases, 'on');
  assert.throws(() => normalize({ github: { releases: 'sometimes' } }, '/tmp'), /github\.releases must be auto, true or false/);
  assert.throws(() => normalize({ changelog: 5 }, '/tmp'), /changelog/);
});

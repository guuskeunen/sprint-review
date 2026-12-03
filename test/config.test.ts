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

test('repo is a folder or a GitHub URL; repos lists several, each falling back to the top-level settings', async () => {
  const { normalize, ConfigError } = await import('../src/config.ts');
  const root = mkdtempSync(join(tmpdir(), 'sprint-review-repos-'));
  assert.equal(normalize({}, root).repo, root);
  assert.deepEqual(normalize({}, root).repos, []);
  assert.equal(normalize({ repo: '../web' }, join(root, 'docs')).repo, join(root, 'web'));
  assert.equal(normalize({ repo: 'github.com/acme/spoke' }, root).repo, 'https://github.com/acme/spoke');
  assert.equal(normalize({ repo: 'https://github.com/acme/spoke.git' }, root).repo, 'https://github.com/acme/spoke');
  assert.throws(() => normalize({ repo: 'https://gitlab.com/acme/spoke' }, root), /repo must be a folder or a GitHub URL.*clone the repository/);

  const c = normalize({ productPaths: ['src/'], ignore: ['^wip'], onlyPaths: ['n8n/'], repos: [{ repo: '../backend', name: 'Backend', productPaths: ['api/'], onlyPaths: [] }, { repo: 'https://github.com/acme/web' }, '../mobile'] }, join(root, 'app'));
  assert.deepEqual(c.repos, [
    { repo: join(root, 'backend'), name: 'Backend', productPaths: ['api/'], ignore: ['^wip'], onlyPaths: [] },
    { repo: 'https://github.com/acme/web', name: 'web', productPaths: ['src/'], ignore: ['^wip'], onlyPaths: ['n8n/'] },
    { repo: join(root, 'mobile'), name: 'mobile', productPaths: ['src/'], ignore: ['^wip'], onlyPaths: ['n8n/'] },
  ]);
  assert.equal(c.repo, join(root, 'backend'), 'repo is the first of them');
  assert.throws(() => normalize({ repo: '.', repos: ['../a'] }, root), (e: Error) => e instanceof ConfigError && /repo or repos, not both/.test(e.message));
  assert.throws(() => normalize({ repos: [] }, root), /repos must be a list/);
  assert.throws(() => normalize({ repos: [{ name: 'x' }] }, root), /repos\[0\]\.repo is required/);
  assert.throws(() => normalize({ repos: ['../a/web', 'github.com/acme/web'] }, root), /Two repos are called "web"/);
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

test('onlyPaths and n8n.workflows are empty unless set', async () => {
  const { normalize } = await import('../src/config.ts');
  const root = mkdtempSync(join(tmpdir(), 'sprint-review-n8n-config-'));
  assert.deepEqual([normalize({}, root).onlyPaths, normalize({}, root).n8n], [[], { workflows: [] }]);
  const c = normalize({ onlyPaths: ['workflows/'], n8n: { workflows: ['workflows/'] } }, root);
  assert.deepEqual([c.onlyPaths, c.n8n.workflows], [['workflows/'], ['workflows/']]);
  assert.throws(() => normalize({ n8n: ['workflows/'] }, root), /n8n/);
});

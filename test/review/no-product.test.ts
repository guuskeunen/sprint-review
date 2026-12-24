import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalize } from '../../src/config.ts';
import { generate } from '../../src/review/generate.ts';
import { doctorChecks } from '../../src/surfaces/doctor.ts';
import { pathsTouched } from '../../src/git/history.ts';
import { localDay } from '../../src/git/history.ts';
import { demoRepo, FakeModel } from '../helpers.ts';

/**
 * A range whose commits touch no productPaths (a patch release of CI, docs or tests, or a
 * productPaths that misses a folder) makes a short deck instead of failing the run, without a
 * model call, and checks.md says which folders the commits did touch.
 */

const all = { kind: 'dates' as const, from: '2026-01-01', until: '2099-01-01' };

test('no product commits: a short deck without a model call, and checks.md names the folders touched', async () => {
  const dir = demoRepo();
  const config = normalize({ product: { name: 'Spoke' }, productPaths: ['app/', 'prompts/'], github: { pullRequests: false } }, dir);
  const model = new FakeModel();
  const result = await generate(config, { model, range: all });
  assert.equal(model.requests.length, 0, 'nothing to write, so nothing to pay for');
  assert.equal(result.review.themes.length, 0);
  assert.equal(result.review.headline, 'No product changes');
  assert.ok(result.review.underTheHood.length > 0, 'the commits are listed under the hood');
  assert.ok(result.review.underTheHood.every((x) => !/^\w+(\([^)]*\))?!?:/.test(x.text)), 'without the feat: and chore(x): prefixes');
  assert.equal(result.cost.usd, 0);
  const check = result.review.checks.find((c) => c.text === 'No product changes');
  assert.equal(check?.kind, 'warning');
  assert.match(check!.reason, /productPaths: app\/, prompts\//);
  assert.match(check!.reason, /src\//, 'names the folders the commits touched');
  assert.match(result.html, /No product changes/);
  assert.match(result.markdown, /No product changes/);
});

test('the folders touched, by count: two levels deep, files at the top by name', () => {
  const commits = [
    { files: ['web/src/app/page.tsx', 'web/src/lib/x.ts', '.github/workflows/ci.yml'] },
    { files: ['web/src/app/other.tsx', 'README.md'] },
  ];
  assert.deepEqual(pathsTouched(commits), ['web/src/ (3)', '.github/workflows/ (1)', 'README.md (1)']);
  assert.deepEqual(pathsTouched(commits, ['web/src/']), ['.github/workflows/ (1)', 'README.md (1)'], 'leaves out what is product already');
});

test('doctor warns when few of the sprint\'s commits touch productPaths, and names where they went', async () => {
  const dir = demoRepo();
  const day = `${localDay()}T10:00:00`;
  for (let i = 0; i < 6; i++) {
    mkdirSync(join(dir, 'web', 'src'), { recursive: true });
    writeFileSync(join(dir, 'web', 'src', `f${i}.ts`), `${i}\n`);
    execFileSync('git', ['-C', dir, '-c', 'user.name=D', '-c', 'user.email=d@example.test', 'add', '-A']);
    execFileSync('git', ['-C', dir, '-c', 'user.name=D', '-c', 'user.email=d@example.test', 'commit', '-q', '-m', `feat: change ${i}`], { env: { ...process.env, GIT_AUTHOR_DATE: day, GIT_COMMITTER_DATE: day } });
  }
  const line = (await doctorChecks(normalize({ productPaths: ['app/'] }, dir), dir, {})).find((l) => /productPaths/.test(l.text));
  assert.ok(line, 'a line about productPaths');
  assert.equal(line.warning, true);
  assert.match(line.text, /0 of the 6 commits/);
  assert.match(line.fix ?? '', /web\/src\//);
  const fine = (await doctorChecks(normalize({ productPaths: ['web/'] }, dir), dir, {})).find((l) => /productPaths/.test(l.text));
  assert.equal(fine, undefined, 'quiet when the commits touch the product');
});

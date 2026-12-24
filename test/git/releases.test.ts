import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { History } from '../../src/git/history.ts';
import { betweenRefs, changelogReleases, findChangelog, inRange, merged, notesText, parseChangelog, parseNotes, releasedVersions, CHANGELOG_FILES, NOTES_CHARS } from '../../src/git/releases.ts';
import { demoRepo } from '../helpers.ts';

const RELEASE_PLEASE = `# Changelog

All notable changes are listed here.

## [0.6.0](https://github.com/acme/spoke/compare/v0.5.0...v0.6.0) (2026-11-20)


### ⚠ BREAKING CHANGES

* **api:** the bikes endpoint needs a branch ([abc1234](https://github.com/acme/spoke/commit/abc1234def))

### Features

* **customers:** one page per customer with every purchase and repair ([1234567](https://github.com/acme/spoke/commit/1234567abc)), closes [#12](https://github.com/acme/spoke/issues/12)
* tickets are read from a photo (#42)

### Bug Fixes

* merged customers no longer show up as duplicates ([89abcde](https://github.com/acme/spoke/commit/89abcde))

### [0.5.1](https://github.com/acme/spoke/compare/v0.5.0...v0.5.1) (2026-11-10)

### Bug Fixes

* the planner loads again

## [0.5.0](https://github.com/acme/spoke/compare/v0.4.0...v0.5.0) (2026-10-30)

### Features

* online booking
`;

const KEEP_A_CHANGELOG = `# Changelog

## [Unreleased]

### Added
- Something not released yet

## [1.2.0] - 2026-11-18
### Added
- Text message when the bike is ready,
  with the shop's own name.
### Fixed
- The overview loads again

## 1.1.0 - 2026-11-04
### Changed
- Faster planner

## v1.0.0 (2026-10-01)
- First version

[Unreleased]: https://github.com/acme/spoke/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/acme/spoke/compare/v1.1.0...v1.2.0
`;

test('a release-please changelog gives each version with its date and sections, without links and commit references', () => {
  const releases = parseChangelog(RELEASE_PLEASE);
  assert.deepEqual(releases.map((r) => [r.version, r.date]), [['0.6.0', '2026-11-20'], ['0.5.1', '2026-11-10'], ['0.5.0', '2026-10-30']]);
  assert.deepEqual(releases[0]!.sections, [
    { title: '⚠ BREAKING CHANGES', entries: ['api: the bikes endpoint needs a branch'] },
    { title: 'Features', entries: ['customers: one page per customer with every purchase and repair', 'tickets are read from a photo'] },
    { title: 'Bug Fixes', entries: ['merged customers no longer show up as duplicates'] },
  ]);
  assert.deepEqual(releases[1]!.sections, [{ title: 'Bug Fixes', entries: ['the planner loads again'] }], 'an old-style ### patch heading is a version, not a section');
});

test('a Keep a Changelog file: Unreleased is no release, plain and v headings count, link definitions and line breaks are handled', () => {
  const releases = parseChangelog(KEEP_A_CHANGELOG);
  assert.deepEqual(releases.map((r) => [r.version, r.date]), [['1.2.0', '2026-11-18'], ['1.1.0', '2026-11-04'], ['1.0.0', '2026-10-01']]);
  assert.deepEqual(releases[0]!.sections, [
    { title: 'Added', entries: ["Text message when the bike is ready, with the shop's own name."] },
    { title: 'Fixed', entries: ['The overview loads again'] },
  ]);
  assert.deepEqual(releases[2]!.sections, [{ title: '', entries: ['First version'] }], 'entries without a section heading');
  assert.ok(!JSON.stringify(releases).includes('not released yet'));
  assert.ok(!JSON.stringify(releases).includes('compare'));
});

test('only the versions dated inside the range count, both days included', () => {
  const releases = parseChangelog(RELEASE_PLEASE);
  assert.deepEqual(inRange(releases, '2026-11-10', '2026-11-20').map((r) => r.version), ['0.6.0', '0.5.1']);
  assert.deepEqual(inRange(releases, '2026-11-11', '2026-11-19'), []);
  assert.deepEqual(releasedVersions(inRange(releases, '2026-10-01', '2026-11-30')), ['0.5.0', '0.5.1', '0.6.0'], 'oldest first');
});

test('entries, entries per release and all notes together are clipped', () => {
  const [one] = parseNotes(`### Features\n* ${'long '.repeat(100)}\n${Array.from({ length: 40 }, (_, i) => `* entry ${i}`).join('\n')}`);
  assert.ok(one!.entries[0]!.length <= 241 && one!.entries[0]!.endsWith('…'));
  assert.equal(one!.entries.length, 25);
  const many = Array.from({ length: 40 }, (_, i) => ({ version: `1.${i}.0`, date: '2026-11-10', sections: [{ title: 'Features', entries: ['x'.repeat(200)] }] }));
  const text = notesText(many);
  assert.ok(text.length <= NOTES_CHARS);
  assert.match(text, /^1\.0\.0 \(2026-11-10\)\nFeatures:\n- x+/);
  assert.ok(!text.includes('1.39.0'), 'whole versions are left out, not cut in half');
});

test('GitHub releases only add versions the changelog does not have', () => {
  const own = [{ version: '0.6.0', date: '2026-11-20', sections: [] }];
  const github = [{ version: '0.6.0', date: '2026-11-20', sections: [{ title: '', entries: ['dup'] }] }, { version: '0.5.1', date: '2026-11-12', sections: [] }];
  assert.deepEqual(merged(own, github).map((r) => [r.version, r.sections.length]), [['0.6.0', 0], ['0.5.1', 0]]);
});

test('the changelog is read at the end of the range, from the first known file that exists there', async () => {
  const dir = demoRepo();
  const history = new History(dir);
  const before = history.git(['rev-parse', 'HEAD']).trim();
  writeFileSync(join(dir, 'CHANGES.md'), KEEP_A_CHANGELOG);
  execFileSync('git', ['-C', dir, 'add', '-A']);
  execFileSync('git', ['-C', dir, '-c', 'user.name=Demo', '-c', 'user.email=demo@example.test', 'commit', '-q', '-m', 'chore: release 1.2.0']);
  const after = history.git(['rev-parse', 'HEAD']).trim();
  assert.equal(await findChangelog(history, after, CHANGELOG_FILES), 'CHANGES.md');
  assert.equal((await changelogReleases(history, after, CHANGELOG_FILES)).length, 3);
  assert.deepEqual(await changelogReleases(history, before, CHANGELOG_FILES), [], 'not there yet at the earlier commit');
  assert.deepEqual(await changelogReleases(history, after, null), [], 'changelog: false');
  assert.deepEqual(await changelogReleases(history, after, ['CHANGELOG.md']), [], 'only the configured file');
});

test('a range of tags keeps the releases after --from up to --to, whatever the tag prefix', () => {
  const r = (version: string) => ({ version, date: '2026-12-22', sections: [] });
  const all = [r('2.1.1'), r('2.1.0'), r('2.0.1'), r('2.0.0'), r('2.1.0-rc.1'), r('nightly')];
  assert.deepEqual(betweenRefs(all, 'v2.0.0', 'v2.1.0').map((x) => x.version), ['2.1.0', '2.0.1', '2.1.0-rc.1', 'nightly'], 'not 2.0.0 (the boundary) nor 2.1.1 (after --to); a name without a version stays');
  assert.deepEqual(betweenRefs(all, 'sprint-review-v2.0.1', 'HEAD').map((x) => x.version), ['2.1.1', '2.1.0', '2.1.0-rc.1', 'nightly'], 'a branch as --to sets no upper bound');
  assert.deepEqual(betweenRefs([r('v2.0.0'), r('v2.0.1')], '2.0.0', 'main').map((x) => x.version), ['v2.0.1']);
  assert.deepEqual(betweenRefs(all, 'abc1234', 'HEAD'), all, 'a commit as --from: nothing to compare');
});

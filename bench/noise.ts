/**
 * The noise of a big sprint, for a case with `noise` set: dependency bumps, merge commits,
 * reverts, typo fixes, CI tweaks, WIP commits, refactors, tests and formatting, spread over the
 * working days of the case's range and mixed in with the case's own commits. Seeded, so every run
 * builds the same repository: the same messages, files, dates and so the same hashes.
 */
import type { BenchCase, CaseCommit } from './bench.ts';

/** A small seeded random generator (mulberry32): the same seed gives the same sprint. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PACKAGES = ['react', 'react-dom', 'vite', 'vitest', 'typescript', 'eslint', 'prettier', 'zod', 'date-fns', '@tanstack/react-query', 'axios', 'pg', 'stripe', 'sharp', 'playwright', '@types/node', 'tailwindcss', 'postcss', 'i18next', 'pino'];
const DOCS = ['README.md', 'docs/setup.md', 'docs/deploy.md', 'docs/architecture.md', 'CONTRIBUTING.md'];
const CI = ['run e2e tests in parallel', 'cache npm between jobs', 'retry flaky e2e job once', 'pin ubuntu runner', 'upload coverage report', 'split lint and test jobs', 'skip deploy on draft PRs', 'bump actions/checkout to v5', 'raise e2e timeout', 'run migrations check on PRs'];
const REFACTORS = ['extract availability service', 'rename BookingDTO to BookingRecord', 'move date helpers to lib', 'split the settings page component', 'replace moment with date-fns', 'use one fetch wrapper', 'remove unused props', 'simplify the auth guard', 'share the table component', 'type the API responses'];
const TESTS = ['cover daylight saving edge case', 'add fixtures for large groups', 'stabilize flaky snapshot', 'cover empty states', 'test time zone handling', 'add contract tests for the API'];
const CHORES = ['update .gitignore', 'tidy package scripts', 'update codeowners', 'add editorconfig', 'remove old feature flag', 'clean up console logs'];
const WIP = ['WIP', 'wip', 'wip: floor plan', 'WIP do not review', 'wip styles'];
const TYPOS = ['fix typo in settings label', 'fix typo in confirmation email subject', 'fix typo in error message'];

/** Weighted kinds of noise: a dependency bump or a merge is far more common than a revert. */
const KINDS: [kind: string, weight: number][] = [
  ['deps', 26],
  ['merge', 16],
  ['ci', 10],
  ['refactor', 10],
  ['test', 8],
  ['typo', 7],
  ['docs', 5],
  ['wip', 5],
  ['style', 4],
  ['chore', 5],
  ['revert', 4],
];

/**
 * The case's commits with `noise.count` noise commits mixed in, oldest first. Noise lands on the
 * working days of the range; the case's own commits keep their dates and their order.
 */
export function withNoise(c: BenchCase): CaseCommit[] {
  if (!c.noise) return c.commits;
  const rand = random(c.noise.seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
  const areas = c.noise.areas ?? ['app'];
  const days = workingDays(c.range.from, c.range.until);
  const total = KINDS.reduce((n, [, w]) => n + w, 0);
  const kind = () => {
    let r = rand() * total;
    for (const [k, w] of KINDS) if ((r -= w) < 0) return k;
    return KINDS[0]![0];
  };
  const org = String(c.config.organization ?? 'team').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const noise: { commit: CaseCommit; key: number }[] = [];
  for (let i = 0; i < c.noise.count; i++) {
    const date = pick(days);
    const area = pick(areas);
    const n = String(i);
    const k = kind();
    let commit: CaseCommit;
    if (k === 'deps') {
      const pkg = pick(PACKAGES);
      const major = 1 + Math.floor(rand() * 9);
      const minor = Math.floor(rand() * 20);
      const patch = Math.floor(rand() * 10);
      commit = {
        date,
        message: `build(deps${rand() < 0.4 ? '-dev' : ''}): bump ${pkg} from ${major}.${minor}.${patch} to ${major}.${minor}.${patch + 1}\n\nBumps ${pkg} from ${major}.${minor}.${patch} to ${major}.${minor}.${patch + 1}.\n\nSigned-off-by: dependabot[bot] <support@github.com>`,
        files: { 'package.json': n, 'package-lock.json': n },
      };
    } else if (k === 'merge') {
      commit = { date, message: rand() < 0.7 ? `Merge pull request #{pr} from ${org}/${area}-${n}` : `Merge branch 'main' into ${area}-${n}`, files: {}, merge: true };
    } else if (k === 'ci') {
      commit = { date, message: `ci: ${pick(CI)}`, files: { '.github/workflows/ci.yml': n } };
    } else if (k === 'refactor') {
      commit = { date, message: `refactor(${area}): ${pick(REFACTORS)}`, files: { [`src/${area}/index.ts`]: n, [`src/${area}/service.ts`]: n } };
    } else if (k === 'test') {
      commit = { date, message: `test(${area}): ${pick(TESTS)}`, files: { [`tests/${area}.test.ts`]: n } };
    } else if (k === 'typo') {
      // A typo fix in the product code: it touches productPaths, and it is still nothing to present.
      commit = { date, message: pick(TYPOS), files: { [`src/${area}/labels.ts`]: n } };
    } else if (k === 'docs') {
      commit = { date, message: `docs: fix typo in ${pick(DOCS)}`, files: { [pick(DOCS)]: n } };
    } else if (k === 'wip') {
      commit = { date, message: pick(WIP), files: { [`src/${area}/draft.ts`]: n } };
    } else if (k === 'style') {
      commit = { date, message: 'style: format with prettier', files: { [`src/${area}/index.ts`]: n, [`src/${pick(areas)}/index.ts`]: n } };
    } else if (k === 'chore') {
      commit = { date, message: `chore: ${pick(CHORES)}`, files: { '.gitignore': n } };
    } else {
      const reverted = pick(CI);
      commit = { date, message: `Revert "ci: ${reverted}"\n\nThis reverts the change "${reverted}": the pipeline got slower.`, files: { '.github/workflows/ci.yml': n } };
    }
    noise.push({ commit, key: rand() });
  }
  // The case's own commits keep their order within a day; noise falls before, between and after them.
  const own = c.commits.map((commit, i) => ({ commit, key: (i + 1) / (c.commits.length + 1) }));
  const sorted = [...own, ...noise].sort((a, b) => a.commit.date.localeCompare(b.commit.date) || a.key - b.key).map((x) => x.commit);
  // Pull requests are numbered in the order they were merged.
  let pr = 300;
  return sorted.map((x) => (x.merge && x.message.includes('#{pr}') ? { ...x, message: x.message.replace('#{pr}', `#${pr++}`) } : x));
}

/** The days from `from` to `until` without Saturdays and Sundays. */
function workingDays(from: string, until: string): string[] {
  const out: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${until}T00:00:00Z`); d = new Date(d.getTime() + 86_400_000)) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

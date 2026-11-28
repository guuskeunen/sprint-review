import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import type { Config } from '../config.ts';
import type { ChangedScreen, Commit, Milestone, Review, ReviewScreen, ReviewTheme, UsageMetric, WrittenTheme } from '../types.ts';
import { History, type Range } from '../git/history.ts';
import { rangeDays, screens as openScreens, type Screens } from '../screens/screenshots.ts';
import { capture } from '../screens/capture.ts';
import { write } from '../ai/writer.ts';
import { Breaker, checkPicks, describeChanges, describePictures, type Looking, type Picture } from '../ai/pictures.ts';
import { closeUp } from '../screens/close-ups.ts';
import { NO_MEMORY, pictureMemory } from '../ai/picture-memory.ts';
import { githubRepo, githubToken, wantsGithub, withPullRequests } from '../git/github.ts';
import { withIssues } from '../issues/issues.ts';
import type { ModelClient, Usage } from '../ai/model.ts';
import { githubReleases } from '../git/github.ts';
import { changelogReleases, inRange, merged, notesText, releasedVersions, type Release } from '../git/releases.ts';
import { fill, labelsFor, longDate, shortDate } from '../deck/i18n.ts';
import { renderDeck } from '../deck/render.ts';
import { validReview } from './review.ts';
import { renderMarkdown } from '../deck/markdown.ts';
import { brandFromPptx, type Brand } from '../brand/brand.ts';
import { isWebsite, withWebsiteBrand } from '../brand/website.ts';
import { costOf, metered, totalUsage, type Cost } from '../ai/costs.ts';
import { lastTime, previousReview } from './previous.ts';
import { fontFaces } from '../brand/fonts.ts';

export class NothingToReview extends Error {}

export interface GenerateOptions {
  /** The range to cover. Default: the sprint ending today. */
  range?: Range;
  model: ModelClient;
  /** Called with a line for each step, for the CLI's progress output. */
  onStep?: (message: string) => void;
  /** For the GitHub API; tests pass a fake. */
  fetch?: typeof fetch;
}

export interface Generated {
  review: Review;
  html: string;
  markdown: string;
  usage: Usage;
  /** The estimated price of the run, each call at the model that answered it. */
  cost: Cost;
  /** The models that answered: the fallback shows up here when it was needed. */
  models: string[];
}

/**
 * The range a run asked for, the same for the CLI and the MCP server: refs (from, to) or days
 * (since, until, with to as the branch they are counted on), checked so a wrong date never reads
 * a range git made up. `name` spells an option the way the caller does (--since or since).
 */
export function rangeFor(input: { since?: string; until?: string; from?: string; to?: string }, days: number, name: (option: string) => string = (o) => o): Range {
  const { since, until, from, to } = input;
  if (from && (since || until)) throw new Error(`Use ${name('from')} or dates (${name('since')}, ${name('until')}), not both.`);
  if (from) return { kind: 'refs', from, to: to ?? 'HEAD' };
  for (const [option, value] of [['since', since], ['until', until]] as const) {
    if (value && !isDay(value)) throw new Error(`${name(option)} must be a real date like 2026-11-10, not ${value}.`);
  }
  const at = to ? { at: to } : {};
  const range = since ? { kind: 'dates' as const, from: since, until: until ?? today(), ...at } : { ...sprintRange(days, until), ...at };
  if (range.from > range.until) throw new Error(`${name('since')} (${range.from}) is after ${until ? name('until') : 'today'} (${range.until}).`);
  return range;
}

/** A calendar day written as YYYY-MM-DD that exists: not 2026-13-40 or 2026-02-30. */
function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** A date range read on the configured branch (its origin/ copy when fetched), unless the range names its own. */
export function onBranch(range: Range, config: Config, history: History): Range {
  if (range.kind !== 'dates' || range.at || !config.sprint.branch) return range;
  const branch = config.sprint.branch;
  return { ...range, at: history.exists(`origin/${branch}`) ? `origin/${branch}` : branch };
}

/**
 * Work of the sprint on a main branch that what is read lacks: a feature branch behind develop.
 * Only when no branch was chosen; null when nothing is missing.
 */
export function missedWork(range: Range, config: Config, history: History): string | null {
  if (range.kind !== 'dates' || range.at || config.sprint.branch) return null;
  // The branch that misses most; on a tie, the one with the most work of the sprint (develop ahead of main).
  let most: { ref: string; n: number; all: number } | null = null;
  for (const ref of new Set([history.remoteDefault(), 'origin/develop', 'origin/development'])) {
    const n = ref ? history.missingFrom(range, ref) : null;
    if (!ref || !n) continue;
    const all = history.countIn(range, ref);
    if (!most || n > most.n || (n === most.n && all > most.all)) most = { ref, n, all };
  }
  return most ? `${most.n} commit${most.n === 1 ? '' : 's'} of this sprint on ${most.ref} ${most.n === 1 ? 'is' : 'are'} not in what is checked out. Pass --to ${most.ref}, or set sprint.branch in the config.` : null;
}

/** The sprint that ends on a day (default today): `days` days, both ends included. */
export function sprintRange(days: number, until = today()): Extract<Range, { kind: 'dates' }> {
  const end = new Date(`${until}T00:00:00Z`);
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  return { kind: 'dates', from: iso(start), until: iso(end) };
}

/** The commits with the pull requests and issues they came with, when those are on. Never fails a run. */
async function withContext(commits: Commit[], config: Config, history: History, fetchImpl: typeof fetch, step: (message: string) => void): Promise<Commit[]> {
  const token = githubToken();
  const wantPrs = wantsGithub(config.github.pullRequests, token);
  const wantIssues = wantsGithub(config.issues.github, token);
  const repo = wantPrs || wantIssues ? githubRepo(history, config.github.repo) : null;
  if (repo && wantPrs) {
    step(`Reading pull requests from ${repo}`);
    const withPrs = await withPullRequests(commits, repo, token, fetchImpl);
    commits = withPrs.commits;
    step(`${withPrs.found} pull request${withPrs.found === 1 ? '' : 's'} found`);
  }
  if (config.issues.max === 0) return commits;
  const read = await withIssues(commits, config.issues, { githubRepo: wantIssues ? repo : null, githubToken: token, env: process.env, fetch: fetchImpl });
  for (const note of read.notes) step(note);
  if (read.found) step(`${read.found} issue${read.found === 1 ? '' : 's'} found`);
  return read.commits;
}

/**
 * Builds the review: reads the history, has the model write the words, puts every picture,
 * number and icon in place itself, and renders the deck. Nothing is published.
 */
export async function generate(config: Config, options: GenerateOptions): Promise<Generated> {
  config = await withWebsiteBrand(config, options.fetch);
  const step = options.onStep ?? (() => {});
  const history = new History(config.repo);
  const range = onBranch(options.range ?? sprintRange(config.sprint.days), config, history);
  history.assertUsable(range);
  const missed = missedWork(range, config, history);
  if (missed) step(missed);

  step('Reading the git history');
  let commits = history.commits(range, config.productPaths, config.ignore, config.limits.commits, config.nonProductTypes);
  if (!commits.length) throw new NothingToReview(`No commits found ${describe(range)}.`);
  // Nothing a user would notice: say so before paying for a model call.
  if (config.productPaths.length && !commits.some((c) => c.product)) {
    throw new NothingToReview(`None of the ${commits.length} commit${commits.length === 1 ? '' : 's'} ${describe(range)} touch the product code (productPaths: ${config.productPaths.join(', ')}). Check productPaths in the config, or pick another range.`);
  }
  step(`Found ${commits.length} commit${commits.length === 1 ? '' : 's'} ${describe(range)}`);

  commits = await withContext(commits, config, history, options.fetch ?? fetch, step);

  await captureToday(config, history, range, step);
  const t = labelsFor(config.language, config.labels);
  const shots = openScreens(config.screenshots, config.root, history, range, { phone: t.phone, desktop: t.desktop }, config.brand.theme);
  if (config.screenshots.source !== 'none') step('Comparing screenshots');
  const changed = await shots.changed();
  const available = shots.available();
  if (config.screenshots.source !== 'none') step(`${changed.length} screen${changed.length === 1 ? '' : 's'} changed, ${available.size} picture${available.size === 1 ? '' : 's'} available`);
  if (shots.note) step(shots.note);

  const meter = metered(options.model, step);
  const looking = config.screenshots.source !== 'none' && config.screenshots.check;
  const memory = looking ? pictureMemory(config) : NO_MEMORY;
  const look: Looking = { memory, breaker: new Breaker() };
  // Describing the pictures and comparing before with after don't need each other: both at once.
  const [looked, compared] = await Promise.all([
    describeScreens(meter, config, available, shots, step, look),
    looking ? compareScreens(meter, config, changed, step, look) : { shown: changed, changes: {}, checks: [] },
  ]);
  config = looked.config;

  step(`Writing the slides with ${config.model.name}${config.model.provider === 'anthropic' ? '' : ` via ${config.model.provider}`}`);
  const { end } = history.ends(range);
  const until = range.kind === 'dates' ? range.until : (commits[0]?.date ?? today());
  const from = range.kind === 'dates' ? range.from : (commits.at(-1)?.date ?? until);
  const releases = await sprintReleases(config, history, { end, from, until, token: githubToken() }, options.fetch ?? fetch, step);
  const roadmap = history.milestones(end, config.roadmap);
  const staged = roadmap.filter((m) => m.stage);
  const requests = history.requests(end, config.feedback);
  const { written } = await write(meter, config, commits, compared.shown.map((c) => c.name), [...available.keys()], staged.map((m) => `${m.stage === 'now' ? 'Now' : 'Next'}: ${m.text}`), requests, staged.length ? [] : roadmap.map((m) => `${m.done ? '[x]' : '[ ]'} ${m.text}`), { changes: compared.changes }, notesText(releases));
  const lookedChecks = [...looked.checks, ...compared.checks];
  if (looking && written.themes.some((t) => t.screen)) {
    step('Checking the picture on each slide');
    const checked = await checkPicks(meter, config, written.themes, (label) => pictureFor(available.get(label), shots), look);
    written.themes = checked.themes;
    lookedChecks.push(...checked.checks);
  }
  const stopped = look.breaker!.warning(config);
  if (stopped) lookedChecks.push(stopped);
  const closeUps = looking && config.screenshots.source !== 'none' && config.screenshots.closeUps ? await closeUpsOf(written.themes, available, shots) : new Map<number, Buffer>();
  if (closeUps.size) lookedChecks.push({ kind: 'corrected', text: 'Close-ups', reason: `The slides of ${[...closeUps.keys()].map((i) => written.themes[i]!.title).join(', ')} show the part of their picture where the change is. Set screenshots.closeUps: false for whole pictures.` });
  const unsaved = memory.save();
  if (unsaved) lookedChecks.push({ kind: 'warning', text: 'Picture answers not kept', reason: unsaved });
  written.checks = [...written.checks, ...lookedChecks];
  // Every call went through the meter: the writer's, the reader's and the ones that looked at pictures.
  const usage = totalUsage(meter.calls);
  const cost = costOf(meter.calls, config.model, today());
  const models = [...new Set(meter.calls.map((c) => c.model))];

  const reviewScreens = explained(compared.shown, written.screenCaptions, config.limits.changedScreens, compared.changes);
  const themes = withVideos(withScreens(written.themes, reviewScreens, available, shots, config.limits.themeScreens, config.screenshots.source === 'none' ? {} : config.screenshots.descriptions, closeUps), config, step);

  const milestones = staged.length ? plannedItems(staged, written.roadmap) : roadmap;
  const said = lastTime(previousReview(config, until), milestones);
  const review: Review = {
    version: 1,
    // The period sits right under the title, so the title doesn't repeat the date.
    title: t.sprintReview,
    period: fill(t.period, { from: shortDate(from, config.language), until: longDate(until, config.language) }),
    from,
    until,
    language: config.language,
    organization: config.organization,
    product: config.product.name,
    headline: written.headline,
    summaryNotes: written.summaryNotes,
    themes,
    underTheHood: written.underTheHood,
    questions: written.questions,
    screens: reviewScreens,
    milestones,
    usage: readUsage(config),
    // git gives the newest first: a sprint past the limit loses its first days, so say so.
    checks: [
      ...(missed ? [{ kind: 'warning' as const, text: 'Not the whole sprint', reason: missed }] : []),
      ...(commits.length >= config.limits.commits ? [{ kind: 'warning' as const, text: `Only the newest ${commits.length} commits were read`, reason: `The sprint has more commits than limits.commits, so its first days are missing. Raise limits.commits, or narrow ignore.` }] : []),
      ...written.checks,
    ],
    ...(releases.length ? { released: releasedVersions(releases) } : {}),
    ...(said ? { lastTime: said } : {}),
    ...(written.answered.length ? { answered: written.answered.map((a) => ({ ask: requests[a.item]!, did: a.text })) } : {}),
  };
  step('Building the deck');
  return { review, ...render(review, config), usage, cost, models };
}

/**
 * The versions released in the sprint with their notes: the changelog file as it was at the end
 * of the range, and the GitHub releases published in it that the changelog doesn't have.
 */
async function sprintReleases(config: Config, history: History, at: { end: string | null; from: string; until: string; token: string | null }, fetchImpl: typeof fetch, step: (m: string) => void): Promise<Release[]> {
  const own = inRange(changelogReleases(history, at.end, config.changelog), at.from, at.until);
  const repo = wantsGithub(config.github.releases, at.token) ? githubRepo(history, config.github.repo) : null;
  const published = repo ? await githubReleases(repo, at.token, at.from, at.until, fetchImpl) : [];
  const releases = merged(own, published);
  if (releases.length) step(`${releases.length} release${releases.length === 1 ? '' : 's'} in this sprint: ${releasedVersions(releases).join(', ')}`);
  return releases;
}

/** Render a stored review again: after editing review.json, or after a brand change. */
export function render(review: Review, config: Config, options: { pptxBeside?: boolean } = {}): { html: string; markdown: string } {
  // A stored review may have been edited by hand: check it here too, for library users.
  review = validReview(review);
  const brand = resolvedBrand(config);
  return {
    html: renderDeck(review, { color: brand.color, logo: brand.logo, labels: config.labels, goal: config.goal, theme: config.brand.theme, fonts: brand.fonts, deck: config.deck, fontFaces: [...fontFaces(config.brand.fontFiles, config.root, (m) => console.error(m)), ...(config.brand.fontFaces ?? [])], pptxBeside: options.pptxBeside }),
    markdown: renderMarkdown(review, config.labels),
  };
}

/**
 * The brand as set in the config, with anything missing taken from brand.from (a .pptx). A website
 * in brand.from is read before this, by withWebsiteBrand, because reading it takes a request.
 */
export function resolvedBrand(config: Config): Brand {
  const own = { color: config.brand.color, logo: logoDataUri(config), fonts: config.brand.fonts };
  if (!config.brand.from) return own;
  if (isWebsite(config.brand.from)) throw new Error('brand.from is a website: read it first with withWebsiteBrand(config).');
  const file = resolve(config.root, config.brand.from);
  if (!existsSync(file)) throw new Error(`brand.from not found: ${file}`);
  const theirs = brandFromPptx(file);
  return {
    color: own.color ?? theirs.color,
    logo: own.logo ?? theirs.logo,
    fonts: { heading: own.fonts.heading ?? theirs.fonts.heading, body: own.fonts.body ?? theirs.fonts.body },
  };
}

/**
 * screenshots.check: the model says what each screen's picture shows (the desktop one, else the
 * phone one), so the writer chooses by what is on it. A description in the config wins.
 */
async function describeScreens(model: ModelClient, config: Config, available: Map<string, { key: string; device: 'desktop' | 'phone' }>, shots: Screens, step: (m: string) => void, look: Looking): Promise<{ config: Config; checks: Review['checks'] }> {
  const s = config.screenshots;
  if (s.source === 'none' || !s.check) return { config, checks: [] };
  const pictures: Record<string, Picture> = {};
  for (const shot of [...available.values()].sort((a, b) => (a.device === b.device ? 0 : a.device === 'desktop' ? -1 : 1))) {
    if (pictures[shot.key] || s.descriptions[shot.key]) continue;
    const picture = pictureFor(shot, shots);
    if (picture) pictures[shot.key] = picture;
  }
  const count = Object.keys(pictures).length;
  if (!count) return { config, checks: [] };
  step(`Looking at ${count} picture${count === 1 ? '' : 's'}`);
  const seen = await describePictures(model, config, pictures, look);
  return { config: { ...config, screenshots: { ...s, descriptions: { ...seen.descriptions, ...s.descriptions } } }, checks: seen.checks };
}

/**
 * screenshots.closeUps: a theme whose picture the model found the change on, in one part of a
 * desktop picture, gets that part. Phone pictures are one screen already and stay whole.
 */
async function closeUpsOf(themes: WrittenTheme[], available: Map<string, { key: string; device: 'desktop' | 'phone' }>, shots: Screens): Promise<Map<number, Buffer>> {
  const out = new Map<number, Buffer>();
  for (const [i, th] of themes.entries()) {
    const chosen = th.screen ? available.get(th.screen) : undefined;
    if (!chosen || chosen.device !== 'desktop' || !th.screenArea) continue;
    const png = shots.picture(chosen.key, chosen.device);
    const part = png ? await closeUp(png, th.screenArea) : null;
    if (part) out.set(i, part);
  }
  return out;
}

/** Changed screens compared, at most this many: more never get a slide (limits.changedScreens). */
const COMPARED_PER_SLIDE = 2;

/**
 * screenshots.check: the model compares each changed screen's before and after picture. A screen
 * whose pictures differ only in their data gets no slide; the others tell the writer what changed.
 */
async function compareScreens(model: ModelClient, config: Config, changed: ChangedScreen[], step: (m: string) => void, look: Looking): Promise<{ shown: ChangedScreen[]; changes: Record<string, string>; checks: Review['checks'] }> {
  const pairs = changed.slice(0, Math.max(1, config.limits.changedScreens) * COMPARED_PER_SLIDE);
  if (!pairs.length) return { shown: changed, changes: {}, checks: [] };
  step(`Comparing ${pairs.length} before and after picture${pairs.length === 1 ? '' : 's'}`);
  const seen = await describeChanges(model, config, pairs, look);
  const dropped = seen.unchanged.map((name) => ({ kind: 'dropped' as const, text: `Before and after: ${name}`, reason: 'The pictures differ only in their data: a viewer sees no change on this screen.' }));
  return { shown: changed.filter((c) => !seen.unchanged.includes(c.name)), changes: seen.changes, checks: [...dropped, ...seen.checks] };
}

function pictureFor(shot: { key: string; device: 'desktop' | 'phone' } | undefined, shots: Screens): Picture | null {
  const png = shot ? shots.picture(shot.key, shot.device) : null;
  return shot && png ? { name: shots.name(shot.key), png } : null;
}

/** The changed screens that get a slide: those the model could say in a sentence what changed on. */
function explained(changed: ChangedScreen[], captions: Record<string, string>, max: number, seen: Record<string, string> = {}): ReviewScreen[] {
  return changed
    .filter((s) => captions[s.name])
    .slice(0, max)
    .map((s) => ({ name: s.name, device: s.device, before: dataUri(s.before), after: dataUri(s.after), caption: captions[s.name] ?? null, ...(seen[s.name] ? { about: seen[s.name] } : {}), ...(s.focus ? { focus: s.focus } : {}) }));
}

/**
 * Each theme with the screenshot it chose. A picture shows once: not on a second theme, and not
 * on a theme when it already has a desktop before-and-after slide.
 */
function withScreens(themes: WrittenTheme[], shown: ReviewScreen[], available: Map<string, { key: string; device: 'desktop' | 'phone' }>, shots: Screens, max: number, descriptions: Record<string, string> = {}, closeUps = new Map<number, Buffer>()): ReviewTheme[] {
  const used = new Set(shown.filter((s) => s.device === 'desktop').map((s) => `${s.name}|desktop`));
  let added = 0;
  return themes.map((written, i) => {
    // Where the change is was only for the close-up: the review keeps the picture itself.
    const { screenArea, ...th } = written;
    void screenArea;
    const chosen = th.screen ? available.get(th.screen) : undefined;
    let screen: ReviewTheme['screen'] = null;
    if (chosen && added < max) {
      const name = shots.name(chosen.key);
      const id = `${name}|${chosen.device}`;
      const image = closeUps.get(i) ?? shots.picture(chosen.key, chosen.device);
      if (image && !used.has(id)) {
        used.add(id);
        added++;
        const about = descriptions[chosen.key];
        screen = { name, device: chosen.device, image: dataUri(image), ...(about ? { about } : {}) };
      }
    }
    return { ...th, screen, screenKey: chosen?.key ?? null };
  });
}

/**
 * A Now / Next roadmap on the slide: the items the writer picked, in its words, three per section.
 * Without an answer, the first three of each section as the team wrote them.
 */
function plannedItems(staged: Milestone[], picked: { item: number; text: string }[]): Milestone[] {
  const chosen = picked.length ? picked.map((p) => ({ ...staged[p.item]!, text: p.text })) : staged;
  return (['now', 'next'] as const).flatMap((stage) => chosen.filter((m) => m.stage === stage).slice(0, 3));
}

/** A video is embedded in the deck, so it stays short: a few seconds of screen. */
const MAX_VIDEO_BYTES = 8 * 1024 * 1024;

/** A theme's screenshot gets the clip of the same screen from screenshots.videos, when there is one. */
function withVideos(themes: ReviewTheme[], config: Config, step: (m: string) => void): ReviewTheme[] {
  if (config.screenshots.source === 'none') return themes;
  const videos = config.screenshots.videos;
  return themes.map((th) => {
    const path = th.screen && th.screenKey ? videos[th.screenKey] : undefined;
    if (!path || !th.screen) return th;
    const file = resolve(config.root, path);
    if (!existsSync(file)) return step(`Video not found: ${path}`), th;
    const data = readFileSync(file);
    if (data.length > MAX_VIDEO_BYTES) return step(`Video left out, over 8 MB: ${path}`), th;
    const type = extname(file).toLowerCase() === '.webm' ? 'video/webm' : 'video/mp4';
    return { ...th, screen: { ...th.screen, video: `data:${type};base64,${data.toString('base64')}` } };
  });
}

/** Usage numbers come from the team, as a JSON file: `[{ "label": "orders placed", "value": 312, "previous": 268 }]`. */
function readUsage(config: Config): UsageMetric[] {
  if (!config.usage) return [];
  const file = resolve(config.root, config.usage);
  if (!existsSync(file)) return [];
  const raw = JSON.parse(readFileSync(file, 'utf8')) as unknown;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((u): u is { label: string; value: number; previous?: unknown; history?: unknown; better?: unknown } => typeof u?.label === 'string' && typeof u?.value === 'number')
    .slice(0, 6)
    .map((u) => {
      const history = Array.isArray(u.history) ? u.history.filter((n): n is number => typeof n === 'number' && Number.isFinite(n)).slice(-11) : [];
      return {
        label: u.label,
        value: u.value,
        ...(typeof u.previous === 'number' ? { previous: u.previous } : {}),
        ...(history.length ? { history } : {}),
        ...(u.better === 'down' ? { better: 'down' as const } : {}),
      };
    });
}

const MIME: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gif': 'image/gif' };

function logoDataUri(config: Config): string | null {
  if (!config.brand.logo) return null;
  if (config.brand.logo.startsWith('data:image/')) return config.brand.logo;
  const file = resolve(config.root, config.brand.logo);
  const mime = MIME[extname(file).toLowerCase()];
  if (!mime || !existsSync(file)) return null;
  return `data:${mime};base64,${readFileSync(file).toString('base64')}`;
}

function dataUri(png: Buffer): string {
  return `data:image/png;base64,${png.toString('base64')}`;
}

function describe(range: Range): string {
  return range.kind === 'dates' ? `from ${range.from} to ${range.until}` : `in ${range.from}..${range.to}`;
}

/**
 * Takes today's pictures for a sprint that ends today, unless there are some already. They are
 * this review's "after" and the next review's "before", so nobody has to remember to take them.
 * A failure is reported and the review goes on with the pictures there are.
 */
export async function captureToday(config: Config, history: History, range: Range, step: (m: string) => void, take = capture): Promise<void> {
  const s = config.screenshots;
  if (s.source !== 'capture' || !s.capture.onReview) return;
  const day = today();
  if (rangeDays(range, history).until < day) return;
  const folder = resolve(config.root, s.capture.dir, day);
  if (existsSync(folder) && readdirSync(folder).some((f) => f.endsWith('.png'))) return;
  step("Taking today's screenshots");
  try {
    const files = await take(s.capture, config.root, day, step);
    step(`${files.length} screenshot${files.length === 1 ? '' : 's'} taken`);
  } catch (e) {
    step(`Screenshots not taken: ${(e as Error).message.split('\n')[0]}`);
  }
}

function today(): string {
  return iso(new Date());
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

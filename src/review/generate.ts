import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';
import type { Config } from '../config.ts';
import { coverScreens, planDeck, themeSlides } from '../deck/plan.ts';
import type { ChangedScreen, Check, Commit, HoodItem, HoodKind, Milestone, Review, ReviewScreen, ReviewTheme, UsageMetric, WrittenTheme } from '../types.ts';
import { commitType, localDay, pathsTouched, withoutType, type Range, type RepoHistory } from '../git/history.ts';
import { HOOD_POINTS } from '../ai/answer.ts';
import { rangeDays, screens as openScreens, type Screens } from '../screens/screenshots.ts';
import { capture, CaptureError } from '../screens/capture.ts';
import { takeLocal } from '../screens/local.ts';
import { generatedCloseUps, type GeneratedCloseUps } from '../screens/generated.ts';
import { write } from '../ai/writer.ts';
import { Breaker, checkPicks, describeChanges, describePictures, type Looking, type Picture } from '../ai/pictures.ts';
import { alreadyCloseUp, closeUp } from '../screens/close-ups.ts';
import { bufferSize } from '../deck/images.ts';
import { NO_MEMORY, pictureMemory } from '../ai/picture-memory.ts';
import { readSprint, withContext, type Sprint } from './sprint.ts';
import type { ModelClient, Usage } from '../ai/model.ts';
import { githubReleases, githubRepo, githubToken, wantsGithub } from '../git/github.ts';
import { betweenRefs, changelogReleases, inRange, merged, notesText, releasedVersions, type Release } from '../git/releases.ts';
import { fill, labelsFor, longDate, shortDate } from '../deck/i18n.ts';
import { renderDeck } from '../deck/render.ts';
import { validReview } from './review.ts';
import { renderMarkdown } from '../deck/markdown.ts';
import { brandFromPptx, type Brand } from '../brand/brand.ts';
import { isWebsite } from '../brand/website.ts';
import { withBrand } from '../brand/google-fonts.ts';
import { costOf, metered, totalUsage, type Cost } from '../ai/costs.ts';
import { lastTime, previousReview } from './previous.ts';
import { fontFaces } from '../brand/fonts.ts';

export class NothingToReview extends Error {}

export { onBranch, missedWork } from './sprint.ts';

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

/** The sprint that ends on a day (default today): `days` days, both ends included. */
export function sprintRange(days: number, until = today()): Extract<Range, { kind: 'dates' }> {
  const end = new Date(`${until}T00:00:00Z`);
  const start = new Date(end.getTime() - (days - 1) * 86_400_000);
  return { kind: 'dates', from: iso(start), until: iso(end) };
}

/**
 * Builds the review: reads the history, has the model write the words, puts every picture,
 * number and icon in place itself, and renders the deck. Nothing is published.
 */
export async function generate(config: Config, options: GenerateOptions): Promise<Generated> {
  const step = options.onStep ?? (() => {});
  // A brand font that can't be put inside the deck is said in the check log; the run goes on.
  const fontNotes: string[] = [];
  config = await withBrand(config, options.fetch, (m) => (step(m), fontNotes.push(m)));
  const sprint = await readSprint(config, options.range ?? sprintRange(config.sprint.days), { token: githubToken(), fetch: options.fetch, onStep: step });
  const { history, range, missed } = sprint;
  let commits = sprint.commits;
  const onlyPaths = [...new Set(sprint.sources.flatMap((s) => s.onlyPaths))];
  if (!commits.length) throw new NothingToReview(`No commits found ${describe(range)}${onlyPaths.length ? ` that touch ${onlyPaths.join(', ')} (onlyPaths)` : ''}.`);
  // Nothing a user would notice (a patch release of CI, docs or tests): a short deck, without paying for a model call.
  const productPaths = [...new Set(sprint.sources.flatMap((s) => s.productPaths))];
  if (productPaths.length && !commits.some((c) => c.product)) {
    step(`None of the ${commits.length} commit${commits.length === 1 ? '' : 's'} ${describe(range)} touch productPaths: a short deck, without the model`);
    return noProductChanges(config, sprint, productPaths, options.fetch ?? fetch, step, fontNotes);
  }
  step(`Found ${commits.length} commit${commits.length === 1 ? '' : 's'} ${describe(range)}`);

  commits = await withContext({ ...sprint, commits }, config, options.fetch ?? fetch, step);

  // What went wrong with the pictures goes into checks.md too, not only into the log.
  const shotChecks = [...(await captureToday(config, history, range, step)), ...(await localToday(config, history, range, step))];
  const required = config.screenshots.source !== 'none' && config.screenshots.required;
  // Failing before the model is asked costs nothing.
  const failed = shotChecks.find((c) => c.text === 'Screenshots not taken');
  if (required && failed) throw new CaptureError(`Screenshots were not taken, and screenshots.required is on: ${failed.reason.replace(/ The deck has only.*$/, '')}`);
  const t = labelsFor(config.language, config.labels);
  const shots = await openScreens(config.screenshots, config.root, history, range, { phone: t.phone, desktop: t.desktop }, config.brand.theme);
  if (config.screenshots.source !== 'none') step('Comparing screenshots');
  const changed = await shots.changed();
  const available = shots.available();
  if (config.screenshots.source !== 'none') step(`${changed.length} screen${changed.length === 1 ? '' : 's'} changed, ${available.size} picture${available.size === 1 ? '' : 's'} available`);
  if (shots.note) {
    step(shots.note);
    shotChecks.push({ kind: 'warning', text: 'Screenshots left out', reason: shots.note });
  }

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
  const { end } = await history.ends(range);
  const until = range.kind === 'dates' ? range.until : (commits[0]?.date ?? today());
  const from = range.kind === 'dates' ? range.from : (commits.at(-1)?.date ?? until);
  const releases = await sprintReleases(config, history, { end, from, until, token: githubToken(), range }, options.fetch ?? fetch, step);
  const roadmap = await history.milestones(end, config.roadmap);
  const staged = roadmap.filter((m) => m.stage);
  const requests = await history.requests(end, config.feedback);
  const { written } = await write(meter, config, commits, compared.shown.map((c) => c.name), [...available.keys()], staged.map((m) => `${m.stage === 'now' ? 'Now' : 'Next'}: ${m.text}`), requests, staged.length ? [] : roadmap.map((m) => `${m.done ? '[x]' : '[ ]'} ${m.text}`), { changes: compared.changes }, notesText(releases));
  const lookedChecks = [...looked.checks, ...compared.checks];
  if (looking && written.themes.some((t) => t.screen)) {
    step('Checking the picture on each slide');
    const checked = await checkPicks(meter, config, written.themes, (label) => pictureFor(available.get(label), shots), look);
    written.themes = checked.themes;
    lookedChecks.push(...checked.checks);
  }
  // Themes still without a picture get a close-up written for them, when screenshots.generate is set.
  const generated = await closeUpsToday(meter, config, history, range, written.themes, commits, step, look, generatedCloseUps, (themes) => wholePages(themes, available, shots, config));
  lookedChecks.push(...generated.checks);
  const stopped = look.breaker!.warning(config);
  if (stopped) lookedChecks.push(stopped);
  const closeUps = looking && config.screenshots.source !== 'none' && config.screenshots.closeUps ? await closeUpsOf(written.themes, available, shots, config) : new Map<number, Buffer>();
  // A slide that shows a generated close-up shows no crop of its page.
  for (const i of generated.pictures.keys()) closeUps.delete(i);
  if (closeUps.size) lookedChecks.push({ kind: 'corrected', text: 'Close-ups', reason: `The slides of ${[...closeUps.keys()].map((i) => written.themes[i]!.title).join(', ')} show the part of their picture where the change is. Set screenshots.closeUps: false for whole pictures.` });
  const unsaved = memory.save();
  if (unsaved) lookedChecks.push({ kind: 'warning', text: 'Picture answers not kept', reason: unsaved });
  written.checks = [...written.checks, ...lookedChecks];
  // Every call went through the meter: the writer's, the reader's and the ones that looked at pictures.
  const usage = totalUsage(meter.calls);
  const cost = costOf(meter.calls, config.model, today());
  const models = [...new Set(meter.calls.map((c) => c.model))];

  const reviewScreens = explained(compared.shown, written.screenCaptions, config.limits.changedScreens, compared.changes);
  const themes = withVideos(withScreens(written.themes, available, shots, config.limits.themeScreens, config.screenshots.source === 'none' ? {} : config.screenshots.descriptions, closeUps, generated.pictures), config, step, shotChecks);

  const milestones = staged.length ? plannedItems(staged, written.roadmap) : roadmap;
  const said = lastTime(previousReview(config, until), milestones, themes);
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
    ...(written.alsoShipped.length ? { alsoShipped: written.alsoShipped } : {}),
    ...(written.forAudience.length ? { forAudience: written.forAudience } : {}),
    questions: written.questions,
    screens: reviewScreens,
    milestones,
    usage: readUsage(config),
    // git gives the newest first: a sprint past the limit loses its first days, so say so.
    checks: [
      ...(missed ? [{ kind: 'warning' as const, text: 'Not the whole sprint', reason: missed }] : []),
      ...(sprint.truncated ? [{ kind: 'warning' as const, text: `Only the newest ${commits.length} commits were read`, reason: `The sprint has more commits than limits.commits, so its first days are missing. Raise limits.commits, or narrow ignore.` }] : []),
      ...written.checks,
      ...fontNotes.map((m) => ({ kind: 'warning' as const, text: 'Brand font', reason: m })),
      ...shotChecks,
      ...(config.usage && !existsSync(resolve(config.root, config.usage)) ? [{ kind: 'warning' as const, text: 'Usage numbers not found', reason: `usage is set to ${config.usage}, which does not exist: the deck has no slide of numbers.` }] : []),
    ],
    ...(releases.length ? { released: releasedVersions(releases) } : {}),
    ...(said ? { lastTime: said } : {}),
    ...(written.answered.length ? { answered: written.answered.map((a) => ({ ask: requests[a.item]!, did: a.text })) } : {}),
  };
  review.checks.push(...coverChecks(review, config), ...pictureChecks(review, config));
  // Screenshots were set up, but none made it onto a slide: say so where people look, or fail the run.
  if (config.screenshots.source !== 'none' && !review.themes.some((th) => th.screen) && !review.screens.length) {
    const why = shotChecks.find((c) => c.text === 'Screenshots not taken' || c.text === 'Screenshots left out')?.reason ?? `No picture was available (${available.size} found) or none fitted a theme.`;
    // Pictures that were taken but fit no slide are no broken setup: work a user can't see is a deck with icons.
    if (required && !available.size) throw new CaptureError(`The deck has no screenshots, and screenshots.required is on. ${why}`);
    step(`No screenshots in the deck. ${why}`);
    review.checks.push({ kind: 'warning', text: 'No screenshots in the deck', reason: `screenshots is set up, but no slide shows a picture. ${why}` });
  }
  step('Building the deck');
  return { review, ...render(review, config), usage, cost, models };
}

/**
 * The deck for a range that changed nothing in the product: the cover, "No product changes",
 * and the commits under the hood, as their subjects say. checks.md says why, and where the
 * commits went, so a folder productPaths misses is easy to spot.
 */
async function noProductChanges(config: Config, sprint: Sprint, productPaths: string[], fetchImpl: typeof fetch, step: (m: string) => void, fontNotes: string[]): Promise<Generated> {
  const { history, range, commits, missed } = sprint;
  const t = labelsFor(config.language, config.labels);
  const { end } = await history.ends(range);
  const until = range.kind === 'dates' ? range.until : (commits[0]?.date ?? today());
  const from = range.kind === 'dates' ? range.from : (commits.at(-1)?.date ?? until);
  const releases = await sprintReleases(config, history, { end, from, until, token: githubToken(), range }, fetchImpl, step);
  const touched = pathsTouched(commits, productPaths);
  const n = `${commits.length} commit${commits.length === 1 ? '' : 's'}`;
  const review: Review = {
    version: 1,
    title: t.sprintReview,
    period: fill(t.period, { from: shortDate(from, config.language), until: longDate(until, config.language) }),
    from,
    until,
    language: config.language,
    organization: config.organization,
    product: config.product.name,
    headline: t.noProductChanges,
    summaryNotes: null,
    themes: [],
    underTheHood: hoodOf(commits),
    questions: [],
    screens: [],
    milestones: [],
    usage: readUsage(config),
    checks: [
      ...(missed ? [{ kind: 'warning' as const, text: 'Not the whole sprint', reason: missed }] : []),
      ...fontNotes.map((m) => ({ kind: 'warning' as const, text: 'Brand font', reason: m })),
      {
        kind: 'warning',
        text: 'No product changes',
        reason: `None of the ${n} ${describe(range)} touch the product code (productPaths: ${productPaths.join(', ')}), so the deck has no themes and the model was not asked.${touched.length ? ` The commits changed (files per folder): ${touched.join(', ')}.` : ''} If one of those is product code, add it to productPaths and make the review again.`,
      },
    ],
    ...(releases.length ? { released: releasedVersions(releases) } : {}),
  };
  step('Building the deck');
  return { review, ...render(review, config), usage: totalUsage([]), cost: { usd: 0, unpriced: [] }, models: [] };
}

const HOOD_KIND_OF_TYPE: Record<string, HoodKind> = { fix: 'reliability', perf: 'speed' };

/** The commits as lines under the hood, in their own words: fixes, speed and security first, then upkeep. */
function hoodOf(commits: Commit[]): HoodItem[] {
  const items: HoodItem[] = [];
  for (const c of commits) {
    const text = withoutType(c.subject);
    if (!text) continue;
    const line = text[0]!.toUpperCase() + text.slice(1);
    if (items.some((x) => x.text === line)) continue;
    const kind = /secur|vulnerab|\bcve-/i.test(c.subject) ? 'security' : (HOOD_KIND_OF_TYPE[commitType(c.subject) ?? ''] ?? 'maintenance');
    items.push({ text: line, kind });
  }
  return [...items.filter((x) => x.kind !== 'maintenance'), ...items.filter((x) => x.kind === 'maintenance')].slice(0, HOOD_POINTS);
}

/**
 * The versions released in the sprint with their notes: the changelog file as it was at the end
 * of the range, and the GitHub releases published in it that the changelog doesn't have.
 */
async function sprintReleases(config: Config, history: RepoHistory, at: { end: string | null; from: string; until: string; token: string | null; range: Range }, fetchImpl: typeof fetch, step: (m: string) => void): Promise<Release[]> {
  const own = inRange(await changelogReleases(history, at.end, config.changelog), at.from, at.until);
  const repo = wantsGithub(config.github.releases, at.token) ? githubRepo(history, config.github.repo) : null;
  const published = repo ? await githubReleases(repo, at.token, at.from, at.until, fetchImpl) : [];
  const dated = merged(own, published);
  // By date, the release --from names is in too when the next work began the same day.
  const releases = at.range.kind === 'refs' ? betweenRefs(dated, at.range.from, at.range.to) : dated;
  if (releases.length) step(`${releases.length} release${releases.length === 1 ? '' : 's'} in this sprint: ${releasedVersions(releases).join(', ')}`);
  return releases;
}

/** Render a stored review again: after editing review.json, or after a brand change. */
export function render(review: Review, config: Config, options: { pptxBeside?: boolean } = {}): { html: string; markdown: string } {
  // A stored review may have been edited by hand: check it here too, for library users.
  review = validReview(review);
  const brand = resolvedBrand(config);
  return {
    html: renderDeck(review, { color: brand.color, logo: brand.logo, coverLogo: coverLogo(config), labels: config.labels, goal: config.goal, theme: config.brand.theme, fonts: brand.fonts, deck: config.deck, fontFaces: [...fontFaces(config.brand.fontFiles, config.root, (m) => console.error(m)), ...(config.brand.fontFaces ?? [])], pptxBeside: options.pptxBeside }),
    markdown: renderMarkdown(review, config.labels),
  };
}

/**
 * Theme slides that show no picture, while the project has screenshots: usually the change lives in
 * a card or a dialog that no screenshot opens. A close-up of it gives the next run a picture.
 */
function pictureChecks(review: Review, config: Config): Review['checks'] {
  const source = config.screenshots.source;
  if (source === 'none') return [];
  const titles = planDeck(review, config.deck).flatMap((s) => (s.kind === 'theme' && !review.themes[s.index]!.screen ? [review.themes[s.index]!.title] : []));
  if (!titles.length) return [];
  const how = config.screenshots.generate
    ? 'screenshots.generate got no good close-up of them: a Close-up line above says why, and none is written for a sprint that ended before today. A kit with an example close-up and fixtures for the data the feature shows makes the scripts easier to write.'
    : source === 'capture'
      ? 'Add a close-up of each change to screenshots.pages: its URL with a selector for the card or panel.'
      : 'Add a close-up of each change: a script that opens it on test data and photographs that element (in Playwright, locator.screenshot), kept on this machine with screenshots.local, not in your tests or git.';
  return [{ kind: 'warning', text: 'Theme slides without a picture', reason: `${titles.join(', ')} show no picture: no screenshot shows the change. ${how} Then make the review again. See docs/screenshots.md.` }];
}

/** deck.cover.picture asks for what this review can't show: the cover falls back, and the check log says why. */
function coverChecks(review: Review, config: Config): Review['checks'] {
  const asked = config.deck.cover.picture;
  const key = asked.toLowerCase();
  if (key === 'auto' || key === 'none') return [];
  if (key === 'logo') {
    if (coverLogo(config) || resolvedBrand(config).logo) return [];
    return [{ kind: 'warning', text: 'Cover picture', reason: 'deck.cover.picture is logo, but there is no logo: set deck.cover.logo or brand.logo. The cover shows no picture.' }];
  }
  const names = [...new Set(coverScreens(review).map((s) => s.name))];
  if (names.some((n) => n.trim().toLowerCase() === key)) return [];
  return [{ kind: 'warning', text: 'Cover picture', reason: `No screen called "${asked}" is in this review, so the cover shows the first screenshot.${names.length ? ` Screens: ${names.join(', ')}.` : ''}` }];
}

/** The logo for a cover set to show one: deck.cover.logo, else the brand logo (see render). */
export function coverLogo(config: Config): string | null {
  return imageDataUri(config, config.deck.cover.logo);
}

/**
 * The brand as set in the config, with anything missing taken from brand.from (a .pptx). A website
 * in brand.from is read before this, by withBrand, because reading it takes a request.
 */
export function resolvedBrand(config: Config): Brand {
  const own = { color: config.brand.color, logo: imageDataUri(config, config.brand.logo), fonts: config.brand.fonts };
  if (!config.brand.from) return own;
  if (isWebsite(config.brand.from)) throw new Error('brand.from is a website: read it first with withBrand(config).');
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
 * desktop picture, gets that part. Phone pictures are one screen already and stay whole, and so does
 * a picture that is a close-up of one element already: a capture page with a selector, or a picture
 * clearly narrower than the whole pages.
 */
async function closeUpsOf(themes: WrittenTheme[], available: Map<string, { key: string; device: 'desktop' | 'phone' }>, shots: Screens, config: Config): Promise<Map<number, Buffer>> {
  const out = new Map<number, Buffer>();
  const pages = new Set(wholePages(themes, available, shots, config));
  for (const [i, th] of themes.entries()) {
    const chosen = th.screen ? available.get(th.screen) : undefined;
    if (!chosen || !th.screenArea || !pages.has(i)) continue;
    const png = shots.picture(chosen.key, chosen.device);
    const part = png ? await closeUp(png, th.screenArea) : null;
    if (part) out.set(i, part);
  }
  return out;
}

/**
 * The themes whose picture is a whole desktop page: not a phone screen, not a capture page with a
 * selector, and not a picture clearly narrower than the widest desktop picture (a close-up already).
 */
function wholePages(themes: WrittenTheme[], available: Map<string, { key: string; device: 'desktop' | 'phone' }>, shots: Screens, config: Config): number[] {
  const widthOf = (key: string) => bufferSize(shots.picture(key, 'desktop') ?? Buffer.alloc(0))?.w ?? 0;
  const pageWidth = Math.max(0, ...[...available.values()].filter((s) => s.device === 'desktop').map((s) => widthOf(s.key)));
  const selected = (key: string) => config.screenshots.source === 'capture' && !!config.screenshots.capture.pages[key]?.selector;
  return themes.flatMap((th, i) => {
    const chosen = th.screen ? available.get(th.screen) : undefined;
    return chosen && chosen.device === 'desktop' && !selected(chosen.key) && !alreadyCloseUp(widthOf(chosen.key), pageWidth) ? [i] : [];
  });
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
  // The frame goes where the model found the change it described (the caption's), not on the first pixels that differ.
  const shown = changed.filter((c) => !seen.unchanged.includes(c.name)).map((c) => (seen.areas[c.name] ? { ...c, focus: seen.areas[c.name] } : c));
  return { shown, changes: seen.changes, checks: [...dropped, ...seen.checks] };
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
 * Each theme with the screenshot it chose. A picture shows on one theme only, never on a second.
 * A theme keeps its picture when the same screen also has a before-and-after slide: the theme
 * slide is where the audience hears about the change, so it shows the screen.
 */
function withScreens(themes: WrittenTheme[], available: Map<string, { key: string; device: 'desktop' | 'phone' }>, shots: Screens, max: number, descriptions: Record<string, string> = {}, closeUps = new Map<number, Buffer>(), generated: GeneratedCloseUps['pictures'] = new Map()): ReviewTheme[] {
  const used = new Set<string>();
  let added = 0;
  return themes.map((written, i) => {
    // Where the change is was only for the close-up, and the commits only for its script: the review keeps the picture itself.
    const { screenArea, commits, ...th } = written;
    void screenArea;
    void commits;
    const chosen = th.screen ? available.get(th.screen) : undefined;
    // A generated close-up takes the theme's slot, or the place of its whole-page picture: one slot either way.
    const own = generated.get(i);
    if (own && (chosen || added < max)) {
      added++;
      return { ...th, screen: { name: own.name, device: 'desktop' as const, image: dataUri(own.png), about: own.about }, screenKey: own.key };
    }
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
function withVideos(themes: ReviewTheme[], config: Config, step: (m: string) => void, checks: Check[]): ReviewTheme[] {
  if (config.screenshots.source === 'none') return themes;
  const videos = config.screenshots.videos;
  return themes.map((th) => {
    const path = th.screen && th.screenKey ? videos[th.screenKey] : undefined;
    if (!path || !th.screen) return th;
    const file = resolve(config.root, path);
    const skip = (why: string) => (step(`Video ${why}: ${path}`), checks.push({ kind: 'warning', text: `Video of ${th.title}`, reason: `${path}: ${why}. The slide shows the screenshot instead.` }), th);
    if (!existsSync(file)) return skip('not found');
    const data = readFileSync(file);
    if (data.length > MAX_VIDEO_BYTES) return skip('left out, over 8 MB');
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

/** A logo from the config as a data URI: a data URI as it is, or an image file relative to the config. */
function imageDataUri(config: Config, logo: string | null): string | null {
  if (!logo) return null;
  if (logo.startsWith('data:image/')) return logo;
  const file = resolve(config.root, logo);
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
export async function captureToday(config: Config, history: RepoHistory, range: Range, step: (m: string) => void, take = capture): Promise<Check[]> {
  const s = config.screenshots;
  if (s.source !== 'capture' || !s.capture.onReview) return [];
  const day = today();
  if ((await rangeDays(range, history)).until < day) return [];
  const folder = resolve(config.root, s.capture.dir, day);
  if (existsSync(folder) && readdirSync(folder).some((f) => f.endsWith('.png'))) return [];
  step("Taking today's screenshots");
  try {
    const files = await take(s.capture, config.root, day, step);
    step(`${files.length} screenshot${files.length === 1 ? '' : 's'} taken`);
    // A page whose step failed or whose element wasn't there is skipped: name the ones missing.
    const taken = new Set(files.map((f) => basename(f)));
    const schemes = s.capture.darkMode ? ['', '-dark'] : [''];
    const wanted = Object.keys(s.capture.pages).flatMap((key) => s.capture.devices.flatMap((device) => schemes.map((dark) => ({ file: `${key}-${device}${dark}.png`, name: `${key} (${device}${dark ? ', dark' : ''})` }))));
    const missing = wanted.filter((w) => !taken.has(w.file));
    return missing.length ? [{ kind: 'warning', text: 'Some screenshots not taken', reason: `${missing.length} of ${wanted.length} not taken: ${missing.map((m) => m.name).join(', ')}. The log says why (a step that failed, or an element not found).` }] : [];
  } catch (e) {
    const message = (e as Error).message.split('\n')[0]!;
    step(`Screenshots not taken: ${message}`);
    return [notTaken(message)];
  }
}

/** The check for screenshots that could not be taken at all. */
function notTaken(message: string): Check {
  return { kind: 'warning', text: 'Screenshots not taken', reason: `${message.replace(/\.?$/, '.')} The deck has only the pictures that were there already. Set screenshots.required: true to fail the run instead.` };
}

/**
 * The same for screenshots.local: runs the project's command for a sprint that ends today, unless
 * today's pictures are there already. A failure is reported and the review goes on.
 */
export async function localToday(config: Config, history: RepoHistory, range: Range, step: (m: string) => void, take = takeLocal): Promise<Check[]> {
  const s = config.screenshots;
  const local = s.source === 'none' ? null : s.local;
  if (!local || !local.onReview) return [];
  const day = today();
  if ((await rangeDays(range, history)).until < day) return [];
  const folder = resolve(config.root, local.dir, day);
  if (existsSync(folder) && readdirSync(folder).some((f) => f.endsWith('.png'))) return [];
  step('Taking the local screenshots');
  try {
    const files = await take(local, config.root, day, step);
    step(`${files.length} local screenshot${files.length === 1 ? '' : 's'} taken`);
    return [];
  } catch (e) {
    const message = (e as Error).message.split('\n')[0]!;
    step(`Local screenshots not taken: ${message}`);
    return [notTaken(`${local.command}: ${message}`)];
  }
}

/**
 * screenshots.generate: a close-up written for each theme without a picture, for a sprint that ends
 * today (the scripts open the code as it is now). A failure is reported and the review goes on.
 */
export async function closeUpsToday(model: ModelClient, config: Config, history: RepoHistory, range: Range, themes: WrittenTheme[], commits: Commit[], step: (m: string) => void, look: Looking = {}, make = generatedCloseUps, replaceable?: (themes: WrittenTheme[]) => number[]): Promise<GeneratedCloseUps> {
  const s = config.screenshots;
  const g = s.source === 'none' ? null : s.generate;
  const none: GeneratedCloseUps = { pictures: new Map(), checks: [] };
  if (!g || !g.onReview || !themes.some((t) => !t.screen || (g.replace && replaceable && replaceable([t]).length))) return none;
  if ((await rangeDays(range, history)).until < today()) {
    step('No close-ups written: the sprint ended before today, and the scripts would open the code as it is now');
    return none;
  }
  const max = config.limits.themeScreens - themes.filter((t) => t.screen).length;
  const replace = g.replace && replaceable ? replaceable(themes) : [];
  // A close-up costs a script and a run: only for the themes whose slide shows a picture.
  const slides = themeSlides(themes, config.deck.density).own;
  try {
    return await make(model, config, g, themes, commits, { max, replace, slides, look, onStep: step });
  } catch (e) {
    const message = (e as Error).message.split('\n')[0]!;
    step(`Close-ups not written: ${message}`);
    return { pictures: new Map(), checks: [{ kind: 'warning', text: 'Close-ups not written', reason: message }] };
  }
}

/** Today in local time, as git reads --since and --until. */
function today(): string {
  return localDay();
}

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

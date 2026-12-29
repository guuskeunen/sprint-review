import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import type { Config } from '../config.ts';
import type { Check, Commit, WrittenTheme } from '../types.ts';
import type { ModelClient } from '../ai/model.ts';
import { checkPicks, type Looking } from '../ai/pictures.ts';
import { escapeRegExp } from '../ai/answer.ts';
import { KIT_FILES_CHARS, pagesFor, writeScript, type Kit, type PageSeen, type SourceFile } from '../ai/scripts.ts';
import { localDay } from '../git/history.ts';
import { runCommand, type CommandResult } from './local.ts';
import { parseFile } from './screenshots.ts';
import type { GeneratedShots } from './settings.ts';

/**
 * screenshots.generate: a close-up for each theme without a picture, written at review time. The
 * model writes a script per theme, the project's command runs them all at once, the model checks
 * each picture against its slide, and a script that gave no good picture is written once more.
 * Kept pictures go into the day's folder of the storage; the scripts are deleted afterwards.
 * Before the scripts, the model names the page each close-up starts on, and a probe opens it, so the
 * first try already knows the page's real buttons and labels.
 */

export interface GeneratedPicture {
  /** The screen key, and the picture's file name: `margin-calculator-desktop.png`. */
  key: string;
  /** The theme's title, so the config needs no name per close-up. */
  name: string;
  /** What the picture shows, from the theme: the deck's alt text. */
  about: string;
  png: Buffer;
}

export interface GeneratedCloseUps {
  /** By the index of the theme. */
  pictures: Map<number, GeneratedPicture>;
  checks: Check[];
}

export interface GenerateOptions {
  /** How many themes without a picture may get a close-up: the slides that can still show one. */
  max: number;
  /** Themes whose picture is a whole page (generate.replace): a close-up that fits takes its place, without using a slot. */
  replace?: number[];
  look?: Looking;
  onStep?: (m: string) => void;
  /** The themes with a slide of their own; the others share the slide of cards, which shows no picture. All when left out. */
  slides?: number[];
  /** Tests pass a fake that writes pictures. */
  run?: (command: string, cwd: string) => Promise<CommandResult>;
  day?: string;
}

/** Files that show a screen: components, views, routes, and the types they use. */
const FRONTEND = /\.(tsx?|jsx?|mjs|vue|svelte|astro|html)$/i;
/** Tests, stories and declarations show no screen. */
const NOT_SCREEN = /(\.(test|spec|stories)\.[a-z]+$|(^|\/)(e2e|__tests__|__mocks__)\/|\.d\.ts$)/i;
/** Scripts kept as examples, the newest; and how many a new script gets. */
const EXAMPLES = 20;
const EXAMPLES_SHOWN = 2;
const FILE_CHARS = 12_000;
const SOURCE_CHARS = 48_000;
const MAX_FILES = 12;

/** Writes, runs and checks a close-up script for each theme without a picture, at most `max`. */
export async function generatedCloseUps(model: ModelClient, config: Config, g: GeneratedShots, themes: WrittenTheme[], commits: Commit[], options: GenerateOptions): Promise<GeneratedCloseUps> {
  const step = options.onStep ?? (() => {});
  const run = options.run ?? runCommand;
  const root = config.root;
  const pictures = new Map<number, GeneratedPicture>();
  const checks: Check[] = [];
  const shown = (i: number) => !options.slides || options.slides.includes(i);
  const replacing = new Set((options.replace ?? []).filter(shown));
  const wanted = [...themes.flatMap((t, i) => (t.screen || !shown(i) ? [] : [i])).slice(0, Math.max(0, options.max)), ...[...replacing].filter((i) => themes[i]?.screen)].sort((a, b) => a - b);
  if (!wanted.length) return { pictures, checks };

  const kitFile = resolve(root, g.kit);
  if (!existsSync(kitFile)) return { pictures, checks: [{ kind: 'warning', text: 'Close-ups not written', reason: `screenshots.generate.kit (${g.kit}) does not exist: no script was written. See docs/screenshots.md.` }] };
  const scriptsDir = resolve(root, g.scripts);
  const kitImport = importPath(scriptsDir, kitFile);
  // With a deny list, every script and probe imports the kit through a guard that blocks those requests.
  const guarded = g.deny.length > 0 || g.denyMethods.length > 0;
  const guardFile = join(scriptsDir, `${GUARD}.ts`);
  const kit: Kit = { path: g.kit, text: readFileSync(kitFile, 'utf8'), importPath: guarded ? `./${GUARD}` : kitImport, files: kitFiles(root, kitFile, scriptsDir) };
  const byHash = new Map(commits.map((c) => [c.hash, c]));
  const keys = keysFor(wanted.map((i) => themes[i]!.title));
  const written = new Set<string>();
  const write = (key: string, script: string) => {
    mkdirSync(scriptsDir, { recursive: true });
    const file = join(scriptsDir, `${key}.spec.ts`);
    writeFileSync(file, script);
    written.add(file);
  };
  const removeScripts = () => {
    for (const file of written) rmSync(file, { force: true });
    written.clear();
  };

  // Each theme's state: its script, its picture, the picture the model turned down, and why it has no good picture yet.
  const examplesDir = resolve(root, g.dir, 'scripts');
  const known = readExamples(examplesDir);
  const tries = wanted.map((index, n) => ({ index, key: keys[n]!, theme: themes[index]!, files: sourceFiles(root, themes[index]!, byHash, [kitFile, scriptsDir]), script: null as string | null, page: null as PageSeen | null, why: '', picture: null as Buffer | null, rejected: null as Buffer | null, retried: false }));
  /** The model's script, made to import the kit through the guard; null with the reason when it would get around it. */
  const usable = (t: (typeof tries)[number], script: string | null): string | null => {
    if (!script) {
      t.why = 'the model wrote no script that uses its screen key';
      return null;
    }
    if (!guarded) return script;
    const through = throughGuard(script, kitImport, kit.importPath);
    if (!through) t.why = 'the script got around screenshots.generate.deny: it did not import the kit, or imported Playwright itself';
    return through;
  };

  try {
    if (guarded) {
      mkdirSync(scriptsDir, { recursive: true });
      writeFileSync(guardFile, guardModule(kitImport, g.deny, g.denyMethods));
    }
    await probePages();
    step(`Writing ${tries.length} close-up script${tries.length === 1 ? '' : 's'}`);
    const writeFirst = async (t: (typeof tries)[number]) => {
      try {
        t.script = usable(t, await writeScript(model, config, { theme: t.theme, key: t.key, kit, files: t.files, page: t.page, examples: closestExamples(examplesDir, known, t.key, t.files.map((f) => f.path)) }));
      } catch (e) {
        t.why = `the model wrote no script (${(e as Error).message.slice(0, 120)})`;
      }
    };
    // The first alone, so the others read the kit from the provider's cache.
    await writeFirst(tries[0]!);
    await Promise.all(tries.slice(1).map(writeFirst));
    let round = tries.filter((t) => t.script);
    for (const t of round) write(t.key, t.script!);
    let output = round.length ? await take(round) : '';

    // Once more for a script that failed or took the wrong picture; not for one the model never wrote.
    const again = tries.filter((t) => t.script && !t.picture);
    if (again.length) {
      removeScripts();
      step(`Writing ${again.length} close-up script${again.length === 1 ? '' : 's'} again`);
      await Promise.all(
        again.map(async (t) => {
          try {
            const page = errorContext(output, t.key, [root, ...dirsUp(resolve(root, g.output), root)]) ?? (t.page ? `The page at ${t.page.path} as it opened, before the script did anything:\n${t.page.snapshot}` : null);
            const fixed = await writeScript(model, config, { theme: t.theme, key: t.key, kit, files: t.files, examples: closestExamples(examplesDir, known, t.key, t.files.map((f) => f.path)), retry: { script: t.script!, output: outputAbout(output, t.key), picture: t.rejected, why: t.why, page } });
            t.retried = true;
            const next = usable(t, fixed);
            if (next) t.script = next;
          } catch (e) {
            t.why = `the model wrote no second script (${(e as Error).message.slice(0, 120)})`;
          }
        }),
      );
      round = again.filter((t) => t.retried && t.script);
      for (const t of round) write(t.key, t.script!);
      if (round.length) output = await take(round);
    }
  } finally {
    removeScripts();
    rmSync(guardFile, { force: true });
  }

  const folder = resolve(root, g.dir, options.day ?? localDay());
  for (const t of tries) {
    const title = `Close-up of ${t.theme.title}`;
    if (!t.picture) {
      const keeps = replacing.has(t.index) ? `The slide keeps the whole page ${t.theme.screen}.` : 'The slide shows its icon instead.';
      const why = t.why.replace(/[.\s]+$/, '');
      step(`No close-up of ${t.theme.title}: ${why}`);
      checks.push({ kind: 'dropped', text: title, reason: `No close-up: ${why}. ${keeps}` });
      continue;
    }
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, `${t.key}-desktop.png`), t.picture);
    pictures.set(t.index, { key: t.key, name: t.theme.title, about: t.theme.effect ?? t.theme.title, png: t.picture });
    const instead = replacing.has(t.index) ? `, and the slide shows it instead of the whole page ${t.theme.screen}` : '';
    checks.push({ kind: 'corrected', text: title, reason: `A script written for this review took it${t.retried ? ' on the second try' : ''} (${t.key}-desktop.png)${instead}. The script was deleted afterwards.` });
  }
  // A script whose picture made it onto a slide shows the next ones how to get around this app.
  keepExamples(examplesDir, tries.filter((t) => t.picture && t.script).map((t) => ({ key: t.key, files: t.files.map((f) => f.path), script: t.script! })), options.day ?? localDay());
  return { pictures, checks };

  /**
   * The page of each close-up, before any script: the model names its path, a probe per page opens it
   * and saves its accessibility snapshot. A page that could not be named or opened is left out.
   */
  async function probePages(): Promise<void> {
    let paths: Map<string, string>;
    try {
      paths = await pagesFor(model, config, kit, tries.map((t) => ({ key: t.key, theme: t.theme, files: t.files.map((f) => f.path) })));
    } catch {
      return;
    }
    // A page on the deny list is not opened, not even to look.
    const probed = tries.filter((t) => paths.has(t.key) && !denied(paths.get(t.key)!, g.deny));
    if (!probed.length) return;
    const seen = mkdtempSync(join(tmpdir(), 'sprint-review-pages-'));
    try {
      for (const t of probed) write(`probe-${t.key}`, probeScript(kit.importPath, `probe-${t.key}`, paths.get(t.key)!, join(seen, `${t.key}.yml`)));
      step(`Opening ${probed.length} page${probed.length === 1 ? '' : 's'} for the close-ups`);
      await run(g.command, root);
      for (const t of probed) {
        const file = join(seen, `${t.key}.yml`);
        const snapshot = existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
        if (snapshot) t.page = { path: paths.get(t.key)!, snapshot };
      }
    } finally {
      removeScripts();
      rmSync(seen, { recursive: true, force: true });
    }
  }

  /** Runs the command once for the scripts of a round, and keeps each picture the model says fits its slide. */
  async function take(round: (typeof tries)[number][]): Promise<string> {
    step(`Running ${g.command}`);
    const started = Date.now() - 1000;
    const ran = await run(g.command, root);
    const fresh = freshPictures(resolve(root, g.output), started);
    for (const t of round) {
      t.picture = null;
      t.rejected = null;
      const png = fresh.get(t.key) ?? null;
      if (!png) t.why = ran.ok ? 'the script took no picture' : `the script failed: ${scriptError(ran.output, t.key) ?? ran.error}`;
      else t.picture = png;
    }
    const taken = round.filter((t) => t.picture);
    if (taken.length && config.screenshots.source !== 'none' && config.screenshots.check) {
      const checked = await checkPicks(model, config, taken.map((t) => ({ ...t.theme, screen: t.key })), (key) => {
        const t = taken.find((x) => x.key === key);
        return t?.picture ? { name: t.theme.title, png: t.picture } : null;
      }, options.look);
      // A picture the model could not look at stays, as on any slide; its warning goes to the log.
      checks.push(...checked.checks.filter((c) => c.kind === 'warning'));
      for (const [n, why] of checked.misfits) {
        const t = taken[n]!;
        t.rejected = t.picture;
        t.picture = null;
        t.why = `the picture does not show what the slide says${why ? `: ${why.replace(/[.\s]+$/, '')}` : ''}`;
      }
    }
    return ran.output;
  }
}

/** The guard module's name in the scripts folder: not a test file, so the command does not run it. */
const GUARD = 'sprint-review-guard';

/** Whether a path in the app is on the deny list: the path itself, or under it. */
export function denied(path: string, deny: string[]): boolean {
  const p = path.split(/[?#]/)[0]!;
  return deny.some((d) => {
    const base = d.replace(/\/+$/, '');
    return !base || p === base || p.startsWith(`${base}/`);
  });
}

/**
 * The guard: the kit, with its test extended so every page of the test blocks a request to a denied
 * path or with a denied method, and closes a page that navigates to a denied path without a request
 * (an app's own routing). The kit's own page routes, such as its mocked API, are asked first: a
 * request they answer never reaches the network. A guard against a model's mistake, not a sandbox.
 */
export function guardModule(kitImport: string, deny: string[], methods: string[]): string {
  const kit = JSON.stringify(kitImport);
  return [
    '// Written by sprint-review for this run and deleted after it: the kit, with screenshots.generate.deny applied.',
    `import { test as kitTest } from ${kit}`,
    `export * from ${kit}`,
    '',
    `const DENY: string[] = ${JSON.stringify(deny.map((d) => d.replace(/\/+$/, '')))}`,
    `const METHODS: string[] = ${JSON.stringify(methods)}`,
    "const denied = (url: string) => { const p = new URL(url).pathname; return DENY.some((d) => !d || p === d || p.startsWith(d + '/')) }",
    '',
    'export const test = kitTest.extend({',
    '  context: async ({ context }, use) => {',
    '    const blocked: string[] = []',
    "    await context.route('**/*', (route) => {",
    '      const request = route.request()',
    "      if (!METHODS.includes(request.method()) && !denied(request.url())) return route.fallback()",
    '      blocked.push(`${request.method()} ${request.url()}`)',
    "      return route.abort('blockedbyclient')",
    '    })',
    "    context.on('page', (page) => page.on('framenavigated', (frame) => {",
    '      if (frame !== page.mainFrame() || !denied(frame.url())) return',
    '      blocked.push(frame.url())',
    '      void page.close()',
    '    }))',
    '    await use(context)',
    "    if (blocked.length) throw new Error(`sprint-review blocked what screenshots.generate.deny forbids: ${blocked.join(', ')}`)",
    '  },',
    '})',
    '',
  ].join('\n');
}

/**
 * The script, importing the kit through the guard; null when it would get around the guard: it does
 * not import the kit, or it imports Playwright's own test or browser instead of only its types.
 */
export function throughGuard(script: string, kitImport: string, guardImport: string): string | null {
  const out = script.replace(new RegExp(`((?:from|import)\\s*\\(?\\s*)(['"])${escapeRegExp(kitImport)}(?:\\.[cm]?[jt]sx?)?\\2`, 'g'), `$1$2${guardImport}$2`);
  const playwright = /^\s*import\s+(?!type\b)[^;]*?from\s*['"](@playwright\/test|playwright(-core)?)['"]/m;
  const guard = new RegExp(`(?:from|import)\\s*\\(?\\s*['"]${escapeRegExp(guardImport)}['"]`);
  return guard.test(out) && !playwright.test(out) ? out : null;
}

/**
 * A probe: opens one page with the kit's test, waits until it is quiet, and writes its accessibility
 * snapshot. It photographs nothing. The path and the file are JSON strings, never code.
 */
function probeScript(kitImport: string, name: string, path: string, file: string): string {
  return [
    "import { writeFileSync } from 'node:fs'",
    `import { test } from ${JSON.stringify(kitImport)}`,
    '',
    `const SNAPSHOT = ${JSON.stringify(file)}`,
    '',
    `test(${JSON.stringify(name)}, async ({ page }) => {`,
    '  test.setTimeout(30_000)',
    `  await page.goto(${JSON.stringify(path)})`,
    "  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})",
    "  writeFileSync(SNAPSHOT, await page.locator('body').ariaSnapshot())",
    '})',
    '',
  ].join('\n');
}

/** Hosts that are this machine, or made up: a kit that opens one changes no shared data. */
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\]|host\.docker\.internal|.*\.(localhost|local|test|example|invalid)|(.*\.)?example\.(com|org|net))$/i;
/** Signs that a kit logs in: a saved session, a password, a login page. */
const LOGS_IN = /storageState|password|\/log-?in\b|\/sign-?in\b|\blog[iI]n\(|\bsign[iI]n\(/;

/**
 * The site the kit logs in to when that is not this machine: a shared staging or demo environment,
 * where a model-written script changes real data. Null when the kit logs in nowhere, or locally.
 */
export function kitLogsInElsewhere(root: string, kit: string, scripts: string): string | null {
  const kitFile = resolve(root, kit);
  if (!existsSync(kitFile)) return null;
  const text = [readFileSync(kitFile, 'utf8'), ...kitFiles(root, kitFile, resolve(root, scripts)).map((f) => f.text)].join('\n');
  if (!LOGS_IN.test(text)) return null;
  for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+|\[[0-9a-f:]+\])/gi)) if (!LOCAL_HOST.test(m[1]!)) return m[1]!;
  return null;
}

/** The files the kit imports by a relative path: its fixtures, screens and test setup, within a budget. */
function kitFiles(root: string, kitFile: string, scriptsDir: string): SourceFile[] {
  const out: SourceFile[] = [];
  let budget = KIT_FILES_CHARS;
  for (const abs of [...new Set(relativeImports(kitFile))]) {
    if (budget <= 0) break;
    if (abs === kitFile || abs.startsWith(scriptsDir + sep)) continue;
    const text = readFileSync(abs, 'utf8').slice(0, budget);
    budget -= text.length;
    out.push({ path: relative(root, abs).split(sep).join('/'), text });
  }
  return out;
}

interface Example {
  key: string;
  /** The theme's files the script was written from: how close it is to a new theme. */
  files: string[];
  day: string;
}

/** The kept examples, oldest first. */
function readExamples(dir: string): Example[] {
  try {
    const list = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')) as unknown;
    return Array.isArray(list) ? list.filter((e): e is Example => typeof e?.key === 'string' && /^[a-z0-9-]+$/.test(e.key) && Array.isArray(e.files) && typeof e.day === 'string') : [];
  } catch {
    return [];
  }
}

/** The examples for a new script: the same screen key first, then the most files in common; the newest when none share any. */
function closestExamples(dir: string, known: Example[], key: string, files: string[]): { key: string; script: string }[] {
  const ranked = known
    .map((e, i) => ({ e, i, score: (e.key === key ? 1000 : 0) + e.files.filter((f) => files.includes(f)).length }))
    .sort((a, b) => b.score - a.score || b.i - a.i);
  const close = ranked.filter((r) => r.score > 0).slice(0, EXAMPLES_SHOWN);
  return (close.length ? close : ranked.slice(0, 1)).flatMap(({ e }) => {
    const file = join(dir, `${e.key}.spec.ts`);
    return existsSync(file) ? [{ key: e.key, script: readFileSync(file, 'utf8') }] : [];
  });
}

/** Keeps the scripts that worked, replacing an older one of the same key, and only the newest EXAMPLES. */
function keepExamples(dir: string, kept: { key: string; files: string[]; script: string }[], day: string): void {
  if (!kept.length) return;
  const list = [...readExamples(dir).filter((e) => !kept.some((k) => k.key === e.key)), ...kept.map(({ key, files }) => ({ key, files, day }))];
  mkdirSync(dir, { recursive: true });
  for (const k of kept) writeFileSync(join(dir, `${k.key}.spec.ts`), k.script);
  for (const old of list.splice(0, Math.max(0, list.length - EXAMPLES))) rmSync(join(dir, `${old.key}.spec.ts`), { force: true });
  writeFileSync(join(dir, 'index.json'), `${JSON.stringify(list, null, 2)}\n`);
}

/** The theme's changed frontend files as they are now, then the files they import by a relative path, within a budget. */
export function sourceFiles(root: string, theme: WrittenTheme, byHash: Map<string, Commit>, skip: string[]): SourceFile[] {
  const changed = [...new Set((theme.commits ?? []).flatMap((h) => byHash.get(h)?.files ?? []))];
  const skipped = (abs: string) => skip.some((s) => abs === s || abs.startsWith(s + sep));
  const usable = (abs: string) => FRONTEND.test(abs) && !NOT_SCREEN.test(relative(root, abs).split(sep).join('/')) && !skipped(abs) && existsSync(abs) && statSync(abs).isFile();
  const first = changed.map((f) => resolve(root, f)).filter(usable);
  const imported = first.flatMap((abs) => relativeImports(abs)).filter((abs) => usable(abs) && !first.includes(abs));
  const out: SourceFile[] = [];
  let budget = SOURCE_CHARS;
  for (const abs of [...new Set([...first, ...imported])]) {
    if (out.length === MAX_FILES || budget <= 0) break;
    const text = readFileSync(abs, 'utf8').slice(0, Math.min(FILE_CHARS, budget));
    budget -= text.length;
    out.push({ path: relative(root, abs).split(sep).join('/'), text });
  }
  return out;
}

const IMPORT = /(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g;
const TRY_EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.vue', '.svelte', '/index.ts', '/index.tsx', '/index.js'];

function relativeImports(abs: string): string[] {
  const text = readFileSync(abs, 'utf8');
  const out: string[] = [];
  for (const m of text.matchAll(IMPORT)) {
    const base = resolve(dirname(abs), m[1]!);
    const found = TRY_EXTENSIONS.map((e) => base + e).find((p) => existsSync(p) && statSync(p).isFile());
    if (found) out.push(found);
  }
  return out;
}

/** The import a script in the scripts folder writes for the kit: `../kit`, without the extension. */
function importPath(scriptsDir: string, kitFile: string): string {
  const rel = relative(scriptsDir, kitFile).split(sep).join('/').slice(0, -extname(kitFile).length || undefined);
  return rel.startsWith('.') ? rel : `./${rel}`;
}

/** A screen key per theme title, once each: `margin-calculator`. */
function keysFor(titles: string[]): string[] {
  const used = new Set<string>();
  return titles.map((title) => {
    const base = title.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'close-up';
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base}-${n}`;
    used.add(key);
    return key;
  });
}

/** The PNG files written since `since`, by screen key; a desktop picture wins over a phone one. */
function freshPictures(output: string, since: number): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  if (!existsSync(output)) return out;
  for (const file of readdirSync(output).sort()) {
    const p = parseFile(file);
    if (!p || p.dark || statSync(join(output, file)).mtimeMs < since) continue;
    if (out.has(p.key) && p.device !== 'desktop') continue;
    out.set(p.key, readFileSync(join(output, file)));
  }
  return out;
}

/**
 * One script's failure block in Playwright's report: from its numbered header ("  1) [project] ›
 * …/pipeline.spec.ts:3:5 › pipeline") to the next header or the summary. The lines printed while the
 * tests ran name the script too, but hold no error, so they don't count.
 */
function failureBlock(output: string, key: string): string[] | null {
  const lines = output.split('\n');
  const named = (l: string) => l.includes(`${key}.spec.ts`) || l.includes(`/${key}.`);
  const start = lines.findIndex((l) => /^\s*\d+\) /.test(l) && named(l));
  if (start === -1) return null;
  const end = lines.findIndex((l, i) => i > start && (/^\s*\d+\) /.test(l) || /^\s*\d+ (failed|passed|flaky|skipped|interrupted|did not run)\b/.test(l)));
  return lines.slice(start, end === -1 ? undefined : end);
}

/**
 * The first error Playwright reported for one script, with what it was waiting for, in one line:
 * read from the script's own failure block, never from another script's.
 */
export function scriptError(output: string, key: string): string | null {
  const block = failureBlock(output, key)?.map((l) => l.trim());
  const error = block?.find((l) => /^(\w*Error|expect\()/.test(l));
  if (!block || !error) return null;
  const waiting = block.find((l) => /^- waiting for /.test(l));
  const text = `${error.replace(/^Error:\s*/, '').replace(/\.$/, '')}${waiting ? `, ${waiting.slice(2)}` : ''}`;
  return text.length > 240 ? `${text.slice(0, 239)}…` : text;
}

/**
 * What the page held when a script failed: Playwright writes it to error-context.md and prints the
 * path ("Error Context: e2e/results/.../error-context.md") from the folder it runs in, which is the
 * output's folder or one above it.
 */
export function errorContext(output: string, key: string, from: string[]): string | null {
  const line = failureBlock(output, key)?.find((l) => /Error Context:\s*\S/.test(l));
  const path = line?.replace(/^.*Error Context:\s*/, '').trim();
  if (!path) return null;
  const file = from.map((dir) => resolve(dir, path)).find((f) => existsSync(f) && statSync(f).isFile());
  return file ? readFileSync(file, 'utf8') : null;
}

/** The folders from `dir` up to `root`, the nearest first: where a command may have run. */
function dirsUp(dir: string, root: string): string[] {
  const out: string[] = [];
  for (let d = dir; d.startsWith(root) && d !== root; d = dirname(d)) out.push(d);
  return out;
}

/** The part of the command's output about one script: its failure block, else from the first line that names it, else the end. */
export function outputAbout(output: string, key: string): string {
  const block = failureBlock(output, key);
  if (block) return block.join('\n');
  const lines = output.split('\n');
  const at = lines.findIndex((l) => l.includes(key));
  return (at === -1 ? lines.slice(-60) : lines.slice(Math.max(0, at - 2), at + 60)).join('\n');
}

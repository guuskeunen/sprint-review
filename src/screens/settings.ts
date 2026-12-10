import { bool, ConfigError, int, obj, str, strList, strMap } from '../config-fields.ts';

/** The screenshots part of the config: where the pictures come from, and how they are read. */

export type ScreenshotConfig =
  | { source: 'none' }
  | ({ source: 'git'; dir: string } & ScreenCommon)
  | ({ source: 'folder'; before: string; after: string } & ScreenCommon)
  | ({ source: 'capture'; capture: CaptureConfig } & ScreenCommon)
  | ({ source: 'local' } & ScreenCommon);

interface ScreenCommon {
  names: Record<string, string>;
  /** What each picture shows, by screen key: the writer reads this to choose a picture, since it never sees one. */
  descriptions: Record<string, string>;
  /** Let the model look at the pictures: describe each one before writing, and check each theme's pick after. Sends the pictures to the model. On unless set to false. */
  check: boolean;
  /** With check on: a theme's desktop picture is cropped to the part where the model saw its change. On unless set to false. */
  closeUps: boolean;
  ignore: { left: number; top: number };
  /** A short clip per screen key (an .mp4 or .webm of a few seconds), shown looping instead of its picture. */
  videos: Record<string, string>;
  /** Pictures the project's own script takes, kept on this machine: beside the source's, or the only ones (source local). */
  local: LocalShots | null;
}

/**
 * Pictures a command of the project takes (Playwright on test data, say), such as close-ups of new
 * features: kept on this machine one folder per day, never in git or CI. The newest by the sprint's
 * end are its pictures; those of the last day before it are "before".
 */
export interface LocalShots {
  /** The command that writes the pictures, run from the repository root: `npm --prefix web run review-shots`. */
  command: string;
  /** Where the command writes its PNG files (`rates-desktop.png`), from the repository root. */
  output: string;
  /** Where the pictures are kept, one folder per day. Default .sprint-review/local-screenshots; keep it out of git. */
  dir: string;
  /** Take today's pictures when a review is made, unless there are some already. Default true. */
  onReview: boolean;
}

export interface CaptureConfig {
  /**
   * What to photograph, by screen key: a page, or one element on it (a card, a panel) when a
   * selector is given. Relative URLs are resolved against baseUrl.
   */
  pages: Record<string, { url: string; selector: string | null; steps: CaptureStep[] }>;
  /** Selectors made invisible while a picture is taken: a chat button, a cookie bar. */
  hide: string[];
  baseUrl: string | null;
  devices: ('desktop' | 'phone')[];
  /** CSS selectors to black out before the picture is taken: a safety net for real data. */
  mask: string[];
  /** A Playwright storage state file with a logged-in session. */
  storageState: string | null;
  /**
   * Log in with the app's login form before photographing: field selectors to the names of the
   * environment variables that hold their values. Nothing expires, unlike a saved session.
   */
  login: { url: string; fields: Record<string, string>; submit: string } | null;
  /** Take today's pictures when a review is made, unless there are some already. Default true. */
  onReview: boolean;
  /** Milliseconds to wait after the page has loaded. */
  wait: number;
  /** Where the pictures are kept, one folder per day. Keep it between runs (commit it or cache it in CI). */
  dir: string;
  /** Also photograph every page in the app's dark mode, for the dark deck. Only useful when the app follows the system's dark mode. */
  darkMode: boolean;
}

/**
 * What to do on a page before its picture: click, type in a field, press a key, or wait. A field
 * named in plain words is found by its label; anything else is a Playwright selector.
 */
export type CaptureStep = { click: string } | { fill: Record<string, string> } | { press: string } | { wait: number | string };

export function screenshots(value: unknown): ScreenshotConfig {
  if (value === undefined || value === null || value === false) return { source: 'none' };
  const s = obj(value, 'screenshots');
  const source = str(s.source, 'screenshots.source') ?? (s.dir ? 'git' : s.before ? 'folder' : s.local ? 'local' : 'none');
  const local = s.local === undefined || s.local === null ? null : localShots(s.local);
  const names = strMap(s.names, 'screenshots.names');
  const descriptions = strMap(s.descriptions, 'screenshots.descriptions');
  const check = s.check === undefined ? true : bool(s.check, 'screenshots.check');
  const closeUps = s.closeUps === undefined ? true : bool(s.closeUps, 'screenshots.closeUps');
  const ig = obj(s.ignore ?? {}, 'screenshots.ignore');
  const ignore = { left: int(ig.left, 'screenshots.ignore.left', 0, 0, 4000), top: int(ig.top, 'screenshots.ignore.top', 0, 0, 4000) };
  const videos = strMap(s.videos, 'screenshots.videos');
  for (const [k, v] of Object.entries(videos)) if (!/\.(mp4|webm)$/i.test(v)) throw new ConfigError(`screenshots.videos.${k} must be an .mp4 or .webm file.`);
  if (source === 'none') return { source: 'none' };
  if (source === 'local') {
    if (!local) throw new ConfigError('screenshots.local is required when screenshots.source is local: the command that takes the pictures and the folder it writes them to.');
    return { source: 'local', names, descriptions, check, closeUps, ignore, videos, local };
  }
  if (source === 'git') {
    const dir = str(s.dir, 'screenshots.dir');
    if (!dir) throw new ConfigError('screenshots.dir is required when screenshots.source is git.');
    return { source: 'git', dir: dir.replace(/\/+$/, ''), names, descriptions, check, closeUps, ignore, videos, local };
  }
  if (source === 'folder') {
    const before = str(s.before, 'screenshots.before');
    const after = str(s.after, 'screenshots.after');
    if (!before || !after) throw new ConfigError('screenshots.before and screenshots.after are required when screenshots.source is folder.');
    return { source: 'folder', before, after, names, descriptions, check, closeUps, ignore, videos, local };
  }
  if (source === 'capture') {
    const pages: CaptureConfig['pages'] = {};
    for (const [key, v] of Object.entries(obj(s.pages ?? {}, 'screenshots.pages'))) {
      if (typeof v === 'string') pages[key] = { url: v, selector: null, steps: [] };
      else {
        const page = obj(v, `screenshots.pages.${key}`);
        const url = str(page.url, `screenshots.pages.${key}.url`);
        if (!url) throw new ConfigError(`screenshots.pages.${key} needs a url.`);
        pages[key] = { url, selector: str(page.selector, `screenshots.pages.${key}.selector`), steps: captureSteps(page.steps, `screenshots.pages.${key}.steps`) };
      }
    }
    if (!Object.keys(pages).length) throw new ConfigError('screenshots.pages is required when screenshots.source is capture: a screen key per URL.');
    const devices = s.devices === undefined ? (['desktop'] as ('desktop' | 'phone')[]) : strList(s.devices, 'screenshots.devices');
    for (const d of devices) if (d !== 'desktop' && d !== 'phone') throw new ConfigError('screenshots.devices can hold desktop and phone.');
    return {
      source: 'capture',
      names,
      descriptions,
      check,
      closeUps,
      ignore,
      videos,
      local,
      capture: {
        pages,
        baseUrl: str(s.baseUrl, 'screenshots.baseUrl'),
        devices: devices as ('desktop' | 'phone')[],
        mask: strList(s.mask, 'screenshots.mask'),
        hide: strList(s.hide, 'screenshots.hide'),
        storageState: str(s.storageState, 'screenshots.storageState'),
        login: s.login === undefined ? null : login(s.login),
        onReview: s.onReview === undefined ? true : bool(s.onReview, 'screenshots.onReview'),
        wait: int(s.wait, 'screenshots.wait', 500, 0, 60000),
        dir: str(s.storage, 'screenshots.storage') ?? '.sprint-review/screenshots',
        darkMode: s.darkMode === undefined ? false : bool(s.darkMode, 'screenshots.darkMode'),
      },
    };
  }
  throw new ConfigError(`screenshots.source must be none, git, folder, capture or local, not "${source}".`);
}

function localShots(value: unknown): LocalShots {
  const l = obj(value, 'screenshots.local');
  const command = str(l.command, 'screenshots.local.command');
  const output = str(l.output, 'screenshots.local.output');
  if (!command || !output) throw new ConfigError('screenshots.local needs command (what takes the pictures) and output (the folder it writes them to).');
  return { command, output, dir: str(l.storage, 'screenshots.local.storage') ?? '.sprint-review/local-screenshots', onReview: l.onReview === undefined ? true : bool(l.onReview, 'screenshots.local.onReview') };
}

function captureSteps(value: unknown, at: string): CaptureStep[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ConfigError(`${at} must be a list of steps: click, fill, press or wait.`);
  return value.map((v, i) => {
    const step = obj(v, `${at}[${i}]`);
    const keys = Object.keys(step);
    if (keys.length !== 1) throw new ConfigError(`${at}[${i}] must have one action: click, fill, press or wait.`);
    const [action] = keys as [string];
    if (action === 'click' || action === 'press') {
      const target = str(step[action], `${at}[${i}].${action}`);
      if (!target) throw new ConfigError(`${at}[${i}].${action} needs a value.`);
      return action === 'click' ? { click: target } : { press: target };
    }
    if (action === 'fill') return { fill: strMap(step.fill, `${at}[${i}].fill`) };
    if (action === 'wait') {
      if (typeof step.wait === 'number') return { wait: int(step.wait, `${at}[${i}].wait`, 0, 0, 60000) };
      const target = str(step.wait, `${at}[${i}].wait`);
      if (!target) throw new ConfigError(`${at}[${i}].wait needs milliseconds or a selector.`);
      return { wait: target };
    }
    throw new ConfigError(`${at}[${i}] must be click, fill, press or wait, not ${action}.`);
  });
}

function login(value: unknown): CaptureConfig['login'] {
  const l = obj(value, 'screenshots.login');
  const url = str(l.url, 'screenshots.login.url');
  const submit = str(l.submit, 'screenshots.login.submit');
  const fields = strMap(l.fields, 'screenshots.login.fields');
  if (!url || !submit || !Object.keys(fields).length) throw new ConfigError('screenshots.login needs url, fields and submit.');
  for (const [selector, name] of Object.entries(fields)) {
    // The name of a variable, never the value: a password does not belong in a config file.
    if (!/^[A-Z_][A-Z0-9_]*$/.test(name)) throw new ConfigError(`screenshots.login.fields."${selector}" must name an environment variable (like SCREENSHOT_PASSWORD), not hold the value.`);
  }
  return { url, fields, submit };
}

import type { Config } from '../config.ts';
import { MAX_FONT_BYTES, type FontFace } from './fonts.ts';
import { BROWSER_AGENT, facesFromSheets, GENERIC_FONTS, get, withWebsiteBrand } from './website.ts';

/**
 * Brand fonts given only by name (brand.fonts, no files and no website that had them) would show
 * only where they are installed. So their files are fetched from Google Fonts and go inside the
 * deck, like brand.fontFiles. Only fonts.googleapis.com and fonts.gstatic.com are asked, never an
 * address from the config. A font Google doesn't have, or no network, leaves the deck as it was,
 * with a note. brand.fonts.embed: false turns it off.
 */

const CSS_API = 'https://fonts.googleapis.com/css2';
const FONT_FILES = /^https:\/\/fonts\.gstatic\.com\//;
const MAX_CSS = 500_000;

/** One download per family per run, shared by every render in it (the editor renders often). */
const cache = new Map<string, Promise<FontFace[]>>();

/**
 * The config with its brand made ready to render: what a website in brand.from gives
 * (withWebsiteBrand), then the files of fonts named without any. Messages go to onNote.
 */
export async function withBrand(config: Config, fetchImpl: typeof fetch = fetch, onNote: (message: string) => void = () => {}): Promise<Config> {
  return withGoogleFonts(await withWebsiteBrand(config, fetchImpl), fetchImpl, onNote);
}

/** The config with the Google Fonts files of brand.fonts that nothing else gives files for, in brand.fontFaces. */
export async function withGoogleFonts(config: Config, fetchImpl: typeof fetch = fetch, onNote: (message: string) => void = () => {}): Promise<Config> {
  const b = config.brand;
  if (!b.embedFonts) return config;
  const covered = new Set([...Object.keys(b.fontFiles), ...(b.fontFaces ?? []).map((f) => f.family)].map((f) => f.toLowerCase()));
  const families = [...new Set([b.fonts.heading, b.fonts.body].filter((f): f is string => !!f && !GENERIC_FONTS.test(f) && !covered.has(f.toLowerCase())))];
  if (!families.length) return config;
  let total = (b.fontFaces ?? []).reduce((n, f) => n + f.data.length * 0.75, 0);
  const added: FontFace[] = [];
  for (const family of families) {
    if (fetchImpl !== fetch || !cache.has(family)) cache.set(family, googleFont(family, fetchImpl).catch(() => []));
    const faces = await cache.get(family)!;
    const size = faces.reduce((n, f) => n + f.data.length * 0.75, 0);
    if (!faces.length) onNote(`Font ${family} not embedded: Google Fonts has no font of that name or could not be reached. The deck shows it only where it is installed; brand.fontFiles puts your own files inside.`);
    else if (total + size > MAX_FONT_BYTES) onNote(`Font ${family} not embedded: the fonts would pass 2 MB.`);
    else {
      added.push(...faces);
      total += size;
    }
  }
  return added.length ? { ...config, brand: { ...b, fontFaces: [...(b.fontFaces ?? []), ...added] } } : config;
}

/**
 * The upright Latin files of one Google Fonts family: the variable font's weight range when it has
 * one, else regular and bold, else whatever the family has. Empty when Google has none or can't be reached.
 */
export async function googleFont(family: string, fetchImpl: typeof fetch = fetch): Promise<FontFace[]> {
  const name = family.replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
  if (!name) return [];
  for (const axis of [':wght@300..800', ':wght@400;700', '']) {
    const url = `${CSS_API}?family=${encodeURIComponent(name).replace(/%20/g, '+')}${axis}&display=swap`;
    const sheet = await get(url, fetchImpl, BROWSER_AGENT);
    if (!sheet || !sheet.url.startsWith(CSS_API)) continue;
    const faces = await facesFromSheets([{ css: sheet.body.subarray(0, MAX_CSS).toString('utf8'), base: CSS_API }], [family, name], fetchImpl, (file) => FONT_FILES.test(file));
    if (faces.length) return faces.map((f) => ({ ...f, family }));
  }
  return [];
}

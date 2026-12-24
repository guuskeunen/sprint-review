import { isLocal, PROVIDERS, VERTEX_LOCATION, type ProviderName } from './ai/providers.ts';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve, extname, join } from 'node:path';
import YAML from 'yaml';
import type { FontFace } from './brand/fonts.ts';
import { bool, ConfigError, int, obj, str, strList, strMap } from './config-fields.ts';
import { screenshots, type ScreenshotConfig } from './screens/settings.ts';
import { github, repoList, repoLocation, type GithubConfig, type RepoConfig } from './git/settings.ts';
import { issues, type IssuesConfig } from './issues/settings.ts';
import { CHANGELOG_FILES } from './git/releases.ts';

export type { IssuesConfig, TrackerConfig } from './issues/settings.ts';
export type { GithubConfig, RepoConfig } from './git/settings.ts';

export { ConfigError } from './config-fields.ts';
export type { ScreenshotConfig, CaptureConfig } from './screens/settings.ts';

/** Who the deck is for. A preset, or your own description. */
/** The product's name when the config gives none: words for the prompt, never a name on a slide. */
export const UNNAMED_PRODUCT = 'the product';

export const AUDIENCES = {
  business:
    'Colleagues without a technical background, such as marketing, sales and support. They need to understand what is new and why it matters, in plain words.',
  executives:
    'Management. They want the few changes that matter most and what they bring the business, without detail.',
  customers:
    'Customers who use the product. They want to know what they can do now that they could not before, and what got easier.',
  team: 'The product team itself. Plain words still, but they know the product well and like a bit more detail.',
} as const;
type Audience = keyof typeof AUDIENCES;

/** Other names people use for the same presets. */
const AUDIENCE_ALIASES: Record<string, Audience> = { marketing: 'business', sales: 'business', support: 'business', management: 'executives', engineers: 'team', developers: 'team' };

/**
 * Groups of people an audience can name, so the deck can say per group what changes for them.
 * Found as words in the audience text (the business preset names marketing, sales and support).
 */
const AUDIENCE_GROUPS = ['marketing', 'sales', 'support', 'customer success', 'finance', 'operations', 'management', 'product', 'design', 'engineering', 'partners', 'hr'];
/** The most groups that get their own lines on the slide for the audience. */
export const MAX_AUDIENCE_GROUPS = 3;

/** The groups an audience names, in the order it names them: the slide for the audience needs two at least, else the whole deck already speaks to them. */
export function audienceGroups(audience: string): string[] {
  const found = AUDIENCE_GROUPS.map((g) => ({ g, at: audience.search(new RegExp(`\\b${g}\\b`, 'i')) })).filter((x) => x.at !== -1);
  const groups = found.sort((a, b) => a.at - b.at).map((x) => x.g).slice(0, MAX_AUDIENCE_GROUPS);
  return groups.length >= 2 ? groups : [];
}

/** How much each audience gets on a slide unless deck.density says otherwise. */
const AUDIENCE_DENSITY: Record<Audience, Density> = { business: 'standard', customers: 'standard', executives: 'brief', team: 'detailed' };

/**
 * How much goes on the slides. brief: two points per theme, two theme slides; standard: three and
 * three; detailed: four and four. Themes past the theme slides share one slide of cards. words is
 * the glance test: a theme slide with more words than this gets a warning, it is never shrunk.
 */
export const DENSITY = {
  brief: { points: 2, themeSlides: 2, words: 30 },
  standard: { points: 3, themeSlides: 3, words: 40 },
  detailed: { points: 4, themeSlides: 4, words: 50 },
} as const;
export type Density = keyof typeof DENSITY;

/** The slides that can be left out. The cover and the theme slides always show. */
export const SECTIONS = ['headline', 'lastTime', 'answered', 'screens', 'audience', 'alsoShipped', 'hood', 'roadmap', 'usage', 'questions'] as const;
export type Section = (typeof SECTIONS)[number];

export interface DeckConfig {
  density: Density;
  /** Which optional slides show. */
  sections: Record<Section, boolean>;
  /** story: numbers near the end; numbers-first: right after the headline (the default for executives). */
  order: 'story' | 'numbers-first';
  cover: CoverConfig;
}

/** What the cover shows beside the title. review.json's cover overrides picture and title for one deck. */
export interface CoverConfig {
  /** auto: the first desktop screenshot; none: no picture; logo: the logo, large; else the name of a screen. Default none: the small logo at the top already shows. */
  picture: string;
  /** The logo for picture: logo, a file relative to the config; the brand logo when not set. */
  logo: string | null;
  /** A word under the logo, such as the product's name. */
  title: string | null;
}

export interface Area {
  /** A key from the icon set (see `sprint-review icons`). */
  icon: string;
  /** How the area is called in the product, such as the menu label. */
  label: string;
  /** The screen key of a screenshot that shows this area. */
  screen?: string;
}

export interface Config {
  /** The folder the config was read from; relative paths resolve against it. */
  root: string;
  /**
   * The git repository to read: a folder (resolved, default the config's folder), or a GitHub URL
   * (https://github.com/owner/name) read through the GitHub API without a clone. With repos, the
   * first of them: the roadmap, feedback file and screenshots in git come from it.
   */
  repo: string;
  /** Several repositories in one review, each commit marked with its repository's name. Empty when only repo is set. */
  repos: RepoConfig[];
  product: { name: string; description: string };
  organization: string;
  audience: string;
  presenter: string;
  /** The language of the slides, as a name or code: "English", "nl", "de-DE". */
  language: string;
  goal: string | null;
  brand: {
    color: string | null;
    logo: string | null;
    /** A .pptx whose theme color, fonts and logo fill in whatever is not set here. */
    from: string | null;
    /** light (default) or dark. */
    theme: 'dark' | 'light';
    fonts: { heading: string | null; body: string | null };
    /** Font files to put inside the deck, by family: { Inter: [path/to/inter-400.woff2] }. */
    fontFiles: Record<string, string[]>;
    /** brand.fonts.embed: fonts named without files are fetched from Google Fonts into the deck (default true). */
    embedFonts: boolean;
    /** Font files read from the website in brand.from, for families fontFiles leaves out. Never set in the config file. */
    fontFaces?: FontFace[];
  };
  /** branch: the branch the sprint is read from (its origin/ copy when there is one); null reads what is checked out. */
  sprint: { days: number; branch: string | null };
  /** Folders that hold product code. A commit outside them can only go under the hood. Empty: every commit counts. */
  productPaths: string[];
  /** Commits whose subject matches one of these patterns are left out entirely. */
  ignore: string[];
  /** Folders a commit must touch to be read at all; the others are left out entirely. Empty: every commit is read. */
  onlyPaths: string[];
  /** workflows: folders with n8n workflow exports; each commit that changes one gets a summary of what changed. */
  n8n: { workflows: string[] };
  /** Conventional Commit types that never count as product work (ci, build, test, docs, chore). Empty list: types are ignored. */
  nonProductTypes: string[];
  /** Words the model tends to get wrong, with what the team says instead. Whole words, case kept. */
  replace: Record<string, string>;
  /** Extra writing rules, one per line, in your own words. */
  rules: string[];
  /** Override any label on the slides, by key (see src/i18n.ts). */
  labels: Record<string, string>;
  /** Let the writer rewrite the lines the second reader flagged, once. The rewrites go through every check again. */
  revise: boolean;
  /** Pull request titles and descriptions, and the release notes of GitHub releases, as extra context from the GitHub API. */
  github: GithubConfig;
  /** The issues commits and pull requests close or mention, as the why behind the work. */
  issues: IssuesConfig;
  areas: Record<string, Area>;
  screenshots: ScreenshotConfig;
  roadmap: string | null;
  /** The changelog files to look for, the first that exists counts (CHANGELOG.md, CHANGES.md, HISTORY.md by default); null: none. */
  changelog: string[] | null;
  /** A file in the repository with requests from users and stakeholders, one per line ("- ..."). */
  feedback: string | null;
  usage: string | null;
  limits: { themes: number; alsoShipped: number; themeScreens: number; changedScreens: number; commits: number };
  model: ModelConfig;
  /**
   * pptx: auto writes deck.pptx whenever pptxgenjs is installed. pptxFonts: safe names fonts every
   * computer has (a brand font that not all have becomes Arial); brand names the brand's own fonts.
   */
  output: { dir: string; markdown: boolean; pptx: boolean | 'auto'; pptxFonts: 'safe' | 'brand' };
  deck: DeckConfig;
  /** Post the summary to Slack after generating. The webhook URL comes from SLACK_WEBHOOK_URL. */
  slack: boolean;
}


export type Provider = ProviderName;


export interface ModelConfig {
  provider: Provider;
  name: string;
  fallback: string | null;
  maxTokens: number;
  /** An OpenAI-compatible endpoint: Azure, a gateway, a local server. Defaults per provider. */
  baseUrl: string | null;
  /** tools: forced tool call (best). json: ask for JSON that matches a schema, for servers that don't force tools well. */
  mode: 'tools' | 'json';
  /** How much of the commit log the model gets, in characters. Small local models have small context windows. */
  maxInputChars: number;
  /** Bedrock: the AWS region. Default AWS_REGION. */
  region: string | null;
  /** Vertex AI: the Google Cloud project. Default GOOGLE_CLOUD_PROJECT, then the credentials file's. */
  project: string | null;
  /** Vertex AI: global, eu, us or a region. Default GOOGLE_CLOUD_LOCATION, then global. */
  location: string | null;
  /**
   * US dollars per million input and output tokens, for the cost of a run, and optionally for
   * cached input read and written. Default: the provider's list price, when known.
   */
  price: { input: number; output: number; cacheRead?: number; cacheWrite?: number } | null;
  /** Mark the parts of a prompt that repeat for the provider's prompt cache (Anthropic, Bedrock). Default on. */
  cache: boolean;
}

const DEFAULT_FILES = ['sprint-review.config.yml', 'sprint-review.config.yaml', 'sprint-review.config.json'];

/**
 * The config file for a folder: in it, or in a folder above it up to the root of its git
 * repository, the way git finds .git. So a run from apps/web still reads the project's config.
 */
export function findConfigFile(start = process.cwd()): string | null {
  for (let dir = resolve(start); ; dir = dirname(dir)) {
    const file = DEFAULT_FILES.map((f) => join(dir, f)).find((f) => existsSync(f));
    if (file) return file;
    if (existsSync(join(dir, '.git')) || dirname(dir) === dir) return null;
  }
}

/** Find and read the config: the given path, or the first default file in `cwd` or a folder above it in the repository. */
export function loadConfig(path: string | null, cwd = process.cwd()): Config {
  const file = path ? resolve(cwd, path) : findConfigFile(cwd);
  if (!file) {
    throw new ConfigError(`No config found. Run \`sprint-review init\` to create ${DEFAULT_FILES[0]}.`);
  }
  if (!existsSync(file)) throw new ConfigError(`Config not found: ${file}`);
  const text = readFileSync(file, 'utf8');
  let raw: unknown;
  try {
    raw = extname(file) === '.json' ? JSON.parse(text) : YAML.parse(text);
  } catch (e) {
    throw new ConfigError(`Could not parse ${file}: ${(e as Error).message}`);
  }
  return normalize(raw ?? {}, dirname(file));
}

/** Fill in defaults and check every field, so the rest of the code can trust the shape. */
export function normalize(raw: unknown, root: string): Config {
  const r = obj(raw, 'config');
  const product = obj(r.product ?? {}, 'product');
  const brand = obj(r.brand ?? {}, 'brand');
  const sprint = obj(r.sprint ?? {}, 'sprint');
  const limits = obj(r.limits ?? {}, 'limits');
  const model = obj(r.model ?? {}, 'model');
  const output = obj(r.output ?? {}, 'output');

  const audienceRaw = str(r.audience, 'audience') ?? 'business';
  const preset: Audience | null = audienceRaw in AUDIENCES ? (audienceRaw as Audience) : (AUDIENCE_ALIASES[audienceRaw.toLowerCase()] ?? null);
  const audience = preset ? AUDIENCES[preset] : audienceRaw;

  const color = str(brand.color, 'brand.color');
  if (color !== null && !/^#[0-9a-fA-F]{6}$/.test(color)) throw new ConfigError('brand.color must be a hex color like #ea580c.');

  const areas: Record<string, Area> = {};
  for (const [key, value] of Object.entries(obj(r.areas ?? {}, 'areas'))) {
    const a = obj(value, `areas.${key}`);
    areas[key] = {
      icon: str(a.icon, `areas.${key}.icon`) ?? 'other',
      label: str(a.label, `areas.${key}.label`) ?? key,
      ...(str(a.screen, `areas.${key}.screen`) ? { screen: str(a.screen, `areas.${key}.screen`)! } : {}),
    };
  }

  const productPaths = strList(r.productPaths, 'productPaths');
  const ignore = strList(r.ignore, 'ignore');
  const onlyPaths = strList(r.onlyPaths, 'onlyPaths');
  const repos = repoList(r, root, { productPaths, ignore, onlyPaths });
  const shots = screenshots(r.screenshots);
  const themes = int(limits.themes, 'limits.themes', 6, 1, 12);
  // With generated close-ups every theme can get a picture, so none waits on its icon for the limit.
  const generating = shots.source !== 'none' && shots.generate !== null;
  return {
    root,
    repo: repos[0]?.repo ?? repoLocation(str(r.repo, 'repo') ?? '.', root, 'repo'),
    repos,
    product: {
      name: str(product.name, 'product.name') ?? UNNAMED_PRODUCT,
      description: str(product.description, 'product.description') ?? '',
    },
    organization: str(r.organization, 'organization') ?? '',
    audience,
    presenter:
      str(r.presenter, 'presenter') ??
      'The presenter is technical, knows the product and gives a short demo of each theme.',
    language: str(r.language, 'language') ?? 'English',
    goal: str(r.goal, 'goal'),
    brand: {
      color,
      logo: str(brand.logo, 'brand.logo'),
      from: str(brand.from, 'brand.from'),
      theme: themeOf(str(brand.theme, 'brand.theme')),
      fonts: {
        heading: str(obj(brand.fonts ?? {}, 'brand.fonts').heading, 'brand.fonts.heading'),
        body: str(obj(brand.fonts ?? {}, 'brand.fonts').body, 'brand.fonts.body'),
      },
      embedFonts: obj(brand.fonts ?? {}, 'brand.fonts').embed === undefined ? true : bool(obj(brand.fonts ?? {}, 'brand.fonts').embed, 'brand.fonts.embed'),
      fontFiles: Object.fromEntries(Object.entries(obj(brand.fontFiles ?? {}, 'brand.fontFiles')).map(([family, v]) => [family, strList(typeof v === 'string' ? [v] : v, `brand.fontFiles.${family}`)])),
    },
    sprint: { days: int(sprint.days, 'sprint.days', 14, 1, 120), branch: str(sprint.branch, 'sprint.branch') ?? null },
    productPaths,
    ignore,
    onlyPaths,
    n8n: { workflows: strList(obj(r.n8n ?? {}, 'n8n').workflows, 'n8n.workflows') },
    nonProductTypes: r.nonProductTypes === undefined ? ['ci', 'build', 'test', 'docs', 'chore'] : strList(r.nonProductTypes, 'nonProductTypes').map((t) => t.toLowerCase()),
    replace: strMap(r.replace, 'replace'),
    rules: strList(r.rules, 'rules'),
    labels: strMap(r.labels, 'labels'),
    revise: r.revise === undefined ? true : bool(r.revise, 'revise'),
    github: github(r.github),
    issues: issues(r.issues),
    areas,
    screenshots: shots,
    roadmap: r.roadmap === false ? null : (str(r.roadmap, 'roadmap') ?? 'ROADMAP.md'),
    changelog: r.changelog === false ? null : r.changelog === undefined || r.changelog === null || r.changelog === true ? [...CHANGELOG_FILES] : [str(r.changelog, 'changelog')!],
    feedback: r.feedback === false ? null : (str(r.feedback, 'feedback') ?? 'FEEDBACK.md'),
    usage: str(r.usage, 'usage'),
    limits: {
      themes,
      alsoShipped: int(limits.alsoShipped, 'limits.alsoShipped', 12, 0, 30),
      themeScreens: int(limits.themeScreens, 'limits.themeScreens', generating ? themes : 4, 0, 12),
      changedScreens: int(limits.changedScreens, 'limits.changedScreens', 4, 0, 12),
      commits: int(limits.commits, 'limits.commits', 3000, 1, 100000),
    },
    model: modelConfig(model),
    output: {
      dir: str(output.dir, 'output.dir') ?? 'sprint-reviews',
      markdown: output.markdown === undefined ? true : bool(output.markdown, 'output.markdown'),
      pptx: output.pptx === undefined || output.pptx === 'auto' ? 'auto' : bool(output.pptx, 'output.pptx'),
      pptxFonts: pptxFontsOf(output.pptxFonts),
    },
    deck: deckConfig(r.deck, preset),
    slack: r.slack === undefined ? false : bool(r.slack, 'slack'),
  };
}

function pptxFontsOf(value: unknown): 'safe' | 'brand' {
  const v = str(value, 'output.pptxFonts') ?? 'safe';
  if (v !== 'safe' && v !== 'brand') throw new ConfigError(`output.pptxFonts must be safe or brand, not "${v}".`);
  return v;
}

/** The deck settings when there is no config, such as for a review rendered as a library call. */
export function defaultDeck(): DeckConfig {
  return deckConfig(undefined, null);
}

/**
 * The audience sets the defaults: executives get a brief deck with the numbers early and no slide
 * about work they can't see, the team a detailed one. Anything in deck overrides them.
 */
function deckConfig(value: unknown, audience: Audience | null): DeckConfig {
  const d = obj(value ?? {}, 'deck');
  const executives = audience === 'executives';
  const density = str(d.density, 'deck.density') ?? (audience ? AUDIENCE_DENSITY[audience] : 'standard');
  if (!(density in DENSITY)) throw new ConfigError(`deck.density must be ${Object.keys(DENSITY).join(', ')}.`);
  const order = str(d.order, 'deck.order') ?? (executives ? 'numbers-first' : 'story');
  if (order !== 'story' && order !== 'numbers-first') throw new ConfigError('deck.order must be story or numbers-first.');
  const given = obj(d.sections ?? {}, 'deck.sections');
  for (const k of Object.keys(given)) if (!(SECTIONS as readonly string[]).includes(k)) throw new ConfigError(`deck.sections.${k} is not a section: use ${SECTIONS.join(', ')}.`);
  const sections = Object.fromEntries(SECTIONS.map((k) => [k, given[k] === undefined ? !(executives && k === 'hood') : bool(given[k], `deck.sections.${k}`)])) as Record<Section, boolean>;
  const c = obj(d.cover ?? {}, 'deck.cover');
  const cover = { picture: str(c.picture, 'deck.cover.picture') ?? 'none', logo: str(c.logo, 'deck.cover.logo'), title: str(c.title, 'deck.cover.title') };
  return { density: density as Density, sections, order, cover };
}

function themeOf(v: string | null): 'dark' | 'light' {
  if (v === null || v === 'light') return 'light';
  if (v === 'dark') return 'dark';
  throw new ConfigError('brand.theme must be dark or light.');
}

function modelConfig(model: Record<string, unknown>): ModelConfig {
  const provider = (str(model.provider, 'model.provider') ?? 'anthropic') as ProviderName;
  if (!PROVIDERS.includes(provider)) throw new ConfigError(`model.provider must be one of ${PROVIDERS.join(', ')}.`);
  const local = isLocal(provider);
  const name = str(model.name, 'model.name') ?? (provider === 'anthropic' ? 'claude-opus-5-5' : null);
  if (!name) throw new ConfigError(`model.name is required when model.provider is ${provider}: ${provider === 'bedrock' ? 'the Bedrock model or inference profile id' : provider === 'vertex' ? 'the Gemini model, such as gemini-3.8-flash' : local ? 'the model you pulled, such as qwen3:32b' : 'the model your account uses'}.`);
  const fallback = model.fallback === null ? null : (str(model.fallback, 'model.fallback') ?? (provider === 'anthropic' ? 'claude-sonnet-5-5' : null));
  const baseUrl = str(model.baseUrl, 'model.baseUrl');
  if (baseUrl !== null && !/^https?:\/\//.test(baseUrl)) throw new ConfigError('model.baseUrl must start with http:// or https://.');
  // The API key goes along: plain http only to this machine.
  if (baseUrl !== null && baseUrl.startsWith('http://') && !isLoopback(baseUrl)) throw new ConfigError('model.baseUrl must use https:// unless it is on this machine (localhost): the API key is sent with every request.');
  if ((provider === 'anthropic' || provider === 'bedrock' || provider === 'vertex') && baseUrl !== null) throw new ConfigError(`model.baseUrl is not used for ${provider}.${provider === 'vertex' ? ' Set model.project and model.location instead.' : ''}`);
  if (provider === 'azure' && baseUrl === null) throw new ConfigError('model.baseUrl is required for azure: https://<resource>.openai.azure.com/openai/v1');
  const mode = str(model.mode, 'model.mode') ?? (local ? 'json' : 'tools');
  if (mode !== 'tools' && mode !== 'json') throw new ConfigError('model.mode must be tools or json.');
  if ((provider === 'anthropic' || provider === 'bedrock') && mode === 'json') throw new ConfigError(`model.mode json is not used for ${provider}: it always forces the tool.`);
  const region = str(model.region, 'model.region');
  if (region !== null && provider !== 'bedrock') throw new ConfigError(`model.region is only for bedrock.${provider === 'vertex' ? ' Vertex AI uses model.location.' : ''}`);
  const project = str(model.project, 'model.project');
  const location = str(model.location, 'model.location');
  if ((project !== null || location !== null) && provider !== 'vertex') throw new ConfigError(`model.${project !== null ? 'project' : 'location'} is only for vertex.`);
  if (project !== null && !/^[a-z][a-z0-9.:-]*[a-z0-9]$/.test(project)) throw new ConfigError('model.project must be a Google Cloud project id, such as acme-prod.');
  if (location !== null && !VERTEX_LOCATION.test(location)) throw new ConfigError('model.location must be global, eu, us or a region such as europe-west4.');
  let price: ModelConfig['price'] = null;
  if (model.price !== undefined && model.price !== null) {
    const p = obj(model.price, 'model.price');
    if (typeof p.input !== 'number' || typeof p.output !== 'number' || p.input < 0 || p.output < 0) throw new ConfigError('model.price must be { input, output }: US dollars per million tokens, such as { input: 3, output: 15 }.');
    price = { input: p.input, output: p.output };
    for (const k of ['cacheRead', 'cacheWrite'] as const) {
      if (p[k] === undefined || p[k] === null) continue;
      if (typeof p[k] !== 'number' || p[k] < 0) throw new ConfigError(`model.price.${k} must be US dollars per million tokens, such as 0.3.`);
      price[k] = p[k];
    }
  }
  return {
    provider,
    name,
    fallback,
    maxTokens: int(model.maxTokens, 'model.maxTokens', 16000, 1000, 64000),
    baseUrl,
    mode,
    maxInputChars: int(model.maxInputChars, 'model.maxInputChars', local ? 24_000 : 120_000, 4_000, 400_000),
    region,
    project,
    location,
    price,
    cache: model.cache === undefined ? true : bool(model.cache, 'model.cache'),
  };
}

/** localhost, 127.x or ::1: a server on this machine. */
export function isLoopback(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
    return host === 'localhost' || host === '::1' || /^127\./.test(host);
  } catch {
    return false;
  }
}

/** The commented template a new config starts from. */
export function configTemplate(): string {
  return readFileSync(new URL('../assets/config.template.yml', import.meta.url), 'utf8');
}

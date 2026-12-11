export type Device = 'desktop' | 'phone';

export interface Commit {
  hash: string;
  date: string;
  subject: string;
  body: string;
  files: string[];
  /** Whether the commit touched product code (see `productPaths` in the config). */
  product: boolean;
  /** The pull request that brought the commit in, when the GitHub API was reachable. */
  pullRequest?: { number: number; title: string; body: string; branch?: string };
  /** The issues the commit or its pull request closes or mentions, from GitHub, Linear or Jira. */
  issues?: Issue[];
  /** The repository's name, when the review reads several (repos in the config). */
  repo?: string;
}

/** An issue from a tracker: what problem the work solved, in the words of whoever asked. */
export interface Issue {
  tracker: 'github' | 'linear' | 'jira';
  /** How the commits name it: #12 or owner/name#12 on GitHub, ENG-123 on Linear and Jira. */
  key: string;
  title: string;
  /** The description, clipped. Empty after the first commit that names the issue, to keep the log short. */
  body: string;
  labels: string[];
  /** GitHub only: how many people reacted and commented, a hint of how much it was asked for. */
  reactions?: number;
  comments?: number;
}

export interface Screenshot {
  /** The screen's key, from its file name without the device suffix: `customer-page`. */
  key: string;
  device: Device;
  /** PNG bytes. */
  image: Buffer;
}

export interface ChangedScreen {
  /** The label the model and the slide use: "Customer page" or "Customer page (phone)". */
  name: string;
  key: string;
  device: Device;
  before: Buffer;
  after: Buffer;
  /** Where the change is on the pictures, as fractions of their size. */
  focus?: Focus;
}

/** An area of a picture as fractions of its width and height, 0 to 1. */
export interface Focus {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Milestone {
  text: string;
  done: boolean;
  /** From a roadmap written as Now and Next sections instead of a checklist. */
  stage?: 'now' | 'next';
}

/** A milestone the previous review said was next. */
export interface LastTimeItem extends Milestone {
  /** The titles of this sprint's themes that moved it forward. Absent when none did, and in older reviews. */
  moved?: string[];
}

export interface UsageMetric {
  label: string;
  value: number;
  previous?: number;
  /** Earlier sprints, oldest first, for the trend line. */
  history?: number[];
  /** down when less is better (errors, waiting time): the change is colored the other way. */
  better?: 'up' | 'down';
}

export type CheckKind = 'corrected' | 'moved' | 'dropped' | 'warning';

export interface Check {
  kind: CheckKind;
  text: string;
  reason: string;
}

/** What kind of work a line under the hood is, shown as a label in front of it. */
export const HOOD_KINDS = ['security', 'reliability', 'speed', 'maintenance'] as const;
export type HoodKind = (typeof HOOD_KINDS)[number];

export interface HoodItem {
  text: string;
  kind: HoodKind;
}

/** How a theme slide is laid out. auto picks from the content: a screenshot gets split, none gets icon. text: the points alone, no icons. */
export const THEME_LAYOUTS = ['auto', 'split', 'full', 'icon', 'text', 'card'] as const;
export type ThemeLayout = (typeof THEME_LAYOUTS)[number];

export interface WrittenTheme {
  /** The name of the theme as a user would call it: one to three words. Shown above the headline. */
  title: string;
  icon: string;
  /** The label of the screenshot the model chose, or null. */
  screen: string | null;
  /** Where on that screenshot the change is, when the model looked: the slide shows a close-up of it. */
  screenArea?: Focus;
  device: Device;
  value: string | null;
  /** The slide's title: one full sentence that says what a user can do or notices now. */
  effect: string | null;
  points: string[];
  notes: string | null;
  /** The milestone (its place in the roadmap) this theme moves forward; null when it is outside the roadmap. Absent when the roadmap wasn't asked. */
  milestone?: number | null;
  /** The hashes of the product commits its points name: where a close-up script finds the theme's files. Not kept in the review. */
  commits?: string[];
}

export interface WrittenReview {
  /** The sprint in one sentence: the outcome that matters most. */
  headline: string | null;
  summaryNotes: string | null;
  themes: WrittenTheme[];
  underTheHood: HoodItem[];
  /** Every other change a user notices that is not a theme: one short line each, so nothing that shipped is left out. */
  alsoShipped: string[];
  /** Two or three open questions for the audience about specific changes. */
  questions: string[];
  /** What changed per changed screen, by the screen's label. */
  screenCaptions: Record<string, string>;
  /** Roadmap items a user would notice, by their number in the roadmap, in the audience's words. */
  roadmap: { item: number; text: string }[];
  /** Requests from FEEDBACK.md this sprint answered, by number, with what was done. */
  answered: { item: number; text: string }[];
  /** What changes for each group the audience names (marketing, sales, support), two or three lines each. */
  forAudience: AudienceGroup[];
  checks: Check[];
}

/** What the sprint changes for one group of the audience: the group as the audience names it, and two or three short lines. */
export interface AudienceGroup {
  group: string;
  lines: string[];
}

/** A picture as stored in the review: a data URI, so the JSON is self-contained. */
export interface StoredPicture {
  name: string;
  device: Device;
  image: string;
  /** A short muted loop of the same screen (a data URI, mp4 or webm), played instead of the picture. */
  video?: string;
  /** What the picture shows, for people who can't see it: the deck's alt text. */
  about?: string;
}

export interface ReviewTheme extends Omit<WrittenTheme, 'screen' | 'points'> {
  screen: StoredPicture | null;
  /** The screen the theme is about, kept so the picture can be switched between devices later. */
  screenKey: string | null;
  /** Set in the editor or review.json to override the layout the deck picks. */
  layout?: ThemeLayout;
  /** The writer's points as text; the editor or review.json can give a point an icon. */
  points: Point[];
}

/** The deck's own colors a point's icon can take, besides a hex color. */
export const TONES = ['accent', 'good', 'bad'] as const;

/** A point with a small icon above it on the slide: a name from `sprint-review icons`, and a tone (the accent color by default). */
export interface IconPoint {
  text: string;
  icon: string;
  tone?: string;
}

/** A theme's point in a review: text, or text with an icon. */
export type Point = string | IconPoint;

/** A tone is one of the deck's colors or a hex color: nothing else, since it goes into the deck's CSS. */
export function isTone(tone: unknown): tone is string {
  return typeof tone === 'string' && ((TONES as readonly string[]).includes(tone) || /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(tone));
}

/** The words of a point, whether it has an icon or not. */
export function pointText(p: Point): string {
  return typeof p === 'string' ? p : p.text;
}

export interface ReviewScreen {
  name: string;
  device: Device;
  before: string;
  after: string;
  caption: string | null;
  /** What visibly changed between the pictures, as the model saw it: the after picture's alt text. */
  about?: string;
  /** The changed area, framed on the after picture while the rest dims. Remove it to show the pictures plain. */
  focus?: Focus;
}

/** Everything the deck is rendered from. Editing a review means editing this, then rendering again. */
export interface Review {
  version: 1;
  title: string;
  period: string;
  from: string;
  until: string;
  language: string;
  organization: string;
  product: string;
  /** The sprint in one sentence, on its own slide after the cover. */
  headline: string | null;
  /** Speaker notes for the headline slide. */
  summaryNotes: string | null;
  themes: ReviewTheme[];
  underTheHood: HoodItem[];
  /** Every other change a user notices that is not a theme, one short line each. Absent in reviews from before it existed. */
  alsoShipped?: string[];
  /** Asked on the closing slide instead of a bare "Questions". */
  questions: string[];
  /** "You asked, we did": requests from the team's feedback file and what this sprint did about them. */
  answered?: { ask: string; did: string }[];
  /** What changes for each group of the audience, on its own slide after the themes. Absent when the audience names no groups, and in older reviews. */
  forAudience?: AudienceGroup[];
  /** The versions released in the sprint, oldest first, from the changelog and GitHub releases. */
  released?: string[];
  /** What the previous review said was next: whether it is done now, and which themes of this sprint moved it. */
  lastTime?: { until: string; items: LastTimeItem[] };
  /** The cover's picture and the word under its logo, for this deck: overrides deck.cover in the config. */
  cover?: { picture?: string | null; title?: string | null };
  screens: ReviewScreen[];
  milestones: Milestone[];
  usage: UsageMetric[];
  checks: Check[];
}

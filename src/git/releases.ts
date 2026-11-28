import type { RepoHistory } from './history.ts';

/** One released version with its notes, grouped by section ("Features", "Bug Fixes"). */
export interface Release {
  version: string;
  /** YYYY-MM-DD: the date in the changelog, or the day the GitHub release was published. */
  date: string;
  sections: { title: string; entries: string[] }[];
}

/** The changelog files looked for when none is set. */
export const CHANGELOG_FILES = ['CHANGELOG.md', 'CHANGES.md', 'HISTORY.md'];

/** One entry: enough to see how the team said it. */
const ENTRY_CHARS = 240;
/** Entries per release: the first ones are what the team led with. */
const RELEASE_ENTRIES = 25;
/** A GitHub release body is read up to this far. */
const BODY_CHARS = 4000;
/** All release notes together, as the model reads them. */
export const NOTES_CHARS = 6000;

/** The first of the files that exists at a revision, or null. */
export async function findChangelog(history: RepoHistory, revision: string | null, files: string[] | null): Promise<string | null> {
  if (!revision || !files) return null;
  for (const f of files) if ((await history.show(revision, f)) !== null) return f;
  return null;
}

/** The versions of the changelog file at a revision (the end of the range), newest first as written. */
export async function changelogReleases(history: RepoHistory, revision: string | null, files: string[] | null): Promise<Release[]> {
  const file = await findChangelog(history, revision, files);
  const text = file && revision ? (await history.show(revision, file))?.toString('utf8') : null;
  return text ? parseChangelog(text) : [];
}

/**
 * A version heading of a changelog: release-please's `## [1.2.0](link) (2026-11-20)`, Keep a
 * Changelog's `## [1.2.0] - 2026-11-20`, or plain `## 1.2.0 - 2026-11-20` and `## v1.2.0 (2026-11-20)`.
 * A heading without a date (`## [Unreleased]`) is no release.
 */
const VERSION_HEADING = /^#{1,3}\s+\[?v?(\d+\.\d+(?:\.\d+)?(?:-[\w.]+)?)\]?(?:\([^)]*\))?\s*(?:[-–—:]\s*)?\(?(\d{4}-\d{2}-\d{2})\)?/;

/** The released versions of a changelog in Keep a Changelog or release-please style. */
export function parseChangelog(text: string): Release[] {
  const blocks: { version: string; date: string; lines: string[] }[] = [];
  let open = false;
  for (const line of text.split(/\r?\n/)) {
    const v = VERSION_HEADING.exec(line);
    if (v) {
      blocks.push({ version: v[1]!, date: v[2]!, lines: [] });
      open = true;
    } else if (/^#{1,2}\s/.test(line)) {
      // Another heading at version level ends the release: `## [Unreleased]` or a footer.
      open = false;
    } else if (open) blocks.at(-1)!.lines.push(line);
  }
  return blocks.map((b) => ({ version: b.version, date: b.date, sections: parseNotes(b.lines.join('\n')) }));
}

/**
 * The entries of release notes, by section: every list item and every line of text under a
 * `###` heading (or before the first one), with links, commit references and Markdown taken out.
 */
export function parseNotes(text: string): Release['sections'] {
  const sections: Release['sections'] = [];
  const section = (title: string) => (sections.push({ title, entries: [] }), sections.at(-1)!);
  let current: Release['sections'][number] | null = null;
  let count = 0;
  for (const raw of text.slice(0, BODY_CHARS).split(/\r?\n/)) {
    const heading = /^#{1,6}\s+(.+?)\s*#*$/.exec(raw);
    if (heading) {
      current = section(plain(heading[1]!));
      continue;
    }
    if (/^\s*\[[^\]]+\]:\s/.test(raw) || /^\s*(<!--.*-->)?\s*$/.test(raw)) continue;
    const item = /^\s*(?:[-*+]|\d+\.)\s+(.*)$/.exec(raw);
    const text = plain(item ? item[1]! : raw);
    // GitHub's generated notes end with who contributed and a compare link: no change for a user.
    if (!text || count >= RELEASE_ENTRIES || /^full changelog\b/i.test(text) || /^new contributors$/i.test(current?.title ?? '')) continue;
    current ??= section('');
    const last = current.entries.length - 1;
    // A line without a list marker under a list item carries on that item.
    if (!item && last >= 0 && /^\s/.test(raw)) current.entries[last] = clip(`${current.entries[last]} ${text}`);
    else {
      current.entries.push(clip(text));
      count++;
    }
  }
  return sections.filter((s) => s.entries.length);
}

/** Release-note text without links, commit and issue references, or Markdown marks. */
function plain(text: string): string {
  return text
    .replace(/\(\[[0-9a-f]{7,40}\]\([^)]*\)\)/gi, '')
    .replace(/,?\s*closes\s+\[?#\d+\]?(\([^)]*\))?/gi, '')
    .replace(/\(\[?#\d+\]?(\([^)]*\))?\)/g, '')
    .replace(/\s+by @[\w-]+(?:\[bot\])?(?:\s+in\s+\S+)?/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function clip(text: string): string {
  return text.length <= ENTRY_CHARS ? text : `${text.slice(0, ENTRY_CHARS).trimEnd()}…`;
}

/** The releases dated inside the range (both days included), newest first. */
export function inRange(releases: Release[], from: string, until: string): Release[] {
  return releases.filter((r) => r.date >= from && r.date <= until).sort((a, b) => b.date.localeCompare(a.date));
}

/** The changelog's releases, with the GitHub releases it doesn't have: the changelog is the better structured of the two. */
export function merged(changelog: Release[], github: Release[]): Release[] {
  const known = new Set(changelog.map((r) => r.version));
  return [...changelog, ...github.filter((r) => !known.has(r.version))].sort((a, b) => b.date.localeCompare(a.date));
}

/** The released versions in the order they came out. */
export function releasedVersions(releases: Release[]): string[] {
  return [...releases].reverse().map((r) => r.version);
}

/** The release notes as the model reads them: per version its sections and entries, within NOTES_CHARS. */
export function notesText(releases: Release[], max = NOTES_CHARS): string {
  const blocks = releases.map((r) => [`${r.version} (${r.date})`, ...r.sections.flatMap((s) => [...(s.title ? [`${s.title}:`] : []), ...s.entries.map((e) => `- ${e}`)])].join('\n'));
  let out = '';
  for (const block of blocks) {
    const next = out ? `${out}\n\n${block}` : block;
    if (next.length > max) return out || block.slice(0, max);
    out = next;
  }
  return out;
}

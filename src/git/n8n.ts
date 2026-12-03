import type { Commit } from '../types.ts';

/**
 * n8n workflows kept in git as JSON (n8n's source control, or an export). A commit that changes one
 * says little on its own ("Updated 3 workflows"), and the diff is mostly noise: node positions, ids,
 * version ids. This reads the workflow before and after each commit and writes what changed in
 * words: nodes added, removed, renamed or changed, connections, and whether it was turned on. A
 * commit that only moved nodes around (or changed ids) has nothing to tell, and is left out.
 *
 * Only names go to the model: the workflow's, its nodes', their types and the names of the settings
 * that changed. Setting values never do, since they can hold URLs, queries or keys.
 */

/** How the review reads a file just before a commit, and as the commit left it. */
export interface WorkflowFiles {
  show(revision: string, path: string): Promise<Buffer | null> | Buffer | null;
  before(revision: string, path: string): Promise<Buffer | null> | Buffer | null;
}

interface Node {
  id?: string;
  name: string;
  type: string;
  parameters?: Record<string, unknown>;
  credentials?: unknown;
  disabled?: boolean;
}

interface Workflow {
  name: string;
  active: boolean | null;
  nodes: Node[];
  connections: Record<string, Record<string, unknown>>;
  settings: Record<string, unknown>;
  tags: string[];
}

/** Workflow files read per repository: each costs two reads, through the GitHub API two requests. */
export const MAX_WORKFLOW_FILES = 200;
/** What the summaries of one commit add to its description, at most. */
const MAX_CHARS = 1500;
/** Names listed per kind of change; the rest are counted. */
const MAX_NAMES = 8;
const STICKY_NOTE = 'n8n-nodes-base.stickyNote';

/**
 * The commits with a summary of each workflow they changed under one of the folders, added to their
 * description. Commits without a workflow change come back as they were; commits that changed only
 * workflows, and in them only the layout or ids, are left out.
 */
export async function withWorkflowChanges(commits: Commit[], folders: string[], files: WorkflowFiles, max = MAX_WORKFLOW_FILES): Promise<Commit[]> {
  if (!folders.length) return commits;
  let read = 0;
  const out: Commit[] = [];
  for (const c of commits) {
    const lines: string[] = [];
    let layoutOnly = 0;
    for (const path of c.files) {
      if (!isWorkflowPath(path, folders) || read >= max) continue;
      read++;
      const [before, after] = await Promise.all([Promise.resolve(files.before(c.hash, path)).then(parseWorkflow), Promise.resolve(files.show(c.hash, path)).then(parseWorkflow)]);
      const line = describeWorkflowChange(before, after);
      if (line) lines.push(line);
      else if (before && after) layoutOnly++;
    }
    if (c.files.length > 0 && layoutOnly === c.files.length) continue;
    if (!lines.length) {
      out.push(c);
      continue;
    }
    const summary = clip(lines.join('\n'), MAX_CHARS);
    out.push({ ...c, body: c.body ? `${c.body}\n\n${summary}` : summary });
  }
  return out;
}

export function isWorkflowPath(path: string, folders: string[]): boolean {
  return /\.json$/i.test(path) && folders.some((f) => path.startsWith(f));
}

/** A workflow from a file's bytes; null when it is missing, no JSON, or no n8n workflow. */
export function parseWorkflow(bytes: Buffer | string | null): Workflow | null {
  if (bytes === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(bytes.toString());
  } catch {
    return null;
  }
  if (!isObject(raw) || !Array.isArray(raw.nodes) || !isObject(raw.connections)) return null;
  const nodes = raw.nodes.filter((n): n is Node => isObject(n) && typeof n.name === 'string' && typeof n.type === 'string');
  return {
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Untitled',
    active: typeof raw.active === 'boolean' ? raw.active : null,
    nodes,
    connections: raw.connections as Workflow['connections'],
    settings: isObject(raw.settings) ? raw.settings : {},
    tags: Array.isArray(raw.tags) ? raw.tags.map((t) => (typeof t === 'string' ? t : isObject(t) && typeof t.name === 'string' ? t.name : '')).filter(Boolean) : [],
  };
}

/** One line on what changed in a workflow; null when neither side is one, or only the layout or ids changed. */
export function describeWorkflowChange(before: Workflow | null, after: Workflow | null): string | null {
  if (!before && !after) return null;
  if (!before) {
    const steps = after!.nodes.filter((n) => n.type !== STICKY_NOTE);
    return `New n8n workflow ${quote(after!.name)}${after!.active ? ' (turned on)' : ''}: ${steps.length} node${steps.length === 1 ? '' : 's'}, ${list(steps.map(label))}.`;
  }
  if (!after) return `Removed n8n workflow ${quote(before.name)}.`;

  const parts: string[] = [];
  if (before.name !== after.name) parts.push(`renamed from ${quote(before.name)}`);
  if (before.active !== null && after.active !== null && before.active !== after.active) parts.push(after.active ? 'turned on' : 'turned off');

  const was = byKey(before.nodes);
  const now = byKey(after.nodes);
  const added = [...now].filter(([k, n]) => !was.has(k) && n.type !== STICKY_NOTE).map(([, n]) => label(n));
  const removed = [...was].filter(([k, n]) => !now.has(k) && n.type !== STICKY_NOTE).map(([, n]) => label(n));
  const renamed: string[] = [];
  const changed: string[] = [];
  const off: string[] = [];
  const on: string[] = [];
  for (const [k, n] of now) {
    const old = was.get(k);
    if (!old || n.type === STICKY_NOTE) continue;
    if (old.name !== n.name) renamed.push(`${quote(old.name)} to ${quote(n.name)}`);
    if (!!old.disabled !== !!n.disabled) (n.disabled ? off : on).push(quote(n.name));
    const keys = changedKeys(old.parameters ?? {}, n.parameters ?? {});
    if (canonical(old.credentials) !== canonical(n.credentials)) keys.push('credentials');
    if (old.type !== n.type) keys.unshift(`type, now ${typeName(n.type)}`);
    if (keys.length) changed.push(`${quote(n.name)} (${typeName(n.type)}: ${keys.slice(0, MAX_NAMES).join(', ')})`);
  }
  if (added.length) parts.push(`added ${list(added)}`);
  if (removed.length) parts.push(`removed ${list(removed)}`);
  if (renamed.length) parts.push(`renamed ${list(renamed)}`);
  if (changed.length) parts.push(`changed ${list(changed)}`);
  if (off.length) parts.push(`turned off ${list(off)}`);
  if (on.length) parts.push(`turned on ${list(on)}`);

  // Connections between nodes that are in both versions: the rest come with an added or removed node.
  const kept = new Set([...now.keys()].filter((k) => was.has(k)));
  const edgesBefore = edges(before, kept);
  const edgesAfter = edges(after, kept);
  const nameOf = (k: string) => quote((now.get(k) ?? was.get(k))!.name);
  const arrow = (e: string) => e.split('\x00').map(nameOf).join(' → ');
  const connected = [...edgesAfter].filter((e) => !edgesBefore.has(e)).map(arrow);
  const disconnected = [...edgesBefore].filter((e) => !edgesAfter.has(e)).map(arrow);
  if (connected.length) parts.push(`connected ${list(connected)}`);
  if (disconnected.length) parts.push(`disconnected ${list(disconnected)}`);

  const settings = changedKeys(before.settings, after.settings);
  if (settings.length) parts.push(`workflow settings changed: ${list(settings)}`);
  const tagsAdded = after.tags.filter((t) => !before.tags.includes(t));
  const tagsRemoved = before.tags.filter((t) => !after.tags.includes(t));
  if (tagsAdded.length) parts.push(`tagged ${list(tagsAdded.map(quote))}`);
  if (tagsRemoved.length) parts.push(`untagged ${list(tagsRemoved.map(quote))}`);

  return parts.length ? `n8n workflow ${quote(after.name)}: ${parts.join('; ')}.` : null;
}

/** Nodes by id, or by name when an export has no ids. */
function byKey(nodes: Node[]): Map<string, Node> {
  return new Map(nodes.map((n) => [n.id ?? `name:${n.name}`, n]));
}

/** Every connection as "from\0to" by node key, between nodes in `keep`. */
function edges(w: Workflow, keep: Set<string>): Set<string> {
  const keyOf = new Map(w.nodes.map((n) => [n.name, n.id ?? `name:${n.name}`]));
  const out = new Set<string>();
  for (const [from, kinds] of Object.entries(w.connections)) {
    if (!isObject(kinds)) continue;
    for (const outputs of Object.values(kinds)) {
      if (!Array.isArray(outputs)) continue;
      for (const targets of outputs) {
        if (!Array.isArray(targets)) continue;
        for (const t of targets) {
          const a = keyOf.get(from);
          const b = isObject(t) && typeof t.node === 'string' ? keyOf.get(t.node) : undefined;
          if (a && b && keep.has(a) && keep.has(b)) out.add(`${a}\x00${b}`);
        }
      }
    }
  }
  return out;
}

/** The top-level keys whose values differ: names only, never the values. */
function changedKeys(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => canonical(a[k]) !== canonical(b[k])).map(safe);
}

/** JSON with sorted keys, so the same value written in another order counts as the same. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (isObject(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'undefined';
}

/** n8n-nodes-base.httpRequest → HTTP Request; @n8n/n8n-nodes-langchain.lmChatOpenAi → Lm Chat Open AI. */
export function typeName(type: string): string {
  const last = type.split('.').pop() ?? type;
  return safe(
    last
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .split(/[\s_-]+/)
      .filter(Boolean)
      .map((w) => ({ http: 'HTTP', api: 'API', ai: 'AI', ftp: 'FTP', sql: 'SQL', url: 'URL', ssh: 'SSH' })[w.toLowerCase()] ?? w[0]!.toUpperCase() + w.slice(1))
      .join(' '),
  );
}

function label(n: Node): string {
  return `${quote(n.name)} (${typeName(n.type)})`;
}

function list(items: string[]): string {
  if (items.length <= MAX_NAMES) return items.join(', ');
  return `${items.slice(0, MAX_NAMES).join(', ')} and ${items.length - MAX_NAMES} more`;
}

/** A name in quotes, on one line and short: it is text from a file, read as data. */
function quote(name: string): string {
  return `"${safe(name).replace(/"/g, "'")}"`;
}

function safe(text: string): string {
  const one = text.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return one.length <= 60 ? one : `${one.slice(0, 59)}…`;
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Config } from '../config.ts';
import { localDay } from '../git/history.ts';

/**
 * What the model said about a picture, kept in the output folder by the picture's own bytes, so a
 * second run over the same screenshots pays for none of them again. A new picture, model, language
 * or question gets a new key and is asked once more.
 */

export const MEMORY_FILE = 'picture-memory.json';
/** Raise this when a question to the model changes, so old answers are not reused for it. */
const QUESTIONS = 2;
/** The answers kept: the ones used last stay. */
const KEEP = 500;

export type Remembered = Record<string, string | boolean>;

export interface PictureMemory {
  get(key: string): Remembered | undefined;
  set(key: string, answer: Remembered): void;
  /** Writes the file when something was added. Returns a message when it could not. */
  save(): string | null;
}

interface Entry {
  answer: Remembered;
  used: string;
}

/** The key of one question about these pictures, for this model and language. */
export function memoryKey(question: string, config: Config, ...pictures: Buffer[]): string {
  const hash = createHash('sha256').update(`${QUESTIONS}|${question}|${config.model.provider}|${config.model.name}|${config.language}`);
  for (const p of pictures) hash.update('|').update(p);
  return hash.digest('hex').slice(0, 32);
}

/** The memory in the config's output folder. A missing or broken file is an empty memory. */
export function pictureMemory(config: Config, today = localDay()): PictureMemory {
  const file = resolve(config.root, config.output.dir, MEMORY_FILE);
  const entries = read(file);
  let changed = false;
  return {
    get(key) {
      const e = entries[key];
      if (!e) return undefined;
      if (e.used !== today) {
        e.used = today;
        changed = true;
      }
      return e.answer;
    },
    set(key, answer) {
      entries[key] = { answer, used: today };
      changed = true;
    },
    save() {
      if (!changed) return null;
      const kept = Object.entries(entries)
        .sort((a, b) => b[1].used.localeCompare(a[1].used))
        .slice(0, KEEP);
      try {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, JSON.stringify({ version: 1, entries: Object.fromEntries(kept) }, null, 1) + '\n');
        changed = false;
        return null;
      } catch (e) {
        return `Could not save what the model said about the pictures (${(e as Error).message}); the next run asks again.`;
      }
    },
  };
}

/** A memory that keeps nothing: for library users who pass none. */
export const NO_MEMORY: PictureMemory = { get: () => undefined, set: () => {}, save: () => null };

function read(file: string): Record<string, Entry> {
  if (!existsSync(file)) return {};
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as { entries?: unknown };
    if (!raw.entries || typeof raw.entries !== 'object') return {};
    const out: Record<string, Entry> = {};
    for (const [k, v] of Object.entries(raw.entries as Record<string, unknown>)) {
      const e = v as Partial<Entry> | null;
      if (e && typeof e.used === 'string' && e.answer && typeof e.answer === 'object') out[k] = { used: e.used, answer: e.answer };
    }
    return out;
  } catch {
    return {};
  }
}

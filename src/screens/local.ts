import { exec } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { localDay } from '../git/history.ts';
import { CaptureError } from './capture.ts';
import { parseFile } from './screenshots.ts';
import type { LocalShots } from './settings.ts';

/** Long enough for a Playwright run that starts its own server. */
const TIMEOUT_MS = 15 * 60_000;

/**
 * Runs the project's command and keeps the PNG pictures it wrote in the day's folder of the
 * storage, replacing that day's. Only pictures written by this run count: an older file in the
 * output folder is left where it is, never deleted, since the folder is the project's.
 */
export async function takeLocal(local: LocalShots, root: string, day = localDay(), onStep: (m: string) => void = () => {}): Promise<string[]> {
  const started = Date.now() - 1000;
  onStep(`Running ${local.command}`);
  const ran = await runCommand(local.command, root);
  if (!ran.ok) throw new CaptureError(ran.error);
  const output = resolve(root, local.output);
  const fresh = existsSync(output) ? readdirSync(output).filter((f) => parseFile(f) && statSync(join(output, f)).mtimeMs >= started) : [];
  if (!fresh.length) throw new CaptureError(`the command wrote no PNG files in ${local.output}: name them like rates-desktop.png.`);
  const folder = resolve(root, local.dir, day);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  return fresh.sort().map((f) => {
    copyFileSync(join(output, f), join(folder, f));
    return join(folder, f);
  });
}

/** What a command printed, and one line on why it failed when it did. */
export type CommandResult = { ok: true; output: string } | { ok: false; output: string; error: string };

/** Runs a project's command from its root. A failure is an answer, not an exception: its output says what went wrong. */
export function runCommand(command: string, cwd: string): Promise<CommandResult> {
  return new Promise((done) => {
    exec(command, { cwd, timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 }, (error, out, err) => {
      const output = `${out}${err ? `\n${err}` : ''}`.trim();
      if (!error) return done({ ok: true, output });
      const last = err.trim().split('\n').slice(-3).join(' ').slice(0, 300);
      done({ ok: false, output, error: `${command} ${error.killed ? 'took longer than 15 minutes' : `exited with ${error.code ?? 'an error'}`}${last ? `: ${last}` : ''}` });
    });
  });
}

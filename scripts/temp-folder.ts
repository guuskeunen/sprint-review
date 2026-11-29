// Gives this process one temp folder of its own and deletes it when the process ends, so tests
// and benchmark runs never leave their repositories and decks behind (they filled a disk once).
// Load it first: `node --import ./scripts/temp-folder.ts …`, or import it at the top of a script.
// os.tmpdir() reads TMPDIR on every call, so everything that makes a temp folder lands inside.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const own = mkdtempSync(join(tmpdir(), 'sprint-review-run-'));
process.env.TMPDIR = own;
process.on('exit', () => rmSync(own, { recursive: true, force: true }));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit(130));

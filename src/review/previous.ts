import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Config } from '../config.ts';
import type { Milestone, Review, WrittenTheme } from '../types.ts';
import { validReview } from './review.ts';

/** What the previous review said was next: its first open milestones. */
const PROMISES = 3;

/** The review before this one: the newest dated folder in the output folder that ends before `until`. */
export function previousReview(config: Config, until: string): Review | null {
  const base = resolve(config.root, config.output.dir);
  if (!existsSync(base)) return null;
  const days = readdirSync(base).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d < until).sort().reverse();
  for (const day of days) {
    const file = join(base, day, 'review.json');
    if (!existsSync(file)) continue;
    try {
      return validReview(JSON.parse(readFileSync(file, 'utf8')));
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * "Last sprint we said": the milestones the previous review showed as next, whether the roadmap
 * marks them done now, and which of this sprint's themes moved them. A milestone takes several
 * sprints, so progress counts, not only done. Only from the team's own roadmap, never from the model.
 * `themes` carry their milestone as a place in `now`.
 */
export function lastTime(previous: Review | null, now: Milestone[], themes: Pick<WrittenTheme, 'title' | 'milestone'>[]): Review['lastTime'] {
  if (!previous) return undefined;
  // Only a checklist says what is done; a Now / Next roadmap just drops what's finished.
  const said = previous.milestones.filter((m) => !m.done && !m.stage).slice(0, PROMISES);
  if (!said.length) return undefined;
  const key = (text: string) => text.trim().toLowerCase();
  const items = said.map((m) => {
    const at = now.findIndex((n) => key(n.text) === key(m.text));
    const moved = at === -1 ? [] : themes.filter((th) => th.milestone === at).map((th) => th.title);
    return { text: m.text, done: at !== -1 && now[at]!.done, ...(moved.length ? { moved } : {}) };
  });
  return { until: previous.until, items };
}

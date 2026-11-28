import { ConfigError, int, obj, strList } from '../config-fields.ts';

/** The issues part of the config: which trackers issues are read from. */

/** A tracker found by its keys (ENG-123): off, or on for every key or only keys with these prefixes. */
export interface TrackerConfig {
  on: boolean;
  /** Key prefixes to look up, such as ENG or SHOP. Empty: every key that looks like one. */
  prefixes: string[];
}

export interface IssuesConfig {
  /** Issues on GitHub (Fixes #12): auto reads them when GITHUB_TOKEN or GH_TOKEN is set. */
  github: 'auto' | 'on' | 'off';
  /** Linear, with LINEAR_API_KEY. Off by default. */
  linear: TrackerConfig;
  /** Jira Cloud, with JIRA_BASE_URL, JIRA_EMAIL and JIRA_API_TOKEN. Off by default. */
  jira: TrackerConfig;
  /** The most issues read in one run, over all trackers. */
  max: number;
}

const TRACKER_OFF: TrackerConfig = { on: false, prefixes: [] };

export function issues(value: unknown): IssuesConfig {
  if (value === false) return { github: 'off', linear: TRACKER_OFF, jira: TRACKER_OFF, max: 30 };
  const i = obj(value ?? {}, 'issues');
  const gh = i.github;
  const githubSetting = gh === undefined || gh === 'auto' ? 'auto' : gh === true ? 'on' : gh === false ? 'off' : null;
  if (githubSetting === null) throw new ConfigError('issues.github must be auto, true or false.');
  return { github: githubSetting, linear: tracker(i.linear, 'issues.linear'), jira: tracker(i.jira, 'issues.jira'), max: int(i.max, 'issues.max', 30, 0, 100) };
}

/** true, false, or a list of key prefixes: [ENG, SHOP]. */
function tracker(value: unknown, at: string): TrackerConfig {
  if (value === undefined || value === null || value === false) return TRACKER_OFF;
  if (value === true) return { on: true, prefixes: [] };
  const prefixes = Array.isArray(value) ? strList(value, at).map((p) => p.toUpperCase()) : null;
  if (!prefixes?.length || prefixes.some((p) => !/^[A-Z][A-Z0-9]{0,9}$/.test(p))) throw new ConfigError(`${at} must be true, false or a list of key prefixes such as [ENG, SHOP].`);
  return { on: true, prefixes };
}

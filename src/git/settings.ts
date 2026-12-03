import { basename, resolve } from 'node:path';
import { ConfigError, obj, str, strList } from '../config-fields.ts';
import { githubUrl } from './remote.ts';

/** The repository part of the config: which repositories are read, and what is asked of GitHub. */

/** One repository of a review over several. */
export interface RepoConfig {
  /** A folder (resolved) or a GitHub URL, as for repo. */
  repo: string;
  /** What the commit log calls it: [Backend]. Default: the folder's or the repository's name. */
  name: string;
  /** Its own productPaths, ignore and onlyPaths; the top-level ones when not set. */
  productPaths: string[];
  ignore: string[];
  onlyPaths: string[];
}

/** Pull request text and releases from the GitHub API, and the repository they come from. */
export interface GithubConfig {
  pullRequests: 'auto' | 'on' | 'off';
  releases: 'auto' | 'on' | 'off';
  repo: string | null;
}

/** A GitHub URL as https://github.com/owner/name, else a folder resolved against the config's folder. */
export function repoLocation(value: string, root: string, at: string): string {
  const url = githubUrl(value);
  if (url) return url;
  if (/^[a-z][\w+.-]*:\/\/|^git@/i.test(value)) throw new ConfigError(`${at} must be a folder or a GitHub URL like https://github.com/owner/name, not ${value}. For another host, clone the repository and give its folder.`);
  return resolve(root, value);
}

/** repos: a list of { repo, name, productPaths, ignore, onlyPaths }, used instead of repo. */
export function repoList(r: Record<string, unknown>, root: string, defaults: Pick<RepoConfig, 'productPaths' | 'ignore' | 'onlyPaths'>): RepoConfig[] {
  if (r.repos === undefined || r.repos === null) return [];
  if (r.repo !== undefined && r.repo !== null) throw new ConfigError('Set repo or repos, not both: with several repositories, list each one under repos.');
  if (!Array.isArray(r.repos) || r.repos.length === 0) throw new ConfigError('repos must be a list of repositories, such as - repo: ../backend');
  const list = r.repos.map((value: unknown, i: number): RepoConfig => {
    const at = `repos[${i}]`;
    const e = obj(typeof value === 'string' ? { repo: value } : value, at);
    const given = str(e.repo, `${at}.repo`);
    if (!given) throw new ConfigError(`${at}.repo is required: a folder or a GitHub URL.`);
    const repo = repoLocation(given, root, `${at}.repo`);
    return {
      repo,
      name: str(e.name, `${at}.name`) ?? basename(repo),
      productPaths: e.productPaths === undefined ? defaults.productPaths : strList(e.productPaths, `${at}.productPaths`),
      ignore: e.ignore === undefined ? defaults.ignore : strList(e.ignore, `${at}.ignore`),
      onlyPaths: e.onlyPaths === undefined ? defaults.onlyPaths : strList(e.onlyPaths, `${at}.onlyPaths`),
    };
  });
  const names = list.map((x) => x.name.toLowerCase());
  const twice = list.find((x, i) => names.indexOf(x.name.toLowerCase()) !== i);
  if (twice) throw new ConfigError(`Two repos are called "${twice.name}": give each a name of its own.`);
  return list;
}

export function github(value: unknown): GithubConfig {
  if (value === undefined || value === null) return { pullRequests: 'auto', releases: 'auto', repo: null };
  const g = obj(value, 'github');
  const repo = str(g.repo, 'github.repo');
  if (repo !== null && !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new ConfigError('github.repo must look like owner/name.');
  return { pullRequests: autoOnOff(g.pullRequests, 'github.pullRequests'), releases: autoOnOff(g.releases, 'github.releases'), repo };
}

export function autoOnOff(v: unknown, name: string): 'auto' | 'on' | 'off' {
  const out = v === undefined || v === 'auto' ? 'auto' : v === true ? 'on' : v === false ? 'off' : null;
  if (out === null) throw new ConfigError(`${name} must be auto, true or false.`);
  return out;
}

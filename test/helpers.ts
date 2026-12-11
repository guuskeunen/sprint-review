import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ModelClient, ModelRequest, ModelAnswer } from '../src/ai/model.ts';
import type { Review } from '../src/types.ts';

const SCREENS = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'screens');
const SHOTS = 'e2e/__screenshots__';

/** A git repo for a fictional bike-shop app, Spoke, with one sprint of work from 3 to 16 November 2026. */
export function demoRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-review-demo-'));
  const git = (args: string[], date?: string) =>
    execFileSync('git', args, {
      cwd: dir,
      stdio: 'pipe',
      env: { ...process.env, GIT_AUTHOR_NAME: 'Demo', GIT_AUTHOR_EMAIL: 'demo@example.test', GIT_COMMITTER_NAME: 'Demo', GIT_COMMITTER_EMAIL: 'demo@example.test', ...(date ? { GIT_AUTHOR_DATE: `${date}T10:00:00Z`, GIT_COMMITTER_DATE: `${date}T10:00:00Z` } : {}) },
    }).toString();
  const file = (path: string, content: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  };
  const shot = (name: string, which: 'before' | 'after') => {
    mkdirSync(join(dir, SHOTS), { recursive: true });
    copyFileSync(join(SCREENS, `${name}.${which}.png`), join(dir, SHOTS, `${name}.png`));
  };
  const commit = (date: string, message: string) => {
    git(['add', '-A']);
    git(['commit', '-q', '-m', message], date);
  };

  git(['init', '-q', '-b', 'main']);
  file('src/app.ts', 'export const app = 1;\n');
  file('ROADMAP.md', '# Roadmap\n\n- [x] Book a repair online\n- [x] Workshop planner per branch\n- [ ] One customer page for online store, register and workshop\n- [ ] Read repair tickets from a photo\n- [ ] Text message when the bike is ready\n- [ ] Reorder parts automatically\n');
  for (const s of ['customer-page-desktop', 'customer-page-phone', 'repairs-phone', 'planner-desktop']) shot(s, 'before');
  commit('2026-10-20', 'feat: first version of Spoke');

  file('src/customers/timeline.ts', 'export const timeline = [];\n');
  shot('customer-page-desktop', 'after');
  shot('customer-page-phone', 'after');
  commit('2026-11-04', 'feat(customers): merge online store, register and workshop history into one timeline\n\nEach line shows where it came from.\n\nCo-Authored-By: Someone <x@example.test>');
  file('src/bikes/card.ts', 'export const card = 1;\n');
  commit('2026-11-05', 'feat(bikes): per-bike service card with the next due date');
  file('src/tickets/ocr.ts', 'export const ocr = 1;\n');
  commit('2026-11-06', 'feat(tickets): read handwritten repair tickets from a photo (#42)');
  file('src/planner/counts.ts', 'export const counts = 1;\n');
  shot('planner-desktop', 'after');
  commit('2026-11-09', 'refactor(planner): optimize status count queries and add progress bar');
  file('src/dedupe.ts', 'export const dedupe = 1;\n');
  commit('2026-11-10', 'fix(dedupe): exclude merged customers from duplicate alerts');
  file('src/ui/badge.ts', 'export const badge = 1;\n');
  shot('repairs-phone', 'after');
  commit('2026-11-11', 'style(ui): unify source badge colors, tables scroll sideways on phones');
  file('package-lock.json', '{}\n');
  commit('2026-11-12', 'chore(deps): bump vite to 5.4.11');
  file('.github/workflows/ci.yml', 'name: ci\n');
  commit('2026-11-13', 'ci: cache playwright browsers');
  file('ROADMAP.md', '# Roadmap\n\n- [x] Book a repair online\n- [x] Workshop planner per branch\n- [x] One customer page for online store, register and workshop\n- [x] Read repair tickets from a photo\n- [ ] Text message when the bike is ready\n- [ ] Reorder parts automatically\n');
  commit('2026-11-14', 'docs: update roadmap');
  return dir;
}

/** A second repository for a review over several: the bike shop's API, with three commits in the sprint and one before it. */
export function backendRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-review-backend-'));
  const git = (args: string[], date?: string) =>
    execFileSync('git', args, { cwd: dir, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 'Api', GIT_AUTHOR_EMAIL: 'api@example.test', GIT_COMMITTER_NAME: 'Api', GIT_COMMITTER_EMAIL: 'api@example.test', ...(date ? { GIT_AUTHOR_DATE: `${date}T09:00:00Z`, GIT_COMMITTER_DATE: `${date}T09:00:00Z` } : {}) } });
  git(['init', '-q', '-b', 'main']);
  for (const [date, file, message] of [
    ['2026-10-01', 'api/server.ts', 'feat: first version of the API'],
    ['2026-11-05', 'api/sms.ts', 'feat(sms): send a text message when a repair is done'],
    ['2026-11-10', 'api/stock.ts', 'feat(stock): parts stock per branch'],
    ['2026-11-12', 'docs/api.md', 'docs: describe the stock endpoint'],
  ] as const) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), `// ${message}\n`);
    git(['add', '-A']);
    git(['commit', '-q', '-m', message], date);
  }
  return dir;
}

/** An n8n workflow as n8n's source control writes it: nodes with ids and positions, connections by node name. */
export function n8nWorkflow(name: string, nodes: { id?: string; name: string; type: string; parameters?: Record<string, unknown>; position?: number[]; disabled?: boolean }[], links: [string, string][], extra: Record<string, unknown> = {}): string {
  const connections: Record<string, { main: { node: string; type: string; index: number }[][] }> = {};
  for (const [from, to] of links) (connections[from] ??= { main: [[]] }).main[0]!.push({ node: to, type: 'main', index: 0 });
  return `${JSON.stringify({ id: 'wf1', name, active: false, versionId: 'v1', nodes: nodes.map((n) => ({ parameters: {}, typeVersion: 1, position: [0, 0], ...n })), connections, settings: { executionOrder: 'v1' }, tags: [], ...extra }, null, 2)}\n`;
}

/**
 * A repository of n8n workflows next to some app code, with a sprint from 3 to 16 November 2026
 * whose commits say as little as n8n's own source control does.
 */
export function n8nRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sprint-review-n8n-'));
  const git = (args: string[], date?: string) =>
    execFileSync('git', args, { cwd: dir, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 'n8n', GIT_AUTHOR_EMAIL: 'n8n@example.test', GIT_COMMITTER_NAME: 'n8n', GIT_COMMITTER_EMAIL: 'n8n@example.test', ...(date ? { GIT_AUTHOR_DATE: `${date}T09:00:00Z`, GIT_COMMITTER_DATE: `${date}T09:00:00Z` } : {}) } });
  const commit = (date: string, message: string, files: Record<string, string | null>) => {
    for (const [path, content] of Object.entries(files)) {
      if (content === null) rmSync(join(dir, path));
      else {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), content);
      }
    }
    git(['add', '-A']);
    git(['commit', '-q', '-m', message], date);
  };
  const schedule = { id: 'n1', name: 'Every day', type: 'n8n-nodes-base.scheduleTrigger', parameters: { rule: { interval: [{ field: 'days' }] } } };
  const fetchInvoices = { id: 'n2', name: 'Fetch invoices', type: 'n8n-nodes-base.httpRequest', parameters: { url: 'https://erp.example.test/api/invoices?key=SECRET-KEY-123' } };
  const save = { id: 'n3', name: 'Save to sheet', type: 'n8n-nodes-base.googleSheets', parameters: { operation: 'append' } };

  git(['init', '-q', '-b', 'main']);
  commit('2026-10-20', 'Initial workflows', {
    'src/app.ts': 'export const app = 1;\n',
    'workflows/invoice-sync.json': n8nWorkflow('Invoice sync', [schedule, fetchInvoices, save], [['Every day', 'Fetch invoices'], ['Fetch invoices', 'Save to sheet']]),
  });
  commit('2026-11-04', 'Updated 2 workflows', {
    'workflows/invoice-sync.json': n8nWorkflow(
      'Invoice sync',
      [{ ...schedule, name: 'Every hour', parameters: { rule: { interval: [{ field: 'hours' }] } } }, fetchInvoices, save, { id: 'n4', name: 'Notify finance', type: 'n8n-nodes-base.slack', parameters: { channel: '#finance' } }],
      [['Every hour', 'Fetch invoices'], ['Fetch invoices', 'Save to sheet'], ['Save to sheet', 'Notify finance']],
      { active: true },
    ),
    'workflows/lead-intake.json': n8nWorkflow('Lead intake', [{ id: 'l1', name: 'Form submitted', type: 'n8n-nodes-base.formTrigger' }, { id: 'l2', name: 'Create contact', type: 'n8n-nodes-base.hubspot' }], [['Form submitted', 'Create contact']]),
  });
  commit('2026-11-06', 'feat(web): a new start page', { 'src/start.ts': 'export const start = 1;\n' });
  commit('2026-11-08', 'Updated 1 workflow', {
    'workflows/invoice-sync.json': n8nWorkflow(
      'Invoice sync',
      [{ ...schedule, name: 'Every hour', parameters: { rule: { interval: [{ field: 'hours' }] } }, position: [200, 100] }, fetchInvoices, save, { id: 'n4', name: 'Notify finance', type: 'n8n-nodes-base.slack', parameters: { channel: '#finance' } }],
      [['Every hour', 'Fetch invoices'], ['Fetch invoices', 'Save to sheet'], ['Save to sheet', 'Notify finance']],
      { active: true, versionId: 'v2' },
    ),
  });
  commit('2026-11-10', 'Deleted 1 workflow', { 'workflows/lead-intake.json': null });
  return dir;
}

interface FakeOptions {
  failReader?: boolean;
  revision?: string;
  misfit?: string;
  unchanged?: string;
  area?: { theme: string; box: { x: number; y: number; w: number; h: number } };
  changeArea?: { screen: string; box: { x: number; y: number; w: number; h: number } };
  thin?: number;
  /** The close-up scripts' answers in turn; past the list, a script that closes up its screen key. */
  scripts?: (string | null)[];
  /** The page each close-up starts on, by screen key, before any script is written; none by default. */
  pages?: Record<string, string>;
}

/** A model that answers like a good writer, using the real hashes from the commit log it is sent. */
export class FakeModel implements ModelClient {
  requests: ModelRequest[] = [];
  private readonly options: FakeOptions;
  private writes = 0;

  /**
   * revision: what the writer answers when asked to rewrite a flagged line. Without it the rewrite call fails, as a model outage would.
   * misfit: the theme whose picked picture the model, looking at it, says does not fit.
   * area: the theme whose fitting picture the model finds the change on, in that box.
   * unchanged: the changed screen whose before and after the model, comparing them, says differ only in data.
   * changeArea: the changed screen whose change the model finds in that box on its after picture.
   * thin: how many of the writer's first answers are thin: one theme, nothing else shipped, nothing under the hood.
   * scripts: the close-up scripts it writes in turn (null: none); past the list, one that closes up its screen key.
   * pages: the page it names for each close-up's screen key, before the scripts are written.
   */
  constructor(options: FakeOptions = {}) {
    this.options = options;
  }

  async ask(request: ModelRequest): Promise<ModelAnswer> {
    this.requests.push(request);
    const usage = { input: 1000, output: 500 };
    if (request.tool.name === 'reading_report') {
      if (this.options.failReader) throw new Error('reader down');
      return { model: 'fake', usage, toolInput: { complaints: [{ text: 'Status counts load with less work', kind: 'unclear', why: 'What is a status count?' }] } };
    }
    if (request.tool.name === 'picture_description') {
      const name = /"([^"]+)"/.exec(request.messages[0] ?? '')?.[1] ?? '?';
      return { model: 'fake', usage, toolInput: { shows: `The ${name.toLowerCase()} as it looks now` } };
    }
    if (request.tool.name === 'screen_change') {
      const name = /"([^"]+)"/.exec(request.messages[0] ?? '')?.[1] ?? '?';
      const area = this.options.changeArea?.screen === name ? { area: this.options.changeArea.box } : {};
      return { model: 'fake', usage, toolInput: name === this.options.unchanged ? { visible: false, what: '' } : { visible: true, what: `The ${name.toLowerCase()} got a new panel`, ...area } };
    }
    if (request.tool.name === 'picture_fit') {
      const misfit = this.options.misfit !== undefined && (request.messages[0] ?? '').includes(`Theme: ${this.options.misfit}`);
      const area = this.options.area && (request.messages[0] ?? '').includes(`Theme: ${this.options.area.theme}`) ? this.options.area.box : { x: 0, y: 0, w: 1, h: 1 };
      return { model: 'fake', usage, toolInput: { fits: !misfit, why: misfit ? 'It shows a list of repairs, not the colors.' : '', area } };
    }
    if (request.tool.name === 'close_up_pages') {
      return { model: 'fake', usage, toolInput: { pages: Object.entries(this.options.pages ?? {}).map(([key, path]) => ({ key, path })) } };
    }
    if (request.tool.name === 'close_up_script') {
      const key = /screen key "([^"]+)"/.exec(request.messages.join('\n'))?.[1] ?? '?';
      const given = this.options.scripts?.shift();
      const script = given === undefined ? `import { test, closeUp } from '../kit';\ntest('${key}', async ({ page }) => closeUp(page, '${key}', page.getByRole('main')));\n` : given;
      return { model: 'fake', usage, toolInput: script === null ? {} : { script } };
    }
    if (request.tool.name === 'revisions') {
      if (!this.options.revision) throw new Error('no revision');
      return { model: 'fake', usage, toolInput: { revisions: [{ original: 'Status counts load with less work', revised: this.options.revision }] } };
    }
    const log = request.messages[0] ?? '';
    const h = (word: string) => new RegExp(`^([0-9a-f]{7,}) \\S+ [^\\n]*${word}`, 'm').exec(log)?.[1] ?? 'deadbee';
    const screenEnum = ((request.tool.input_schema as any).properties.themes.items.properties.screen.enum as string[]) ?? [];
    const pick = (label: string) => (screenEnum.includes(label) ? label : 'none');
    // Lines per group of the audience only when the writer is asked for them (an audience that names its groups).
    const asked = (request.tool.input_schema as any).properties.for_audience ? { for_audience: this.forAudience(h) } : {};
    const answer = { ...this.full(h, pick), ...asked };
    if (this.writes++ < (this.options.thin ?? 0)) return { model: 'fake', usage, toolInput: { ...answer, themes: answer.themes.slice(0, 1), also_shipped: [], under_the_hood: [] } };
    return { model: 'fake', usage, toolInput: answer };
  }

  /** What changes for the groups of the business audience. */
  private forAudience(h: (word: string) => string) {
    return [
      { group: 'sales', lines: [{ text: 'Sales can show a customer every repair on one page', commits: [h('timeline')] }] },
      { group: 'support', lines: [{ text: 'Support sees which bike a customer means without asking', commits: [h('card')] }, { text: 'Support reads a paper ticket from a photo', commits: [h('tickets')] }] },
    ];
  }

  /** The writer's whole answer. */
  private full(h: (word: string) => string, pick: (label: string) => string) {
    return {
      headline: { text: 'The front desk sees a whole customer on one page', commits: [h('timeline')] },
      questions: ['Which repairs would you still type in by hand?', 'What is missing on the customer page?', 'Is this amazing!'],
      summary_notes: 'Open with the customer page: it is what the front desk asked for most.',
      themes: [
        {
          title: 'Customer profile',
          icon: 'users',
          screen: pick('Customer page (desktop)'),
          value: 'quality',
          effect: 'Front desk staff see everything a customer bought or had repaired on one page.',
          points: [
            { text: 'Purchases, repairs and services sit in one list with their source', commits: [h('timeline')] },
            { text: 'Every bike has its own card with the next service', commits: [h('card')] },
            { text: 'Caches playwright browsers in CI', commits: [h('playwright')] },
          ],
          notes: 'Open the customer page for Sarah Mitchell and point at the source labels.',
        },
        {
          title: 'Repair ticket scanning',
          icon: 'clipboard-list',
          screen: 'none',
          value: 'less_manual_work',
          effect: 'A photo of a handwritten repair ticket becomes a repair, with no retyping.',
          points: [
            { text: 'Fields that are hard to read are flagged (#42)', commits: [h('tickets')] },
            { text: 'This is amazing!', commits: [h('tickets')] },
          ],
          notes: 'Show a photo of a ticket, then the repair it became.',
        },
        {
          title: 'Workshop planner',
          icon: 'calendar',
          screen: pick('Workshop planner (desktop)'),
          value: 'faster',
          effect: 'The planner shows at a glance how many jobs are done and where work is stuck.',
          points: [
            { text: 'A bar shows how much of today is done', commits: [h('planner')] },
            { text: 'Status counts load with less work', commits: [h('planner')] },
          ],
          notes: 'Open the planner and point at the progress bar.',
        },
        {
          title: 'Duplicate customers',
          icon: 'copy',
          screen: 'none',
          value: 'less_risk',
          effect: 'Merged customers stop coming back as duplicates.',
          points: [{ text: 'A merged customer no longer shows up in duplicate alerts', commits: [h('dedupe')] }],
          notes: 'Show the compare screen after a merge.',
        },
        {
          title: 'Look and feel',
          icon: 'palette',
          screen: pick('Repairs (phone)'),
          value: 'quality',
          effect: 'Labels look the same everywhere, and tables work on a phone.',
          points: [
            { text: 'Each source has a fixed color', commits: [h('badge')] },
            { text: 'Tables on a phone scroll sideways', commits: [h('badge')] },
          ],
          notes: 'Open the repairs list on a phone and scroll the table.',
        },
        { title: 'A theme without points', icon: 'other', screen: 'none', value: 'insight', effect: 'x', points: [{ text: 'Invented', commits: ['0000000'] }], notes: '' },
      ],
      also_shipped: [
        { text: 'Source labels show on the phone too', commits: [h('badge')] },
        { text: 'Lines nobody can trace', commits: ['0000000'] },
      ],
      under_the_hood: [{ text: 'Vite is up to date', commits: [h('vite')], kind: 'maintenance' }],
      screen_changes: [
        { screen: 'Customer page', text: 'Look at the source label on each line and the bike cards on the right.', commits: [h('timeline')] },
        { screen: 'Workshop planner', text: 'Look at the progress bar and the counts per status.', commits: [h('planner')] },
        { screen: 'Repairs (phone)', text: 'The table now scrolls sideways instead of squeezing its columns.', commits: [h('badge')] },
      ],
    };
  }
}

/** A complete review to render, edit and check (test/fixtures/sample-review.json, once the demo deck's content). */
export const sample = (): Review => JSON.parse(readFileSync(new URL('./fixtures/sample-review.json', import.meta.url), 'utf8')) as Review;

/** A request the fake GitHub API answered: its URL and whether it carried a token. */
export interface GitHubCall {
  url: string;
  token: string | null;
  accept: string;
}

/**
 * A fake GitHub REST API (fetch) that answers from a local git repository, the way GitHub would
 * for owner/name: commits (with since, until, sha, path and pages), one commit with its files (and
 * a patch, which must never be kept), refs as hashes, compare, contents and pull requests (none).
 */
export function fakeGitHub(dir: string, repo = 'acme/spoke'): { fetch: typeof fetch; calls: GitHubCall[] } {
  const calls: GitHubCall[] = [];
  const git = (args: string[]) => {
    try {
      return execFileSync('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
    } catch {
      return null;
    }
  };
  const text = (args: string[]) => git(args)?.toString('utf8') ?? null;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const notFound = () => json({ message: 'Not Found' }, 404);
  const commitsOf = (args: string[]) =>
    (text(['log', '--format=%H%x1f%P%x1f%aI%x1f%cI%x1f%B%x1e', ...args]) ?? '')
      .split('\x1e')
      .map((r) => r.replace(/^\n/, ''))
      .filter(Boolean)
      .map((r) => {
        const [sha = '', parents = '', authored = '', committed = '', message = ''] = r.split('\x1f');
        return { sha, parents: parents.split(' ').filter(Boolean).map((p) => ({ sha: p })), commit: { message: message.trim(), author: { date: authored }, committer: { date: committed } } };
      });
  const paged = <T,>(list: T[], q: URLSearchParams) => {
    const per = Number(q.get('per_page') ?? 30);
    const page = Number(q.get('page') ?? 1);
    return list.slice((page - 1) * per, page * per);
  };
  const answer = (path: string, q: URLSearchParams, accept: string): Response => {
    if (path === '') return json({ full_name: repo });
    if (path === '/commits') {
      const args = [...(q.get('since') ? [`--since=${q.get('since')}`] : []), ...(q.get('until') ? [`--until=${q.get('until')}`] : []), q.get('sha') ?? 'HEAD', ...(q.get('path') ? ['--', q.get('path')!] : [])];
      return json(paged(commitsOf(args), q));
    }
    let m = /^\/commits\/([^/]+)\/pulls$/.exec(path);
    if (m) return json([]);
    m = /^\/commits\/([^/]+)$/.exec(path);
    if (m) {
      const sha = text(['rev-parse', '--verify', '--quiet', `${decodeURIComponent(m[1]!)}^{commit}`])?.trim();
      if (!sha) return json({ message: 'No commit found' }, 422);
      if (accept === 'application/vnd.github.sha') return new Response(sha);
      const files = (text(['show', '--name-only', '--format=', sha]) ?? '').split('\n').filter(Boolean);
      return json({ ...commitsOf(['-1', sha])[0], files: files.map((filename) => ({ filename, patch: '@@ -1 +1 @@ secret code' })) });
    }
    m = /^\/compare\/(.+)\.\.\.(.+)$/.exec(path);
    if (m) {
      const [from, to] = [decodeURIComponent(m[1]!), decodeURIComponent(m[2]!)];
      if (!text(['rev-parse', '--verify', '--quiet', from]) || !text(['rev-parse', '--verify', '--quiet', to])) return notFound();
      const all = commitsOf(['--reverse', `${from}..${to}`]);
      const files = (text(['diff', '--name-only', `${from}...${to}`]) ?? '').split('\n').filter(Boolean);
      return json({ total_commits: all.length, commits: paged(all, q), files: files.map((filename) => ({ filename, patch: 'secret code' })) });
    }
    m = /^\/contents\/(.*)$/.exec(path);
    if (m) {
      const file = decodeURIComponent(m[1]!);
      const ref = q.get('ref') ?? 'HEAD';
      if (accept === 'application/vnd.github.raw+json') {
        const data = git(['show', `${ref}:${file}`]);
        return data ? new Response(new Uint8Array(data)) : notFound();
      }
      const listing = text(['ls-tree', ref, `${file}/`]);
      if (!listing) return notFound();
      return json(listing.split('\n').filter(Boolean).map((l) => {
        const [meta = '', p = ''] = l.split('\t');
        return { type: meta.split(' ')[1] === 'tree' ? 'dir' : 'file', path: p };
      }));
    }
    return notFound();
  };
  const fake = (async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url: url.toString(), token: headers.authorization ?? null, accept: headers.accept ?? '' });
    const prefix = `/repos/${repo}`;
    if (url.hostname !== 'api.github.com' || !url.pathname.startsWith(prefix)) return notFound();
    return answer(url.pathname.slice(prefix.length), url.searchParams, headers.accept ?? '');
  }) as unknown as typeof fetch;
  return { fetch: fake, calls };
}

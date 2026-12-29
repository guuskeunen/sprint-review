# Configuration reference

sprint-review works without a config. A config file makes the deck fit your product, audience and brand. It is found in the folder you run in or a folder above it, up to the root of the git repository, so a run from `apps/web` reads the project's config; `render` looks from the review's own folder.

## Where the config lives

The CLI looks in the current folder for the first of:

1. `sprint-review.config.yml`
2. `sprint-review.config.yaml`
3. `sprint-review.config.json`

Or pass one: `sprint-review --config path/to/config.yml`. Relative paths inside the config (logo, screenshot folders, usage file) are resolved from the config's own folder.

`sprint-review init` writes a commented starting point. It never overwrites an existing file unless you add `--force`.

## A complete example

```yaml
repo: .
product:
  name: Spoke
  description: the planning and customer app of Northside Cycles, a chain of bike repair shops
organization: Northside Cycles
audience: business
presenter: The presenter is a developer who gives a short demo of each theme.
language: English
goal: One customer page for the front desk

sprint:
  days: 14
  branch: develop

brand:
  color: "#ea580c"
  logo: ./assets/logo.png

productPaths: [src/, app/]
ignore: ["^chore\\(release\\)", "^Merge "]
nonProductTypes: [ci, build, test, docs, chore]
replace:
  client: customer
rules:
  - Call the mobile app "the app", never "the mobile client".

areas:
  customers: { icon: users, label: Customers, screen: customer-page }
  planner: { icon: calendar, label: Workshop planner, screen: planner }

screenshots:
  source: git
  dir: e2e/__screenshots__
  names:
    customer-page: Customer page
    planner: Workshop planner
  ignore: { left: 240, top: 64 }

roadmap: ROADMAP.md
changelog: CHANGELOG.md
usage: ./usage.json

labels:
  hoodTitle: Behind the curtain

limits:
  themes: 6
  alsoShipped: 12
  themeScreens: 4
  changedScreens: 4
  commits: 3000

model:
  name: claude-opus-5-5
  fallback: claude-sonnet-5-5
  maxTokens: 16000

output:
  dir: sprint-reviews
  markdown: true
```

## Options

### `repo`
The git repository to read: a folder, or a GitHub URL. Default: the config's folder.

```yaml
repo: ../spoke                        # a checkout, relative to the config's folder
repo: https://github.com/acme/spoke   # or github.com/acme/spoke: no clone needed
```

A GitHub URL is read through the GitHub REST API: the commits of the range and the names of the files they changed, and the roadmap, feedback file and screenshots in git (`screenshots.source: git`) as they were at the end of the sprint. Nothing is cloned. Set `GITHUB_TOKEN` (or `GH_TOKEN`) to a token with read access to the repository's contents; a public repository works without one, but GitHub then allows 60 requests an hour, and a review takes about one per commit. A date range is read on `sprint.branch`, or on the repository's default branch. Other hosts (GitLab, Bitbucket): clone the repository and give its folder.

Reading through the API takes a request per commit for its file names, for the first 300 commits; later ones have no file list and count as product work. Checks that need a checkout are skipped: a shallow clone, and work on another branch (`origin/develop`) that the checkout lacks.

### `repos`
Several repositories in one review, such as a backend and a frontend. Use it instead of `repo`, not with it.

```yaml
productPaths: [src/]                  # for every repository that sets none
repos:
  - repo: .
    name: Web
  - repo: ../backend
    name: Backend
    productPaths: [api/]
    ignore: ['^docs']
  - repo: https://github.com/acme/mobile   # a GitHub URL works here too
```

| Key | Default | Description |
|---|---|---|
| `repo` | required | A folder or a GitHub URL, as for [`repo`](#repo). A list item can also be just this text. |
| `name` | the folder's or the repository's name | What the AI sees before each commit of this repository: `[Backend] feat: stock per branch`. Each name must be different. |
| `productPaths` | the top-level `productPaths` | This repository's product folders. |
| `ignore` | the top-level `ignore` | This repository's ignore patterns. |
| `onlyPaths` | the top-level `onlyPaths` | This repository's [`onlyPaths`](#onlypaths). |

The commits of all repositories are merged, newest first. [`limits.commits`](#limits) is shared fairly: each repository gets an equal part, and what one doesn't need goes to the others. Pull requests are read per repository: from its GitHub URL, else its `origin` remote (`github.repo` and `GITHUB_REPOSITORY` apply to the first repository only). The roadmap, the feedback file, the changelog, GitHub releases and screenshots in git come from the **first** repository. A range of tags (`--from`, `--to`) works on one repository only, since tags differ per repository; with `repos`, review a range of dates. With a single repository, the commit log the AI reads has no names in it, exactly as before.

### `product`

| Key | Default | Description |
|---|---|---|
| `name` | the folder or `package.json` name | How the product is called on the slides and in the prompt. |
| `description` | empty | One or two sentences on what the product is and who uses it. **The single most useful setting.** |

### `organization`
Your company or team name. Shown on the cover ("Sprint review Northside Cycles") and in "What Northside Cycles gains". Default empty.

### `audience`
Who watches the review. A preset, or a sentence of your own:

| Preset | Also called | Written for | Deck |
|---|---|---|---|
| `business` (default) | `marketing`, `sales`, `support` | Colleagues without a technical background. | standard |
| `executives` | `management` | Management: the few changes that matter most and what they bring. | brief, numbers first, no *Also shipped* |
| `customers` | | People who use the product: what they can do now. | standard |
| `team` | `engineers`, `developers` | The product team: plain words, a bit more detail. | detailed |

The preset sets the defaults of [`deck`](#deck); set `deck.density`, `deck.order` or `deck.sections` only to change them. A sentence of your own gets the standard deck.

When the audience names two or more groups of people (`business` names marketing, sales and support; a sentence of your own may name sales, support, customer success, finance, operations, management, product, design, engineering, partners or HR, in English), the deck gets a slide *What changes for you* after the themes: two or three short lines per group, three groups at most, each line backed by a commit of the sprint like every point. `deck.sections.audience: false` leaves it out.

```yaml
audience: Store managers who use Spoke every day but never see the code.
```

### `presenter`
Who presents. The speaker notes are written for them. Default: a technical presenter who knows the product and gives a short demo per theme.

### `language`
The language of the slide content, as a name (`English`, `Dutch`, `German`) or a code (`nl`, `de-DE`). The AI writes in any language. The fixed labels ("Also shipped", "Before", "After"…) ship in English, Dutch, German, French and Spanish. Other languages fall back to English labels; override them with [`labels`](#labels). Dates follow the language too: `November 16, 2026` in English, `16 november 2026` in Dutch. Dutch slides address the audience as *je* or *jij*, never *u*, the way Dutch teams speak to each other.

### `goal`
The sprint goal. Shown on the cover, and the AI puts the work that served it first. Default none.

### `sprint.days`
How many days a review covers when you don't pass `--since` or `--from`. Both ends are included, so `14` with today being the 16th covers the 3rd to the 16th. Default `14`.

### `sprint.branch`
The branch the sprint is read from, whatever is checked out: `origin/develop` when it has been fetched, else the local `develop`. Set it when the team merges into a branch other than the one you usually have checked out. `--to` (or `to` in the MCP server) overrides it for one run. Without it, the review reads what is checked out, and warns in the output and in `checks.md` when `origin/main` or `origin/develop` has commits of the sprint that the checkout lacks. Default: none.

### `brand`

| Key | Description |
|---|---|
| `color` | Accent color as `#rrggbb`. Lighter and darker shades are mixed from it. Default indigo `#4f46e5`. A color too light for a light deck or too dark for a dark one is darkened or lightened just enough to read (WCAG 3:1, as for large text and icons); a color that reads keeps its exact value. |
| `logo` | Path to a PNG, JPG, SVG, WebP or GIF, or a `data:image/...` URI. Shown on the cover, on a white plate. |
| `from` | A website (`https://...`) or the path to a `.pptx` or `.potx`. From a website: its brand color (a `--brand` or `--primary` color in its stylesheet, or its `theme-color`; grays are skipped), its heading and body fonts (`--font-heading`/`--font-display`, `--font-sans`/`--font-body`/`--ui-font`, also named the other way round or with a prefix, such as `--heading-font` or `--bs-body-font-family`) with their files, so the deck looks the same on a laptop without them (upright Latin files from the site's own `@font-face` rules or its Google Fonts stylesheets, 2 MB in all; `fontFiles` you set win for that family) and its logo (a logo image or SVG in the header first, then elsewhere on the page, passing over walls of client or partner logos; else its largest icon). From a presentation: its theme's first accent color, fonts and the logo on its slide master. Either way it fills in only what you didn't set here, and only the look is taken, not the layout. `sprint-review doctor` shows what it found. |
| `theme` | `light` (default) or `dark`: near-black with warm ivory text and a champagne accent. |
| `fonts.heading`, `fonts.body` | Font families for headings and text. The theme's own fonts are the fallback. A font named here without files (no `fontFiles`, and none from the website) is fetched from [Google Fonts](https://fonts.google.com) when the deck is made and goes inside it, so it shows on any laptop: upright Latin files, the variable font's weights when it has one, else regular and bold. Only `fonts.googleapis.com` and `fonts.gstatic.com` are asked, once per run. A font Google doesn't have, or no network, leaves the deck as it was with a warning in `checks.md`; the run goes on. |
| `fonts.embed` | `true` (default). `false` never fetches fonts: they show only where they are installed, unless `fontFiles` puts them inside. |
| `fontFiles` | Font files to put inside the deck, by family, so it looks the same on any laptop: `{ Inter: [fonts/inter-400.woff2, fonts/inter-700.woff2] }`. The weight comes from the file name (400, 700). Open fonts are on npm as `@fontsource/<name>`. Keep to a few weights: 2 MB at most. Without them, the fonts must be installed where the deck is shown. |

```yaml
brand:
  from: https://www.example.com            # color, fonts and logo from our website
  color: "#0b7a75"                         # ...but this color wins
```

The website is read once per run. When it can't be reached the run stops with a clear error; set `color` and `logo` yourself to not depend on it.

### `productPaths`
Folders (path prefixes) that hold product code. A commit that only touches files outside them can't carry a theme or the headline; whatever the AI writes about it moves under the hood. A range in which no commit touches them (a patch release of CI, docs or tests) makes a short deck without asking the model: the cover, "No product changes", and the commits under the hood. `checks.md` then names the folders the commits did touch, and `doctor` warns when few of the sprint's commits touch `productPaths`. Default: empty, meaning every commit counts. Strongly recommended for monorepos.

```yaml
productPaths: [apps/web/src/, apps/api/app/, packages/ui/]
```

### `onlyPaths`
Folders (path prefixes) a commit must touch to be read at all. Commits that touch none of them are left out entirely, as with `ignore`. Use it for a review of one part of a repository, such as only its [n8n workflows](#n8n). Default: empty, meaning every commit is read. Unlike `productPaths`, which still lists other work under the hood, `onlyPaths` leaves it out of the deck.

```yaml
onlyPaths: [workflows/]
```

### `n8n`
[n8n](https://n8n.io) workflows kept in git as JSON, by n8n's source control or an export of your own. Commits from n8n's source control say little ("Updated 3 workflows"), and the AI never sees diffs. With `workflows` set, sprint-review compares each workflow JSON a commit changes under those folders with the version before, and adds what changed to the commit's description: nodes added, removed, renamed, changed or turned off, connections between nodes, the workflow turned on or off, settings and tags. For example:

> n8n workflow "Invoice sync": turned on; added "Notify finance" (Slack); renamed "Every day" to "Every hour"; changed "Every hour" (Schedule Trigger: rule).

Only names go to the AI: the workflow's, its nodes' and their types, and the **names** of settings that changed (`rule`, `url`), never their values, since those can hold URLs, queries or keys. Node positions and ids are ignored: a commit that changed only those in its workflows has nothing to tell and is left out. At most 200 workflow files are read per repository; through the GitHub API, each costs two requests.

For a review of only your n8n work, combine it with `onlyPaths`:

```yaml
onlyPaths: [workflows/]
n8n:
  workflows: [workflows/]
```

| Key | Default | Description |
|---|---|---|
| `workflows` | none | Folders with workflow `.json` files, one workflow per file. JSON files there that are no n8n workflow are skipped. |

How to get your workflows into git, and tips for a better deck: [a sprint review of your n8n workflows](guides/n8n-workflows.md).

### `ignore`
Regular expressions, matched case-insensitively against commit subjects. Matching commits are left out entirely, as if they never happened. Default none.

### `nonProductTypes`
[Conventional Commit](https://www.conventionalcommits.org) types that never count as product work, whatever files they touch. Default `[ci, build, test, docs, chore]`. Set `[]` to turn this off.

### `replace`
Words the AI tends to get wrong, mapped to the word your team uses. Whole words only. A capital first letter stays a capital.

```yaml
replace:
  client: customer
  noot: notitie
```

### `rules`
Extra writing rules, one per line, in your own words. They're added to the AI's instructions.

### `areas`
The main parts of your product, so themes get the right icon (and screenshot) consistently. Each key maps to:

| Key | Description |
|---|---|
| `icon` | An icon key. Run `sprint-review icons` for the list. |
| `label` | How the area is called in the product, such as its menu label. |
| `screen` | Optional: the screenshot key that shows this area. |

### `screenshots`
Before and after slides, and pictures on theme slides. See the [screenshots guide](screenshots.md).

| Key | Description |
|---|---|
| `source` | `none` (default), `git`, `folder`, `capture` or `local`. |
| `dir` | `git`: the folder in the repository with the pictures, from the repository root. |
| `before`, `after` | `folder`: two folders with the pictures at the start and end of the sprint. |
| `pages`, `baseUrl`, `devices`, `mask`, `hide`, `storageState`, `login`, `wait`, `storage`, `onReview` | `capture`: the tool takes the pictures itself; a page can have `steps` (click, fill, press, wait) that run before its picture. See [taking screenshots](screenshots.md#option-3-the-tool-takes-them-capture). |
| `local` | Pictures your own script takes, kept on this machine and never in git: `command` (run from the repository root), `output` (the folder it writes its PNG files to), `storage` (where they are kept, one folder per day; default `.sprint-review/local-screenshots`) and `onReview` (default `true`). Works beside any `source`, or alone with `source: local`. See [your own script](screenshots.md#option-4-your-own-script-local). |
| `generate` | Close-ups the model writes a Playwright script for while a review of a sprint that ends today is made, one per theme without a picture: `kit` (the file a script imports, read first), `scripts` (where the scripts go; emptied afterwards, keep it out of git), `command` (runs every script there), `output` (where they write their PNG files), `storage` (default `.sprint-review/generated-screenshots`), `onReview` (default `true`), `replace` (default `false`: also a close-up for a theme whose picture is a whole page, shown instead when it fits), `interact` (`use`, the default, or `look`: only navigate, open panels, hover and scroll, never fill in a form or press a button that saves or deletes), `deny` (paths in the app a script may not open or call, such as `/settings`) and `denyMethods` (request methods to block, such as `DELETE`). sprint-review does not stop a script from changing data: mock the API in the kit; see [what a script may do](screenshots.md#what-a-script-may-do). Works beside any `source`, or alone with `source: local`. Sends the kit, the files it imports and the theme's changed frontend files to the model. See [close-ups written at review time](screenshots.md#option-5-close-ups-written-at-review-time-generate). |
| `names` | Readable names per screen key. Also sets the order. |
| `descriptions` | What each picture shows, in a line per screen key: `three-ws: Why to contact this company now`. The model never sees the pictures and chooses one by its name, so a name like "The 3 Ws" can land on the wrong theme; a description lets it choose by content, and leave a slide without a picture when none fits. |
| `check` | The model looks at the pictures: it describes each one before writing (a line in `descriptions` wins) and checks the picture each theme chose after, so a picture that doesn't show the slide's change makes way for the icon. It also compares each changed screen's before and after picture, so the slide says what visibly changed and a screen whose data alone changed gets no slide. Its answers are the pictures' alt text and are kept in `picture-memory.json` in the output folder, so a second run pays only for new pictures. Sends the screenshots to your model provider, with `mask` applied; needs a model that reads images. Default `true`; `false` keeps the screenshots on your machine and lets the writer choose by name (and `descriptions`) only. See [letting the model look](screenshots.md#letting-the-model-look-at-the-pictures). |
| `closeUps` | With `check` on: a theme's desktop picture is cropped to the part where the model saw the change, with room around it, when that part is at most half the picture. Default `true`; `false` shows whole pictures. |
| `required` | Fail the run when today's screenshots could not be taken (a browser that doesn't start, a `local` command that fails), before any model call, or when there is no picture for the deck at all. Pictures that were taken but fit no slide are a warning, not a failure. Default `false`: the run goes on, and `checks.md` says what went wrong. `--require-screenshots` turns it on for one run, as the action's `require-screenshots` input does. |
| `ignore.left` | Pixels on the left to skip when comparing desktop pictures (a side menu). |
| `ignore.top` | Pixels at the top to skip (a top bar). |

### `revise`
After the second reader flags lines it got stuck on, the writer rewrites just those lines, once. A rewrite only replaces the original if it passes every check again; `checks.md` lists it as *corrected*. Lines that couldn't be fixed stay as warnings. Default `true`. Set `false` to only flag them.

### `github`
Pull request titles and descriptions as extra context: teams often write *why* in a pull request and only *what* in a commit. And the notes of the GitHub releases published in the sprint, like the [`changelog`](#changelog).

| Key | Default | Description |
|---|---|---|
| `pullRequests` | `auto` | `auto`: when `GITHUB_TOKEN` or `GH_TOKEN` is set (always true in GitHub Actions); without one, `doctor`, `--dry-run` and the run say they are skipped. `true`: always try. `false`: never. |
| `releases` | `auto` | The same for GitHub releases: their tag and notes, for the releases published inside the sprint. Drafts are skipped. |
| `repo` | from the environment | `owner/name`. Default: `GITHUB_REPOSITORY`, or the `origin` remote when it points at github.com. Not needed when [`repo`](#repo) is a GitHub URL: that repository is used. |

Pull requests: one API request per commit with product code (at most 150). Releases: one request per 100 releases, at most three. Any failure leaves the run as it was: it never breaks a run.

### `issues`
The issues the work came from, as the *why*: commits and pull requests say what changed, an issue says what problem it solved and how much it was asked for. Each issue goes to the writer with the commits that name it, so a theme can say what it fixed for whom.

```yaml
issues:
  github: auto          # Fixes #12, closes acme/web#3 in commits and pull requests
  linear: [ENG]         # true for any key, or the team keys to look up
  jira: false           # true, or the project keys: [SHOP]
  max: 30
```

| Key | Default | Description |
|---|---|---|
| `github` | `auto` | GitHub issues a commit or its pull request closes or refers to with a keyword: `Fixes #12`, `Closes acme/web#3, #4`, `Refs https://github.com/acme/web/issues/5` (a bare `#12` doesn't count: a squash merge ends its subject with the pull request's own number). `auto`: when `GITHUB_TOKEN` or `GH_TOKEN` is set. `true`: always try (public repositories work without a token, at 60 requests an hour). `false`: never. Uses the repository from [`github.repo`](#github). |
| `linear` | `false` | Linear issues by key (`ENG-123`) in commit messages, pull request titles and descriptions, and pull request branch names (`guus/eng-123-login`). `true` looks up any key; a list such as `[ENG, APP]` only keys with those prefixes. Needs `LINEAR_API_KEY`, a personal API key (Linear: Settings, Security & access). |
| `jira` | `false` | Jira Cloud issues by key (`SHOP-42`), found the same way. `true` or a list of project keys. Needs `JIRA_BASE_URL` (`https://<site>.atlassian.net`), `JIRA_EMAIL` and `JIRA_API_TOKEN` (an API token from id.atlassian.com). |
| `max` | `30` | The most issues read in one run, over all trackers; issues of product commits first. `0` turns issues off. `issues: false` does too. |

Per issue the writer gets the title, the description cut at 600 characters, up to five labels and, on GitHub, the number of reactions and comments. The description goes with the first commit that names the issue only. One request per issue. A missing issue is skipped; any other error (a wrong token, a rate limit) stops asking that tracker, says so in the run's output and never breaks a run. Without prefixes, look-alikes such as `UTF-8` and `SHA-256` are skipped; when both Linear and Jira are on, give each its prefixes so a key is asked of the right one. `sprint-review doctor` shows which trackers are on and whether their tokens are set. Tokens come from the environment only, never the config.

### `slack`
`true` to post the summary to Slack after every run. The webhook URL comes from the `SLACK_WEBHOOK_URL` environment variable, never the config. Set `SPRINT_REVIEW_DECK_URL` (or pass `--deck-url`) to add an *Open the deck* button. Default `false`; `--slack` does the same for one run.

### `roadmap`
A Markdown file in the repository, read as it was at the end of the sprint. Default `ROADMAP.md`. Set `false` to skip it. No file: no roadmap slide. Two ways to write it:

- **A checklist:** every line `- [x] text` is a reached milestone, `- [ ] text` an open one. The slide shows how many are reached and marks the next one, and the next review shows how far what was next got: done, in progress with the themes that moved it, or not yet (*Last sprint*).
- **`## Now` and `## Next` sections**, as many teams keep a roadmap. Only the lead of each top-level item counts (its bold opening, or its first sentence); other sections such as tech debt or ideas are left out. The AI picks up to three per section that your audience would notice and rewords them for it; each line must point at a real item of the file, or it is dropped. The slide shows Now and Next side by side, without a percentage.

```yaml
roadmap: docs/development/ROADMAP.md
```

### `changelog`
The team's changelog, read as it was at the end of the sprint. Default: the first of `CHANGELOG.md`, `CHANGES.md` and `HISTORY.md` that exists. Set a path for another file, or `false` to skip it. Both [Keep a Changelog](https://keepachangelog.com) (`## [1.2.0] - 2026-11-20`) and release-please (`## [1.2.0](link) (2026-11-20)`) headings work, with their `### Features`, `### Bug Fixes` or `### Added` sections.

Only the versions dated inside the sprint count. For a range of tags (`--from v2.0.0 --to v2.1.0`), only the versions after `--from` up to `--to`: the `--from` release is the boundary of the range, as in `git log`, even when it came out the day the next work began. Their entries go to the writer (without links and commit references, each cut at 240 characters, 25 per version, 6,000 characters in all), next to the GitHub releases of the sprint (see [`github`](#github)) that the changelog doesn't have. Release notes are already written for users, so the writer takes their wording where it fits, and their split into features, fixes and breaking changes. A change that is only in the release notes is no theme: every point still has to name real commits.

The versions released show as a small line on the headline slide and in `review.md`: *Released 0.6.0*, or *3 releases: 0.5.1 → 0.6.0*. Without release notes in the sprint, nothing changes.

With a GitHub URL as [`repo`](#repo), the changelog is read through the API; with [`repos`](#repos), the changelog and the GitHub releases come from the first repository.

```yaml
changelog: docs/RELEASES.md
```

### `feedback`
A Markdown file in the repository with requests from users and stakeholders, one per line (`- Can we see the direct phone number?`). Default `FEEDBACK.md`; `false` to skip it. The AI matches the requests this sprint's commits answered, three at most, and says what was done; each must point at a real request and be backed by a product commit, or it is dropped. They show on a *You asked* slide before the themes.

### `usage`
A JSON file with usage numbers you produce (from your analytics, database or a script):

```json
[
  { "label": "repairs booked", "value": 312, "previous": 268, "history": [190, 221, 240, 268] },
  { "label": "minutes until a bike is ready", "value": 52, "previous": 61, "better": "down" },
  { "label": "repair tickets read", "value": 41 }
]
```

The slide shows four at most, one big number each. Numbers of zero are left out. With `previous` the number shows how much it changed ("+16%"), green when it went the better way: up, or down for a number with `"better": "down"` (errors, waiting time). `history` holds earlier sprints, oldest first; with two or more, a small trend line shows under the number. The AI never sees or makes up these numbers.

### `labels`
Override any fixed label on the slides. Keys:

`sprintReview`, `period`, `goalLabel`, `usageLabel`, `usageTitle`, `previous`, `summaryTitle`, `moreLabel`, `moreTitle`, `alsoLabel`, `alsoTitle`, `screensLabel`, `before`, `after`, `beforeAlt`, `afterAlt`, `onPhone`, `roadmapLabel`, `roadmapReached`, `roadmapNext`, `hoodLabel`, `hoodTitle`, `kind_security`, `kind_reliability`, `kind_speed`, `kind_maintenance`, `questions`, `feedbackTitle`, `notesLabel`, `hintBrowse`, `hintFullscreen`, `hintPresenter`, `hintNotes`, `presenter`, `previousSlide`, `nextSlide`, `slideOf`, `noNotes`, `upNext`, `lastSlide`, `edit`, `editStart`, `copy`, `copied`, `phone`, `desktop`, `value_faster`, `value_quality`, `value_less_manual_work`, `value_less_risk`, `value_insight`, `releasedOne`, `releasedMany`.

Placeholders in curly braces are filled in: `{org}`, `{product}`, `{n}`, `{total}`, `{name}`, `{from}`, `{until}`, `{title}`.

```yaml
language: German
labels:
  sprintReview: Sprint-Review
  hoodTitle: Außerdem geliefert
  before: Vorher
  after: Nachher
```

### `deck`
What goes on the slides and in which order. See [How the deck is designed](design.md) for the rules behind it.

| Key | Default | Description |
|---|---|---|
| `density` | by [audience](#audience) | `brief`: two points per theme and two theme slides. `standard`: three and three. `detailed`: four and four. Themes past that share a slide of cards. A slide with more words than the audience reads at a glance (30, 40 or 50) gets a warning in `checks.md`. |
| `order` | `story` | `story` puts the numbers near the end. `numbers-first` puts them right after the headline, and is the default for `audience: executives`. |
| `cover.picture` | `none` | What the cover shows beside the title. `none`: no picture, just the background rings; the small logo at the top already shows. `auto`: the first desktop screenshot. `logo`: the logo, large, on a white plate so a dark logo reads on the dark cover, with `cover.title` under it. Or the name of a screen, such as `Workshop planner`, for that screen's picture. A name the review has no screen for falls back to `auto`, and `checks.md` says so. `review.json` can override it per deck (`cover.picture`), and the editor has a menu for it. |
| `cover.logo` | the brand logo | The logo for `cover.picture: logo`: an image file relative to the config, such as `apps/web/public/logo.svg`. |
| `cover.title` | none | A word under the logo, such as the product's name. |
| `sections` | all on | Turn optional slides off: `headline`, `lastTime` (what the last review said was next), `answered` (you asked, we did), `screens` (before and after), `audience` (what changes for each group of the audience), `alsoShipped` (every other change a user notices), `hood` (also shipped behind the scenes), `roadmap`, `usage`, `questions`. Executives get `hood: false` by default. |

```yaml
deck:
  density: brief
  sections:
    roadmap: false
```

A theme's layout (beside its screenshot, a large screenshot, the icon, or a card) is picked per theme from its content. Change it in the editor or with `"layout"` in `review.json`.

### `limits`

| Key | Default | Description |
|---|---|---|
| `themes` | `6` | The most themes. The first ones get a slide each (see [`deck.density`](#deck)), the rest share a slide of cards. |
| `alsoShipped` | `12` | The most lines on the *Also changed* slide: every other change a user notices that didn't become a theme, one short line each. `0` leaves the list out. |
| `themeScreens` | `4` | The most theme slides with a screenshot. With `screenshots.generate` on, it defaults to `themes`; close-ups are written only for the themes with a slide of their own (see [`deck.density`](#deck)). |
| `changedScreens` | `4` | The most before and after slides. |
| `commits` | `3000` | The most commits read, newest first (with [`repos`](#repos), shared fairly between them); past it, `checks.md` says the sprint's first days are missing. What the AI reads is fitted to `model.maxInputChars`: a line for every product commit first, then details as far as they fit; `checks.md` counts what was left out. |

### `model`

| Key | Default | Description |
|---|---|---|
| `provider` | `anthropic` | `anthropic`, `bedrock`, `openai`, `azure`, `openrouter`, `gemini`, `vertex`, `mistral`, `ollama` or `lmstudio`. See [models and providers](models.md). |
| `name` | `claude-opus-5-5` | The model for every call. Required for every provider but `anthropic`. |
| `fallback` | `claude-sonnet-5-5` | Used when the first model fails after retries. `null` to turn off. Default none for other providers. |
| `maxTokens` | `16000` | Room for each answer. Thinking models count their thinking against it too; when it runs out, the error says so. |
| `baseUrl` | per provider | The endpoint, for `azure` (required), a gateway or a local server on another port. |
| `mode` | `tools` | `json` asks for JSON matching the schema instead of forcing a tool call. Default `json` for `ollama` and `lmstudio`. |
| `maxInputChars` | `120000` | How much of the commit log the model gets. `24000` for local models. A longer sprint is fitted to it: a line for every product commit first, then details as far as they fit; `checks.md` counts what was left out. |
| `region` | `AWS_REGION` | `bedrock` only. |
| `project` | `GOOGLE_CLOUD_PROJECT`, then the key file's | `vertex` only: the Google Cloud project. |
| `location` | `GOOGLE_CLOUD_LOCATION`, then `global` | `vertex` only: `global`, `eu`, `us` or a region such as `europe-west4`. Not every model is offered everywhere. |
| `price` | list price | `{ input, output }`: US dollars per million tokens, for the cost of each run. Built in for Claude on the Anthropic API and for Gemini (also on Vertex AI); set it for Bedrock, Azure, OpenRouter, a gateway, or a model the list doesn't know. Add `cacheRead` and `cacheWrite` for the price of cached input; without them it is estimated from `input` (see [prompt caching](models.md#prompt-caching)). |
| `cache` | `true` | Mark the parts of each prompt that repeat for the provider's prompt cache (Anthropic and Bedrock), so a repeat costs less. `false` sends no cache marks, for a gateway or an older Bedrock model that rejects them. OpenAI-compatible services cache on their own either way. |

The key always comes from the environment, never from the config, so the config can be committed: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `AZURE_OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, `MISTRAL_API_KEY`, or `AWS_BEARER_TOKEN_BEDROCK` (or AWS access keys) for Bedrock. Vertex AI reads a service account key file from `GOOGLE_APPLICATION_CREDENTIALS`, or gcloud's login. Local models need none.

```yaml
model:
  provider: bedrock
  name: us.anthropic.claude-opus-5-5-v1:0
  region: eu-central-1
```

### `output`

| Key | Default | Description |
|---|---|---|
| `dir` | `sprint-reviews` | Each review goes in `<dir>/<last day of the sprint>/`. `--out` overrides the whole path. |
| `markdown` | `true` | Also write `review.md`. |
| `pptx` | `auto` | Also write `deck.pptx`, an editable PowerPoint with speaker notes. `auto` writes it whenever `pptxgenjs` is installed (`npm i -D pptxgenjs`); `true` requires it, `false` turns it off. `--pptx` asks for it for one run. |
| `pptxFonts` | `safe` | The fonts `deck.pptx` names. `safe`: a brand font that not every Windows and Mac computer has becomes Arial, so the file looks the same everywhere. `brand`: your brand's fonts as named, for when everyone who opens it has them installed. See [PowerPoint](editing.md#powerpoint). |

Every run also adds a line to `<dir>/costs.csv`: the dates, the models that answered, the tokens and the estimated cost in US dollars (input read from or written to the prompt cache priced at its own rate). The CLI prints the run's cost and the total so far.

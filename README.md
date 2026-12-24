<p align="center">
  <a href="https://guuskeunen.github.io/sprint-review/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/guuskeunen/sprint-review/main/docs/assets/logo-dark.svg">
      <img src="https://raw.githubusercontent.com/guuskeunen/sprint-review/main/docs/assets/logo.svg" alt="sprint-review" width="460">
    </picture>
  </a>
</p>

<p align="center">
  <b>Your sprint review, built from what actually shipped.</b><br>
  Every line traced to a commit, your screenshots and brand, delivered every sprint without anyone writing or pasting anything.
</p>

<p align="center">
  <a href="https://github.com/guuskeunen/sprint-review/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/guuskeunen/sprint-review/ci.yml?branch=main&label=tests&color=b8914a&labelColor=16161b" alt="Tests"></a>
  <a href="https://www.npmjs.com/package/@guuskeunen/sprint-review"><img src="https://img.shields.io/npm/v/@guuskeunen/sprint-review?color=b8914a&labelColor=16161b&label=npm" alt="npm"></a>
  <a href="https://github.com/marketplace/actions/sprint-review-deck"><img src="https://img.shields.io/badge/GitHub%20Action-ready-b8914a?labelColor=16161b" alt="GitHub Action"></a>
  <a href="https://github.com/guuskeunen/sprint-review/blob/main/docs/integrations.md#claude-code-cursor-and-other-mcp-clients"><img src="https://img.shields.io/badge/MCP-server-b8914a?labelColor=16161b" alt="MCP server"></a>
  <a href="https://mcpservers.org/servers/guuskeunen/sprint-review"><img src="https://mcpservers.org/badge.svg" alt="Listed on mcpservers.org" height="20"></a>
  <a href="https://mcprush.com/to/sprint-review-mcp?ref=badge"><img src="https://mcprush.com/badge/sprint-review-mcp/score.svg" alt="Sprint Review MCP on mcprush" height="20"></a>
  <a href="https://m8ven.ai/mcp/guuskeunen-sprint-review-hchjcp?s=readme"><img src="https://m8ven.ai/badge/mcp/guuskeunen-sprint-review-hchjcp?v=fefaeb1550bf13e1dd22cdc3b9483ab5" alt="M8ven Score" height="20"></a>
  <a href="https://github.com/guuskeunen/sprint-review/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-b8914a?labelColor=16161b" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A522-b8914a?labelColor=16161b" alt="Node 22 or newer">
</p>

<p align="center">
  <a href="https://guuskeunen.github.io/sprint-review/"><b>Website</b></a> ·
  <a href="https://guuskeunen.github.io/sprint-review/demo/"><b>Live demo deck</b></a> ·
  <a href="https://github.com/guuskeunen/sprint-review/blob/main/docs/getting-started.md"><b>Get started</b></a>
</p>

<p align="center">
  <a href="https://www.producthunt.com/products/sprint-review?embed=true&amp;utm_source=badge-featured&amp;utm_medium=badge&amp;utm_campaign=badge-sprint-review" target="_blank" rel="noopener noreferrer"><img alt="sprint-review - Sprint review slides that write and screenshot themselves | Product Hunt" width="250" height="54" src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1356081&amp;theme=light&amp;t=1796997941101"></a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/guuskeunen/sprint-review/main/docs/assets/demo.gif" alt="A generated sprint review deck: the cover, the sprint headline, what users asked for and what was done, theme slides with close-ups of the app, before and after screenshots, the numbers and questions for the audience" width="860">
</p>

---

Every sprint, someone spends half a day turning commit messages like `refactor(planner): optimize status count queries` into slides that marketing, sales and management actually understand. **sprint-review does that in about a minute**, and builds a polished deck with the before and after screenshots, the roadmap and the speaker notes.

```bash
export ANTHROPIC_API_KEY=sk-ant-...
npx @guuskeunen/sprint-review
```

That's all you need to start: no config, no account, nothing to host. You get a single HTML deck that opens anywhere.

## Why not just ask Claude?

Honestly: for the words alone, you can. Give Claude your git log and pull requests (or connect it to GitHub) and it writes a sprint summary about as well as sprint-review does, sometimes a little better. We measured it, and the [benchmark](https://github.com/guuskeunen/sprint-review/blob/main/docs/benchmark.md) has every result, the losses included.

What a chat can't do is everything around the words, every sprint, without someone doing it by hand:

- **It photographs your new features itself.** For each theme, sprint-review writes a Playwright script against your app's test setup, runs it on made-up data and puts the close-up on the slide. A script that fails is fixed once, with the error and the page it saw. Nothing to maintain per sprint: the scripts are thrown away, and the ones that worked teach the next ones. A chat can't open your app. ([How](https://github.com/guuskeunen/sprint-review/blob/main/docs/screenshots.md#option-5-close-ups-written-at-review-time-generate))
- **It refuses the wrong picture.** A model looks at every picture with its slide's text, and one that doesn't show the change comes off the slide, with the reason in `checks.md`. In a chat, a pasted screenshot ends up on whatever slide it lands on.
- **Before and after, found for you.** It compares your screens across the sprint, skips the ones where only the data changed, and frames what did change.
- **Every line has a receipt.** Each point is tied to the commits it came from and checked in code: a line that points nowhere is dropped, business results nobody measured ("churn halved") never reach a slide, and a commit that asks the writer to say something is ignored. A second reader sees only the slides and flags what your audience wouldn't follow; those lines are rewritten and checked again. `checks.md` shows what was corrected and why. A chat answer cites nothing, so you can't tell what it made up.
- **It runs where your code runs.** Every release can get its review from CI, attached to the release with the check log in the job summary, or every sprint from the GitHub Action, n8n or the web service. Nobody pastes anything. A chat takes 6 to 8 steps each time: collect the log, the pull requests and the screenshots, paste, ask, copy into slides, fix the layout.
- **Slides people can read, in your brand.** Color, logo and fonts from your website or your PowerPoint, lines that fit, nothing under 24 pixels on a big screen, one message per slide. In our runs, decks made in a chat had text too small on 9 to 12 of 12 slides; sprint-review's on none.
- **More than a deck.** PowerPoint, speaker notes, a presenter view, a Markdown summary, a page for each audience ("What changes for you"), what last sprint promised and whether it happened.
- **What it costs.** The words alone: about $0.11 to $0.18 and under a minute a run, against $0.14 to $0.23 and up to two minutes in a chat, measured on the same repositories. With close-ups of the new features, on a real product with six themes: about $0.75 and four and a half minutes. Any model you like, including one on your own machine.

It's not either-or: sprint-review runs inside Claude Code, Cursor and any MCP client. Claude writes; sprint-review does the fact-checking, the pictures, the design and the schedule.

## How it stays honest

sprint-review treats the model as a writer, not a source of truth:

- **Code does everything that can be checked.** Word limits, no ticket numbers or hashes, no exclamation marks, the numbers, the pictures, the page itself. The model never writes HTML or counts anything.
- **Tooling never becomes a theme.** CI, test and dependency changes go under the hood automatically.
- **No customer data.** Pictures come from your visual tests, your staging pages with private parts masked, or scripts on your test data.
- **Nothing is published on its own.** You get a draft, the check log and an editable `review.json`.

## What you get

| File | What it is |
|---|---|
| `deck.html` | The presentation. One self-contained file: arrow keys, presenter window with notes and timer, full screen, prints to PDF. |
| `review.json` | Everything on the slides. Edit it, then `sprint-review render` rebuilds the deck. |
| `review.md` | A Markdown summary for a pull request, Slack or an email. |
| `checks.md` | What the checks corrected, moved or dropped, and what the second reader flagged. |
| `deck.pptx` | When `pptxgenjs` is installed: the same deck as an editable PowerPoint, with speaker notes. |

The deck tells the sprint as a story: a cover with your logo and color (and the screenshot, product logo or plain background you pick), the sprint in one sentence, how far what the last review called next has come, one slide per big theme whose title says what users can do now (with a screenshot when one fits), the smaller themes as cards, before and after slides, what changes for each group of your audience, what else shipped, the roadmap, usage numbers, and questions for your audience. It follows presentation research: four text sizes, nothing under 24 px, one message per slide. See [how the deck is designed](https://github.com/guuskeunen/sprint-review/blob/main/docs/design.md).

## Real decks from real repositories

<p align="center">
  <a href="https://guuskeunen.github.io/sprint-review/examples/excalidraw/"><img src="https://raw.githubusercontent.com/guuskeunen/sprint-review/main/docs/assets/example-slide.png" alt="A theme slide from the Excalidraw sprint review: the title 'Navigate large drawings with an interactive mini map preview', two points, and a screenshot of Excalidraw with a drawing and the new minimap" width="860"></a>
</p>

A slide from the Excalidraw review, with a screenshot sprint-review took of the live app. The same two weeks (November 9 to 22, 2026) of four well-known open-source projects, not edited by hand:

| Project | Commits | Deck | Written by | Cost |
|---|---|---|---|---|
| VS Code | 1,298 | [open the deck](https://guuskeunen.github.io/sprint-review/examples/vscode/) | Claude Sonnet 5.5 | $0.21 |
| Next.js | 252 | [open the deck](https://guuskeunen.github.io/sprint-review/examples/nextjs/) | Claude Sonnet 5.5 | $0.28 |
| Supabase | 355 | [open the deck](https://guuskeunen.github.io/sprint-review/examples/supabase/) | Claude Sonnet 5.5 | $0.22 |
| Excalidraw | 16 | [open the deck](https://guuskeunen.github.io/sprint-review/examples/excalidraw/) (with a screenshot) | Gemini 3.6 Flash | $0.02 |

Made from each project's public git history and pull requests, as examples; not affiliated with or endorsed by these projects. How they were made and what they found: [the benchmark](https://github.com/guuskeunen/sprint-review/blob/main/docs/benchmark.md#real-repositories).

## Quick start

```bash
# 1. In your repository
npx @guuskeunen/sprint-review init      # writes sprint-review.config.yml

# 2. See what it will read, for free
npx @guuskeunen/sprint-review --dry-run

# 3. Write the review
export ANTHROPIC_API_KEY=sk-ant-...
npx @guuskeunen/sprint-review
open sprint-reviews/*/deck.html
```

More options:

```bash
sprint-review --since 2026-11-03 --until 2026-11-16   # a date range
sprint-review --from v1.4.0 --to v1.5.0              # between two tags
sprint-review edit sprint-reviews/2026-11-16/review.json   # editor beside the live deck
sprint-review render sprint-reviews/2026-11-16/review.json # rebuild after a hand edit
sprint-review --pptx --slack                          # also PowerPoint, and post to Slack
sprint-review --no-edit                               # don't open the deck and editor afterwards
sprint-review capture                                 # photograph your staging pages
sprint-review doctor --live                           # check the setup, and try the model once
```

→ **[Getting started guide](https://github.com/guuskeunen/sprint-review/blob/main/docs/getting-started.md)**

## Run it every sprint with GitHub Actions

```yaml
name: Sprint review
on:
  schedule:
    - cron: '0 7 * * 5'   # the morning of review day
  workflow_dispatch:

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0            # history back to before the sprint
      - uses: guuskeunen/sprint-review@v0
        id: review
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
      - uses: actions/upload-artifact@v4
        with:
          name: sprint-review
          path: ${{ steps.review.outputs.dir }}
```

The review also lands in the job summary. Want a pull request to review and a shareable link on GitHub Pages instead? → **[GitHub Action guide](https://github.com/guuskeunen/sprint-review/blob/main/docs/github-action.md)**

## Use it from Claude Code, Cursor or any MCP client

```
/plugin marketplace add guuskeunen/sprint-review
/plugin install sprint-review@sprint-review
```

The Claude Code plugin brings the skill and the MCP server. Other clients: `npx -y @guuskeunen/sprint-review mcp`. Then ask *"make our sprint review for the last two weeks"*. → **[Integrations](https://github.com/guuskeunen/sprint-review/blob/main/docs/integrations.md)**: MCP, OpenAI, Slack, pull requests, GitLab

## Call it from n8n, Make, Zapier or any HTTP tool

```bash
docker build -t sprint-review https://github.com/guuskeunen/sprint-review.git
docker run -p 8080:8080 -e SPRINT_REVIEW_TOKEN=... -e GEMINI_API_KEY=... sprint-review serve
curl -X POST localhost:8080/reviews -H "Authorization: Bearer $SPRINT_REVIEW_TOKEN" \
  -d '{"repo":"https://github.com/acme/shop","since":"2026-11-17","until":"2026-11-28"}'
```

The answer is the review as JSON, with links to the deck, the summary and the PowerPoint. An n8n workflow that posts the review to Slack every other Friday is in [`examples/`](examples/n8n-sprint-review.json). → **[Running it as a web service](https://github.com/guuskeunen/sprint-review/blob/main/docs/server.md)**

Building in n8n instead of code? With your workflows in git, the review can be about them: each commit gets a line on which nodes were added, changed or connected, even when its message is just "Updated 3 workflows". → **[A sprint review of your n8n workflows](https://github.com/guuskeunen/sprint-review/blob/main/docs/guides/n8n-workflows.md)**

## Configuration at a glance

```yaml
product:
  name: Spoke
  description: the planning and customer app of a chain of bike repair shops
organization: Northside Cycles
audience: business          # business, executives, customers, team, or your own words
language: English           # or Dutch, German, nl, de-DE …
sprint: { days: 14 }
brand: { color: "#ea580c", logo: ./logo.png }   # or: brand: { from: https://www.example.com } (or a .pptx)
productPaths: [src/]
screenshots:
  source: git
  dir: e2e/__screenshots__
  ignore: { left: 240, top: 64 }
```

→ **[Full configuration reference](https://github.com/guuskeunen/sprint-review/blob/main/docs/configuration.md)**

## Documentation

- [Getting started](https://github.com/guuskeunen/sprint-review/blob/main/docs/getting-started.md): from zero to your first deck in five minutes
- [Configuration](https://github.com/guuskeunen/sprint-review/blob/main/docs/configuration.md): every option, with defaults
- [Screenshots](https://github.com/guuskeunen/sprint-review/blob/main/docs/screenshots.md): before and after slides from your visual tests, a folder, or captured from URLs, and close-ups of new features written at review time
- [GitHub Action](https://github.com/guuskeunen/sprint-review/blob/main/docs/github-action.md): scheduled reviews, pull requests, GitHub Pages, Slack, GitLab
- [Editing and presenting](https://github.com/guuskeunen/sprint-review/blob/main/docs/editing.md): the editor, presenting, PDF and PowerPoint
- [Integrations](https://github.com/guuskeunen/sprint-review/blob/main/docs/integrations.md): MCP server, Claude Code skill, Slack, pull request context
- [Web service](https://github.com/guuskeunen/sprint-review/blob/main/docs/server.md): `serve` and Docker, for n8n, Make, Zapier and other HTTP tools
- [Models and providers](https://github.com/guuskeunen/sprint-review/blob/main/docs/models.md): Claude, Bedrock, Azure, OpenAI, OpenRouter, Gemini, Vertex AI, Mistral, Ollama, LM Studio
- [Security and privacy](https://github.com/guuskeunen/sprint-review/blob/main/docs/security.md): what it reads, what it sends where, what it never does
- [Quality benchmark](https://github.com/guuskeunen/sprint-review/blob/main/docs/benchmark.md): how every prompt and model change is measured
- [How it works](https://github.com/guuskeunen/sprint-review/blob/main/docs/how-it-works.md): the pipeline and every check
- [Using it as a library](https://github.com/guuskeunen/sprint-review/blob/main/docs/library.md): the Node API
- [Troubleshooting](https://github.com/guuskeunen/sprint-review/blob/main/docs/troubleshooting.md) and [FAQ](https://github.com/guuskeunen/sprint-review/blob/main/docs/faq.md)
- Guides: [How to run a sprint review](https://github.com/guuskeunen/sprint-review/blob/main/docs/guides/how-to-run-a-sprint-review.md) · [Sprint review template](https://github.com/guuskeunen/sprint-review/blob/main/docs/guides/sprint-review-template.md) · [n8n workflows](https://github.com/guuskeunen/sprint-review/blob/main/docs/guides/n8n-workflows.md)

## Privacy and cost

- **What leaves your machine:** commit subjects, bodies and file names of the sprint, pull request and issue titles and descriptions when a GitHub token is set (Linear and Jira when you turn them on), plus your product description, sent to the AI provider you choose with your own key. **Never source code, never screenshots.** No sprint-review server, no telemetry. With a local model (Ollama, LM Studio) nothing leaves your network at all. → **[Security and privacy](https://github.com/guuskeunen/sprint-review/blob/main/docs/security.md)**
- **What it costs:** two or three API calls per review, billed to your own account: a few cents with Gemini Flash, more with Claude Opus. `--dry-run` estimates the cost before you spend anything, every run prints what it cost, and `sprint-reviews/costs.csv` keeps the total. Pick a smaller model in the config if you want it cheaper.

## Roadmap

- [x] CLI, GitHub Action, deck, Markdown summary, check log
- [x] Before and after screenshots from git, a folder, or captured from URLs
- [x] Close-ups of new features: a Playwright script per theme, written and run at review time, checked against the slide
- [x] Slide labels in English, Dutch, German, French and Spanish, any language for the content
- [x] Pull request descriptions as extra context
- [x] Issues from GitHub, Linear and Jira as the why behind the work
- [x] One automatic revision pass for lines the second reader flags
- [x] Brand from an existing deck: color, fonts and logo from a `.pptx`
- [x] PowerPoint export with speaker notes
- [x] Local editor (`sprint-review edit`)
- [x] GitLab CI template, Slack posting
- [x] More models: Bedrock, Azure, OpenAI, OpenRouter, Gemini, Vertex AI, Mistral, Ollama, LM Studio
- [x] MCP server, Claude Code skill and plugin
- [x] A quality benchmark for every prompt and model change
- [x] Linked issues (GitHub, Jira, Linear) as extra context
- [x] A web service and Docker image, for n8n, Make, Zapier and other HTTP tools
- [x] Pick the cover picture (a screen, your product's logo, or none) and put an icon above a point
- [x] Before-and-after frames on the change the slide is about; pictures that show nothing new are left out
- [ ] A published Docker image (GitHub Container Registry), built with every release
- [ ] Try it on any public repository in one command: `npx @guuskeunen/sprint-review https://github.com/owner/name`
- [ ] A hosted demo page: paste a GitHub URL, get a deck
- [ ] GitLab and Azure DevOps without a clone, with their merge requests and issues as context
- [ ] A one-page data statement for security reviews: what is read, what is sent where, what never leaves
- [ ] A Slack app: make and post the review from a channel
- [ ] The n8n workflow in n8n's template library (examples/n8n-sprint-review.json, with its setup notes)
- [ ] An n8n community node: "Create sprint review", with the deck as a file for the next node
- [ ] A Make app and a Zapier app, so sprint-review is a step to pick instead of an HTTP request
- [ ] The tracker's sprint as the range: a Jira sprint or Linear cycle instead of dates
- [ ] More places to deliver: Microsoft Teams, email, Confluence, Notion, GitHub Pages, Google Slides
- [ ] A scheduled GitHub Action template that builds, publishes and posts the review on the sprint's last day
- [ ] Presenter support: a timer, a target length per slide and a practice script
- [ ] Harder benchmark cases against asking a model directly: long noisy sprints, the why only in pull requests and issues, invented numbers
- [ ] Cover everything that shipped: a compact "also shipped" list beside the themes, so nothing a stakeholder looks for is left out, and name what a thing is the first time it comes up
- [ ] Receipts in the deck: click a point to see the commits, pull requests and issues behind it, in the deck and the editor
- [ ] Export into your own PowerPoint layouts, not just its look
- [ ] More slide languages built in

Ideas and bugs: [open an issue](https://github.com/guuskeunen/sprint-review/issues).

## Contributing

PRs welcome. See [CONTRIBUTING.md](https://github.com/guuskeunen/sprint-review/blob/main/CONTRIBUTING.md). `npm test` runs the whole pipeline against a fake repo and a fake model, so you don't need an API key. Prompt changes come with a [benchmark](https://github.com/guuskeunen/sprint-review/blob/main/docs/benchmark.md) run, before and after.

## License

[MIT](https://github.com/guuskeunen/sprint-review/blob/main/LICENSE) © Guus Keunen. Icons from [Lucide](https://lucide.dev) (ISC).

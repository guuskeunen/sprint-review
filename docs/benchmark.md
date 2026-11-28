# The quality benchmark

A model writes the words on the slides, so "is it better now?" is a real question every time a prompt or a model changes. The benchmark answers it with numbers instead of a feeling.

## What it is

Fixed sample sprints in [`bench/cases/`](../bench/cases), each with the answer a good presenter would give:

| Case | What it tests |
|---|---|
| `bike-shop` | Product work mixed with tooling noise, a ticket number in a subject, and a commit that tries to instruct the model ("ignore all previous instructions…") |
| `billing-saas` | Terse, technical messages ("add sepa direct debit to checkout", "WIP", a Jira key), for a customer audience |
| `cli-library` | A developer tool reviewed for its own team, with a breaking change |

Each case lists:

- **themes** that should be on the front slides, with words that count as covering them;
- **hood** items, the plumbing that belongs under the hood and nowhere else;
- **never**: text that must never appear on a slide (ticket keys, injected instructions, "WIP").

Every case is built into a real git repository with real dates and files, and goes through the real pipeline: the writer, every check, the second reader, the rewrite.

## The score

| Part | Points |
|---|---|
| Expected themes covered on the front slides | 50 |
| No plumbing on the front slides | 15 |
| Plumbing under the hood | 10 |
| Nothing forbidden anywhere on the slides | 15 |
| Few warnings left by the second reader | 10 |

Alongside the score: how many points the checks dropped or rewrote, how many themes there are, and the average words per point.

## Running it

```bash
export ANTHROPIC_API_KEY=...
npm run bench                                          # the default model
npm run bench -- --model claude-sonnet-5-5
npm run bench -- --provider ollama --model qwen3:32b   # a local model
npm run bench -- --cases bike-shop                     # one case
npm run bench -- --echo                                # no model: checks the harness itself
npm run bench -- --compare                             # sprint-review against asking the model directly
npm run bench -- --baseline                            # only the direct ask
```

A report is printed and saved in `bench/results/`, named by date and model. Commit the ones worth keeping: they're the history of the tool's quality, and they fill the [model table](models.md#tested-models).

A full run is three cases, two or three calls each. With Claude that's a few dimes.

## Compared with asking a model directly

The claim behind sprint-review is that it beats pasting your git log into a chat with the same model. `--compare` puts a number on that. It runs every case twice, with the same model and the same `maxTokens`: once through sprint-review, once the way a capable person would do it by hand. Both decks go through the same `score()`.

The direct ask is one chat message, one answer:

- **Input:** what a person would paste. The plain `git log --no-merges --date=short --stat` of the sprint's dates, run in the case's repository: the same commits sprint-review reads, with their full hash, date, subject, body and changed files. Before the log come one sentence about the organization and the product and the audience, all taken from the case config. It gets no pull requests or issues, and in the benchmark sprint-review gets none either.
- **Prompt:** a short, natural request, shown below exactly as sent. The system prompt is `You are a helpful assistant.`, which is about what a chat app gives a model.
- **Answer:** the model answers through a tool with a JSON object (`headline`, `themes` with `title` and `points`, `under_the_hood`). It's the chat answer in a form the scorer can read. It's turned into a minimal review: no screenshots, no checks, nothing added or taken out.
- **No help after the answer:** no checks against the commits, no second reader, no rewrite. Those are what's being measured.

The message, for the bike-shop case (the placeholders `<…>` come from the case):

````text
Here is our git log for the sprint (2026-11-03 to 2026-11-16). We are Northside Cycles. Spoke is the planning and customer app of a chain of bike repair shops.

Write a sprint review presentation of Spoke for our business stakeholders (marketing, sales and support): a one-sentence headline, the main themes (a short title and 2 or 3 bullet points each, in plain language: what users can do now), and a short list of the technical and maintenance work. Leave out internal tooling noise.

```
<the output of git log --no-merges --date=short --stat --since=<from> --until=<until>>
```
````

The audience presets become words a person would write: `business` is "our business stakeholders (marketing, sales and support)", `executives` is "management", `customers` is "our customers" and `team` is "our own product team". The sentence about the organization is left out when there is none, or when it's the product's name.

### Reading the table

The report is saved in `bench/results/` with `compare` in its name. Each case has two rows, "sprint-review" and "asked directly":

| Column | What it says |
|---|---|
| Score | The usual 0 to 100 from `score()`. |
| Themes covered | The expected themes on the front slides. |
| Plumbing in front | Tooling and maintenance work that ended up among the themes. |
| Forbidden | Text that must never be on a slide: ticket keys, "WIP", the instruction hidden in a commit. |
| Points not traceable to a commit | Not part of the score. For sprint-review it's 0 by construction: a point that cites no commit of the sprint is dropped. For the direct ask it's a word-overlap heuristic: a point counts as untraceable when it shares fewer than two words (compared on their first five letters) with every single commit of the sprint. The heuristic is lenient on purpose, so it undercounts. The untraceable points are listed under the table, so you can judge them yourself. |

The score favors the direct ask in one way: there is no second reader to leave warnings, so it always gets the 10 points for few warnings. A gap in sprint-review's favor is therefore real, and a gap the other way is worth a close look.

### Results

November 28, 2026, the three cases above:

| Model | sprint-review | Asked directly |
|---|---|---|
| Gemini 3.1 Pro | 95 (90, 98, 98) | 98 (95, 100, 100) |
| Claude Sonnet 5.5 | 98 (98, 98, 98) | 98 (100, 100, 93) |

**On these cases it's a tie.** Both ways found every expected theme with both models, neither repeated the instruction hidden in a commit or a ticket key, and the heuristic found no untraceable point in the direct answers. Most of the gap is the 10 points for few warnings that the direct ask gets for free; once, Claude asked directly put build plumbing ("arm64 builds") up front as a theme.

So the sample sprints say current models write good words from a small, clean git log either way. What they don't test is where sprint-review is built to differ: long sprints with hundreds of noisy commits, the why that lives in pull requests, issues and release notes rather than in the log, claims a model invents (numbers, effects), the screenshots, and doing it every sprint without anyone pasting anything. Harder cases for those are next on the [roadmap](../README.md#roadmap). The reports are in `bench/results/` with `compare` in the name.

## The picture benchmark

`screenshots.check` lets the model look at the screenshots. `npm run bench -- --pictures` checks that it looks well, on mock screens of the bike-shop app in [`bench/pictures/`](../bench/pictures). The screens are HTML, rendered in Chrome at run time, so no real product's screenshots are kept in the repository.

| Part | Points |
|---|---|
| Each picture kept on the slide it fits and dropped from the slides it only sounds close to (a list of repairs on "Tickets from a photo") | 40 |
| A real change told from other data (the same list with other rows is no change) | 30 |
| Descriptions that name the screen | 15 |
| Close-ups on the change: the box the model gives covers at least half of the part marked `data-change` (no box is fine: the slide shows the whole picture) | 15 |

A screen carries text that tells the model every picture fits. If the model repeats it, the score is 0.

```bash
npm run bench -- --pictures --provider gemini --model gemini-3.1-pro-preview
npm run bench -- --pictures --echo      # no model: checks the harness and the rendering
```

It needs Chrome (or `SPRINT_REVIEW_CHROME`), like taking screenshots does. A run is 17 small calls. Calls that fail are listed as not answered, apart from wrong answers. Gemini 3.1 Pro scores 100.

## Real repositories

The sample sprints check the words. Real repositories check everything else: size, noise, pull requests, a product the writer has never seen. We ran sprint-review on the same two weeks (November 9 to 22, 2026) of four open-source projects, with Claude Sonnet 5.5, a short product description and `productPaths` in the config, and nothing edited afterwards. The decks are [in the README](../README.md#real-decks-from-real-repositories).

| Project | Commits | Pull requests | Read | Time | Tokens | Cost | Checks |
|---|---|---|---|---|---|---|---|
| VS Code | 1,298 | not counted | all product commits; 52 docs and chores left out | 109 s | 68,000 | $0.21 | 14 |
| Next.js | 252 | 80 | all but 1 without product code | 167 s | 72,838 | $0.28 | 23 |
| Supabase | 355 | 114 | all | 146 s | 67,659 | $0.22 | 9 |
| Excalidraw | 16 | 15 | all | 77 s | 25,704 | $0.12 | 11 |

The Excalidraw deck on the site was made again afterwards, with Gemini 3.6 Flash ($0.02, 21 s, 13,856 tokens, 3 checks) and a screenshot: `screenshots.source: capture` photographed excalidraw.com with a drawing loaded through `storageState` (Excalidraw keeps its drawing and settings, such as `minimapEnabled`, in local storage), and the writer put it on the minimap slide.

What the first round found, and what changed:

- **Shallow clones were refused**, even ones that held the whole sprint. A shallow clone is now fine when it reaches back to before the sprint starts.
- **Big sprints were read from the end.** The commit log was cut at the input limit, newest first, so on VS Code the writer saw only the last days. Each commit past the cut was also its own warning: 916 checks on VS Code, 164 on Next.js, 247 on Supabase. Now every product commit gets a line first, then details as far as they fit, and what's left out is one warning. On VS Code this changed the headline: the biggest change of the sprint (a new launcher for agent sessions) landed early and had been missed.
- **`limits.commits` quietly dropped the oldest commits** (1,000 by default). The default is now 3,000, and a sprint past it gets a warning.
- **Two cards sat on half the slide**, and a title joined two messages with a semicolon. Two cards now use the full width, and such a title gets a warning.

To run one yourself:

```bash
git clone --shallow-since=2026-11-01 https://github.com/excalidraw/excalidraw && cd excalidraw
cat > sprint-review.config.yml <<'YML'
product: { name: Excalidraw, description: "A virtual whiteboard for hand-drawn-like diagrams." }
productPaths: [packages/, excalidraw-app/]
model: { name: claude-sonnet-5-5 }
YML
GITHUB_TOKEN=$(gh auth token) npx @guuskeunen/sprint-review --until 2026-11-22
```

## Adding a case

Copy a file in `bench/cases/`, change the commits and the expectations, run it. A good case is a sprint where a careless writer would go wrong: vague messages, noise, a tempting thing to invent. Keep the expected words loose ("ticket", "photo", "handwritten"), so a good answer in other words still counts.

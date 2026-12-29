# GitHub Action

The action is `guuskeunen/sprint-review@v0`, listed on GitHub Marketplace as [Sprint Review Deck](https://github.com/marketplace/actions/sprint-review-deck).

Run sprint-review on a schedule, so the draft is ready before the meeting.

## Setup

1. Add the API key of your model provider as a repository secret (Settings → Secrets and variables → Actions). You need one key, for one provider: Anthropic by default, so a secret named `ANTHROPIC_API_KEY`. For another provider, see [Another model provider](#another-model-provider).
2. Optionally commit a `sprint-review.config.yml` to the repository root.
3. Add a workflow, such as `.github/workflows/sprint-review.yml`.

> **Important:** check out the full history with `fetch-depth: 0`. The default shallow checkout has only the last commit, and the action stops with a clear error when the history doesn't reach back to before the sprint.

To review other repositories in the same run, list them under [`repos`](configuration.md#repos) in the config. A GitHub URL there is read through the API, with no checkout; for a private one, pass a token that can read it as the `github-token` input (the workflow's own token only reads the repository it runs in).

## The simplest workflow: an artifact

```yaml
name: Sprint review
on:
  schedule:
    - cron: '0 7 * * 5'   # review day (here Friday) at 07:00 UTC
  workflow_dispatch:       # and a button to run it by hand

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: guuskeunen/sprint-review@v0
        id: review
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
      - uses: actions/upload-artifact@v4
        with:
          name: sprint-review
          path: ${{ steps.review.outputs.dir }}
```

Download the artifact from the run, open `deck.html`, present. The summary and the check log are also in the run's job summary.

> Every two weeks instead? GitHub's cron has no "every other week". Run weekly and skip odd weeks in a step, or start it by hand with the **Run workflow** button.

## A draft as a pull request

The review becomes a pull request. Reviewing the draft means reviewing the PR; merging it means it's approved. Anyone can fix a word in GitHub's file editor before merging.

```yaml
name: Sprint review
on:
  schedule:
    - cron: '0 7 * * 2'
  workflow_dispatch:

permissions:
  contents: write
  pull-requests: write

jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: guuskeunen/sprint-review@v0
        id: review
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
      - uses: peter-evans/create-pull-request@v7
        with:
          branch: sprint-review/${{ github.run_id }}
          title: Sprint review draft
          body-path: ${{ steps.review.outputs.markdown }}
          add-paths: sprint-reviews/
          commit-message: 'docs: sprint review draft'
```

After an edit to `review.json` in the PR, rebuild the deck locally with `npx @guuskeunen/sprint-review render <path>/review.json` and push, or add a workflow that does it on push.

## A shareable link with GitHub Pages

Publish the deck so you can share one link:

```yaml
name: Sprint review
on:
  schedule:
    - cron: '0 7 * * 2'
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

jobs:
  review:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deploy.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: guuskeunen/sprint-review@v0
        id: review
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
          out: site
      - run: cp site/deck.html site/index.html
      - uses: actions/upload-pages-artifact@v3
        with:
          path: site
      - uses: actions/deploy-pages@v4
        id: deploy
```

Turn on Pages first: Settings → Pages → Source: **GitHub Actions**. Pages on a public repository are public, so only use this when the deck may be seen by anyone with the link. For a private audience use the artifact or the pull request.

## Inputs

| Input | Default | Description |
|---|---|---|
| `anthropic-api-key` | | Your Anthropic API key, from a secret. Only for Anthropic, the default provider. |
| `openai-api-key` | | Your OpenAI API key. Only with `model.provider: openai`. |
| `github-token` | `github.token` | Reads pull request titles and descriptions, and the issues they close, as context, and repositories given as a GitHub URL in the config. A `GITHUB_TOKEN` or `GH_TOKEN` set in the workflow's `env` is used instead of the default. `''` turns it off. |
| `config` | auto | Path to the config file. |
| `since` | | First day of the sprint, `YYYY-MM-DD`. |
| `until` | today | Last day of the sprint. |
| `from` | | Start at a tag or commit instead of a date. |
| `to` | `HEAD` | End at a tag or commit. |
| `out` | `sprint-reviews/<date>` | Folder to write to. |
| `pptx` | `false` | Also write `deck.pptx`. |
| `slack` | `false` | Post the summary to `SLACK_WEBHOOK_URL`. |
| `deck-url` | | Link to the published deck, for the Slack button. |
| `require-screenshots` | `false` | Fail the job when the screenshots set up in the config were not taken, or there are none for the deck, instead of publishing a deck without pictures. Pictures that were taken but fit no slide are a warning. The same as `screenshots.required`. |
| `summary` | `true` | Add the review and the check log to the job summary. |
| `version` | `0` | The npm version of `@guuskeunen/sprint-review` to run. `0` means the newest 0.x. |

## Outputs

| Output | Description |
|---|---|
| `dir` | The folder everything was written to. |
| `deck` | Path of `deck.html`. |
| `review` | Path of `review.json`. |
| `markdown` | Path of `review.md`. |
| `checks` | Path of `checks.md`. |
| `pptx` | Path of `deck.pptx`, when `pptx` is on. |

## Another model provider

The action needs one model key: the key of the provider in your config's [`model.provider`](configuration.md#model). The `anthropic-api-key` and `openai-api-key` inputs are shortcuts for the two most common ones. Any provider's key can instead go in the step's `env`, under the name from [Models](models.md), for example Gemini:

```yaml
      - uses: guuskeunen/sprint-review@v0
        env:
          GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}
```

The same goes for Anthropic (`ANTHROPIC_API_KEY`) and OpenAI (`OPENAI_API_KEY`), if you'd rather set those in `env` too. Vertex AI takes no key: sign in with `google-github-actions/auth` and a service account key before this step ([how](models.md#google-vertex-ai)). Keys for issue trackers, such as `LINEAR_API_KEY`, also go in `env`.

## Reviews per release instead of per sprint

```yaml
on:
  release:
    types: [published]
jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - id: previous
        run: echo "tag=$(git describe --tags --abbrev=0 ${{ github.event.release.tag_name }}^)" >> "$GITHUB_OUTPUT"
      - uses: guuskeunen/sprint-review@v0
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
          from: ${{ steps.previous.outputs.tag }}
          to: ${{ github.event.release.tag_name }}
```

The review then covers exactly what changed since the previous release.

## Other CI systems

The action is a thin wrapper around the CLI. Anywhere with Node 22 and a git history that reaches back to before the sprint:

```bash
npx --yes @guuskeunen/sprint-review generate --json
```

It prints JSON with the paths of the files it wrote (`deck`, `review`, `markdown`, `checks`, `pptx`), the folder (`dir`), the number of themes and checks (`themes`, `checkCount`), and the cost.

### GitLab CI

A ready-to-copy job, with an optional GitLab Pages job, is in [`examples/gitlab-ci.yml`](../examples/gitlab-ci.yml):

```yaml
sprint-review:
  image: node:22
  variables:
    GIT_DEPTH: 0          # the whole history
  rules:
    - if: $CI_PIPELINE_SOURCE == "schedule"
  script:
    - npx --yes @guuskeunen/sprint-review@0 generate --out sprint-review-deck
  artifacts:
    paths: [sprint-review-deck/]
```

Set `ANTHROPIC_API_KEY` as a masked CI/CD variable, and add a pipeline schedule for review day.

## Posting to Slack

Create an [incoming webhook](https://api.slack.com/messaging/webhooks), store it as a secret, and pass `--slack`. The message has the title, the sprint headline and one line per theme, plus a button to the deck when you give its URL:

```yaml
      - uses: guuskeunen/sprint-review@v0
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
          slack: true
          deck-url: https://acme.github.io/spoke/sprint-review/
        env:
          SLACK_WEBHOOK_URL: ${{ secrets.SLACK_WEBHOOK_URL }}
```

## Pull request descriptions

In GitHub Actions the action passes the workflow's `GITHUB_TOKEN`, so pull request titles and descriptions are read automatically (see [`github`](configuration.md#github) in the config). Give the job `pull-requests: read` permission if your repository restricts the token, and `issues: read` for the [issues](configuration.md#issues) they close:

```yaml
permissions:
  contents: read
  pull-requests: read
  issues: read
```

## Screenshots taken in CI

With `screenshots.source: capture`, run `capture` before `generate` and keep the pictures between runs with a cache. When the pictures of today aren't there yet, the review takes them itself (`onReview`), so the browser has to be installed before the action either way:

```yaml
      - uses: actions/cache@v4
        with:
          path: .sprint-review/screenshots
          key: sprint-review-shots-${{ github.run_id }}
          restore-keys: sprint-review-shots-
      - run: npm i -D playwright && npx playwright install --with-deps chromium
      - run: npx @guuskeunen/sprint-review capture
      - uses: guuskeunen/sprint-review@v0
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
          require-screenshots: true
```

A screenshot that could not be taken is a warning in `checks.md`, which the job summary shows. `require-screenshots: true` fails the job instead, so a broken capture is never green. Pictures that were taken but fit no slide stay a warning: a release of changes nobody can see has a deck with icons. `sprint-review doctor` starts the browser to check it works.

With [`screenshots.generate`](screenshots.md#option-5-close-ups-written-at-review-time-generate), the review writes and runs its close-up scripts itself: install your app's packages and Playwright's Chromium before the action, and nothing else. Close-ups are written for a range that ends today, such as a release tagged in the same workflow.

The scripts that worked are kept as examples for the next review's scripts; cache the storage folder so the next run has them:

```yaml
      - uses: actions/cache@v4
        with:
          path: .sprint-review/generated-screenshots
          key: sprint-review-close-ups-${{ github.run_id }}
          restore-keys: sprint-review-close-ups-
      - run: npm ci && npx playwright install --with-deps chromium
        working-directory: web
      - uses: guuskeunen/sprint-review@v0
        with:
          anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}
```

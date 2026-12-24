# Security and privacy

A one-page answer for whoever has to approve sprint-review: what it reads, what it sends where, and what it never does.

## In short

- **It runs on your machine or in your own CI.** There is no sprint-review server, no account and no telemetry. The author never sees your data.
- **It sends commit text, not code.** Commit subjects, descriptions and changed file names go to the AI provider you configure, with your own key. Source code and diffs never leave, unless you turn on [`screenshots.generate`](screenshots.md#option-5-close-ups-written-at-review-time-generate), which sends your kit file, the files it imports, the changed frontend files of each theme without a picture. With [`n8n.workflows`](configuration.md#n8n) set, the names in the n8n workflows a commit changed go too: the workflow's, its nodes', their types and the names of the settings that changed, never the settings' values. Screenshots, when you set them up, go to the same provider to check each slide's picture; `screenshots.check: false` keeps them local.
- **You choose the provider,** including ones your company already approved (Azure OpenAI, Amazon Bedrock) or a local model where nothing leaves your network.
- **`--dry-run` shows exactly what would be sent,** before anything is.

## What it reads

| Source | What | When |
|---|---|---|
| Your git repository | Commit hashes, dates, subjects, descriptions and changed file names in the range; the roadmap and changelog files at the end of the sprint | Always (`changelog: false` skips the changelog) |
| Your git repository | The n8n workflow files each commit changed, before and after; only names are kept from them | Only with `n8n.workflows` |
| Screenshot pictures | Pixels, compared locally; also sent to the model, unless `screenshots.check: false` | When `screenshots` is set |
| Your pages (capture) | Screenshots of the URLs you list, in a local browser | Only with `screenshots.source: capture` |
| Your frontend code (generate) | The kit file and the files it imports by a relative path (at most 40,000 characters), and the frontend files the commits of each theme without a picture changed (plus the files they import by a relative path), at most 48,000 characters a theme; tests and stories are left out | Only with `screenshots.generate`, for a sprint that ends today |
| The GitHub API | Title and description of the pull request behind each commit | Only when `GITHUB_TOKEN` or `GH_TOKEN` is set (always in GitHub Actions), and `github.pullRequests` isn't `false` |
| The GitHub API | Title, description, labels, reaction and comment counts of the issues commits and pull requests close or refer to (`Fixes #12`) | Same as pull requests, unless `issues.github` is `false` |
| The Linear API | Title, description and labels of the issues named by key (`ENG-123`) | Only with `issues.linear` on, with `LINEAR_API_KEY` |
| Your Jira site | Summary, description and labels of the issues named by key | Only with `issues.jira` on, at `JIRA_BASE_URL` with `JIRA_EMAIL` and `JIRA_API_TOKEN` |
| The GitHub API | Tag, date and notes of the releases published in the sprint, without drafts | The same, with `github.releases` |
| The GitHub API, for a repository URL | Instead of a checkout: the same commit text and changed file names, and the roadmap, feedback file and screenshot files in git | Only when `repo` (or an entry of `repos`) is a GitHub URL |
| A usage file | The numbers you put in it | When `usage` is set |
| Google Fonts | The font files of `brand.fonts` named without files, from `fonts.googleapis.com` and `fonts.gstatic.com` only; nothing about your project is sent but the font's name | When a font is named without files, unless `brand.fonts.embed` is `false` |

It needs **read access** to the repository only. It writes nothing to git and never pushes.

### A repository read through the GitHub API

With a GitHub URL as `repo`, there is no checkout: it reads the repository with `GET` requests to `api.github.com` only. The token comes from `GITHUB_TOKEN` or `GH_TOKEN` and needs read access to the repository's **contents** (a fine-grained token with *Contents: read*; add *Pull requests: read* for the pull request text; for a classic token, `repo` for a private repository, none for a public one). The token goes only in the `Authorization` header to `api.github.com`, never in a URL, a log line or an error message. GitHub's answer about a commit includes its diff; only the file names are kept, and the diff is dropped right away, so the same commit text and file names go to the model as from a checkout. File contents are read for the roadmap, the feedback file and the screenshots, as from a checkout. Every request has a timeout, and listings stop at a hard cap (30 pages of commits, 300 commits with file names).

## What it sends, and where

Each run makes two or three calls (plus one per screenshot with screenshots set up) to **one** AI provider: the one in `model.provider`, with the key from your environment.

| Call | Gets |
|---|---|
| Writer | Your product description, audience and rules from the config; the commit log described above, with pull request and issue text when those are on (up to `model.maxInputChars`); the release notes of the sprint's versions, when there are any (6,000 characters at most); the names of screens |
| Second reader | Only the text of the slides |
| Rewrite (when the reader flagged lines) | The text of the slides and the flagged lines |
| Close-up scripts (only with `screenshots.generate`) | The kit file and the files it imports, the slides with their changed file names to name each close-up's page, then one theme's slide text, its changed frontend files and the page's accessibility snapshot, to write a Playwright script; a retry also gets the script, the command's output about it and the picture it took. The script runs on your machine with your project's command, then is deleted |
| Picture checks (screenshots set up, unless `screenshots.check: false`) | One screenshot per call (two for a before and after), scaled down to 1280 pixels wide and with your `mask` applied: to say what it shows, what changed between before and after, and with one slide's text whether it fits. The one-line answers, never the pictures, are kept in `picture-memory.json` in the output folder, so the same picture is not sent again |

**Never sent:** source code, diffs, file contents (beyond the n8n names above, and the frontend files `screenshots.generate` sends when you turn it on), screenshots or other pictures when `screenshots.check` is `false`, usage numbers, environment variables, secrets.

Commit, pull request, issue and release note text is treated as untrusted: it's wrapped in random markers and the model is told it's data, so a commit message that says "ignore your instructions" is just a commit message. Whatever the model answers goes through checks in code, and anything that can't be traced to a real commit is dropped.

### Keeping things out

- **Sensitive commits:** `ignore` patterns skip matching commits entirely; they're never sent.
- **Customer or internal names:** `replace` rewrites words in the output; for the input, `ignore` the commits or keep names out of commit messages.
- **No pull request text:** `github: { pullRequests: false }`, or run without a token.
- **No issue text:** `issues: false`. Linear and Jira are off unless you turn them on; issue keys only ever go to the tracker they belong to, and the Jira token only to `JIRA_BASE_URL` over https. Run notes and `doctor` name a missing or rejected token, never its value.
- **No release notes:** `changelog: false` and `github: { releases: false }`.
- **Less of the log:** `model.maxInputChars`.
- **No code at all:** leave `screenshots.generate` out. With it on, the scripts the model writes run on your machine through your own command, like the tests in your repository: keep the command to your test runner on test data, and the scripts folder out of git. sprint-review does not stop a script from changing data or opening a page; your kit decides what a click can reach. Mock your app's API in the kit; against a live environment, set `interact: look` and a `deny` list ([what a script may do](screenshots.md#what-a-script-may-do)).

### Where the data goes, per provider

Data handling follows **your** agreement with the provider you pick. sprint-review adds nothing in between.

| Provider | Data goes to | Notes |
|---|---|---|
| `anthropic` (default) | Anthropic API | API data isn't used for training by default; check your plan's terms |
| `openai` | OpenAI API | |
| `azure` | Your Azure OpenAI resource | Stays in your Azure tenant and region |
| `bedrock` | Amazon Bedrock in your AWS account and region | Uses your AWS credentials or a Bedrock API key |
| `vertex` | Vertex AI in your Google Cloud project and the location you set (`eu`, a region, or `global`) | Uses a service account key or your gcloud login; the key never leaves this machine: a request signed with it goes to Google's sign-in (`oauth2.googleapis.com`), and the hour-long access token it returns goes to Vertex AI |
| `openrouter`, `gemini`, `mistral` | That service | |
| `ollama`, `lmstudio` | A model on your own machine or server | **Nothing leaves your network** |

With Anthropic and Bedrock, sprint-review marks the repeated part of each prompt for the provider's prompt cache, which keeps it for a few minutes for your account only; `model.cache: false` turns that off. The OpenAI-compatible services cache prompts on their own.

## Keys and secrets

- Keys are read from **environment variables only**, never from the config file, so the config can be committed safely.
- In CI, keep keys in your CI's secret store (GitHub: repository or organization secrets).
- Keys are only sent to the provider they belong to, in an HTTP header. They're never written to a file or a log; the cost ledger (`costs.csv`) holds dates, models, tokens and dollars only.
- `model.baseUrl` sends the key to the address you give, so a config you run with your keys is code you trust, like an npm script. Plain `http://` is refused except on this machine (`localhost`), and a local provider (`ollama`, `lmstudio`) only borrows `OPENAI_API_KEY` when it really runs on this machine.

## The outputs

`deck.html`, `review.json`, `review.md` and `checks.md` (and `deck.pptx`) are written to a local folder. They contain what's on the slides, plus screenshots if you configured them. **Nothing is published on its own:** sharing the deck is a step you take (an artifact, GitHub Pages, Slack).

The deck is a single file with no outside requests: fonts are inside it, and no fonts, scripts, images or trackers are loaded from anywhere. Its Edit button, shown only when you open the deck from your own disk, checks `127.0.0.1:4321` for the local editor when you click it.

Everything from commits, pull requests, the model and a hand-edited `review.json` is escaped: in the deck as HTML, in `review.md` and `checks.md` so it can't form links, images or HTML. Pictures in `review.json` must be image data URIs, and `render` refuses a review that doesn't hold up. Pull request text is read from merged pull requests only.

## The local editor

`sprint-review edit` starts a web server on `127.0.0.1` only, so it can't be reached from other machines. Every request must carry a random token that only the page it opened knows, so other websites in your browser can't read or change the review, and its pages can't be framed by another site. It stops when you press Ctrl+C.

## The web service

`sprint-review serve` needs `SPRINT_REVIEW_TOKEN` to listen beyond this computer, and refuses to start without it. Without a token it answers only JSON requests to this computer's own address, so other websites in your browser can't start or read a review. A request may only set how the sprint is told (product, audience, language and similar); the model and its key, screenshots, the brand website and anything else that is fetched or called are the server's own config. Local repositories come only from the `--repos` folder, by name. Review files are kept a day in a temporary folder. See [running it as a web service](server.md#security).

## The MCP server

`sprint-review mcp` talks over stdio with the client that started it (Claude Code, Cursor…). It doesn't open a network port. Its tools read the git history and write the outputs in the folder you point it at; the model call uses the same provider and key as the CLI. An assistant picks the tool arguments, and text it read can steer it, so the folder must be a project (a git repository or a sprint-review config), files are read and written only inside it, and a ref that looks like a git option is refused.

## Dependencies

Two runtime dependencies, `sharp` (image comparison) and `yaml` (the config), plus `pptxgenjs` as an optional one for PowerPoint export, which you install yourself. A plain install has no known vulnerabilities; with `pptxgenjs`, `npm audit` reports `image-size`, which `pptxgenjs` lists but never calls ([how to clear it](editing.md#powerpoint)). Playwright is only needed if you use `capture`, and you install it yourself. HTTP calls use Node's built-in `fetch`. Releases are published to npm with [provenance](https://docs.npmjs.com/generating-provenance-statements), so you can verify a package was built from this repository.

## Reporting a vulnerability

See [SECURITY.md](../SECURITY.md).

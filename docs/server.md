# Running it as a web service

`sprint-review serve` turns the CLI into a small web service: send it a repository and a range, and it answers with the review. Tools that call other tools over HTTP can then make sprint reviews without a terminal: n8n, Make, Zapier, Power Automate, an internal portal, or a cron job with `curl`.

It runs the same pipeline as `sprint-review generate`: the same writer, the same checks, the same deck.

## Start it

With Docker (Node, git, Chromium and pptxgenjs inside):

```bash
docker build -t sprint-review .
docker run -p 8080:8080 \
  -e SPRINT_REVIEW_TOKEN=$(openssl rand -hex 24) \
  -e GEMINI_API_KEY=... \
  -v "$PWD/sprint-review.config.yml:/work/sprint-review.config.yml:ro" \
  -v "$HOME/code:/repos:ro" \
  sprint-review serve --repos /repos
```

Or with Node:

```bash
SPRINT_REVIEW_TOKEN=... npx @guuskeunen/sprint-review serve --port 8080 --repos ~/code
```

| Option | What it does |
|---|---|
| `--port` | Port (default `8080`, or `PORT`) |
| `--host` | Address to listen on (default `127.0.0.1`; `0.0.0.0` in the Docker image) |
| `--repos <folder>` | Local repositories a request may name, by folder name. Without it, requests send a GitHub URL |
| `--parallel <n>` | Reviews at the same time (default 1); up to 10 more wait in line, more get 429 |
| `-c, --config` | The server's config. Default: `sprint-review.config.yml` in the working folder |

The server checks the model key when it starts, so a missing key fails at once, not on the first request.

## Call it

```bash
curl -X POST http://localhost:8080/reviews \
  -H "Authorization: Bearer $SPRINT_REVIEW_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "repo": "shop",
    "since": "2026-11-17",
    "until": "2026-11-28",
    "config": { "product": { "name": "Spoke", "description": "the planning app of a chain of bike repair shops" }, "audience": "business" }
  }'
```

| Field | What it is |
|---|---|
| `repo` | A folder name inside `--repos`, or a GitHub URL (`https://github.com/acme/shop`, read without a clone) |
| `since`, `until` | The sprint's first and last day. Leave both out for the sprint ending today (`sprint.days`) |
| `from`, `to` | A tag or commit range instead of dates (`v1.4.0` to `v1.5.0`) |
| `config` | Only `product`, `organization`, `audience`, `language`, `goal`, `presenter`, `productPaths`, `ignore` and `sprint`. Everything else (the model and its key, screenshots, brand, what is fetched) is the server's own config, so a caller can't run up another model or make the server fetch a URL |

The answer, when the review is done (often a minute or two):

```json
{
  "id": "6f1c…",
  "status": "done",
  "review": {
    "headline": "The front desk sees a whole customer on one page",
    "themes": [{ "title": "One customer page", "effect": "…", "points": ["…"] }],
    "alsoShipped": ["…"],
    "underTheHood": ["…"],
    "checks": [{ "kind": "dropped", "text": "…", "reason": "…" }],
    "markdown": "# Sprint review\n…",
    "cost": { "usd": 0.04 }
  },
  "files": {
    "deck": "/reviews/6f1c…/deck.html",
    "markdown": "/reviews/6f1c…/review.md",
    "review": "/reviews/6f1c…/review.json",
    "checks": "/reviews/6f1c…/checks.md",
    "pptx": "/reviews/6f1c…/deck.pptx"
  }
}
```

Fetch a file with the same token. `deck.html` is the whole deck in one file: attach it to an email, upload it to Drive or Slack, or host it.

### Not waiting

Some tools stop waiting after 30 to 60 seconds. Add `?wait=false`: the answer is `202` with the `id` at once, and `GET /reviews/<id>` says `waiting`, `running`, `done` (with the review) or `failed` (with `error`). Ask again every 15 seconds or so.

### Answers

| Status | Means |
|---|---|
| 200 | Done: the review and its files |
| 202 | Started (`?wait=false`) |
| 400 | Something in the request is wrong: the message says what |
| 401 | No or wrong token |
| 403 | Without a token: a request to another host name, or from another website |
| 415 | Without a token: a POST that isn't `Content-Type: application/json` |
| 404 | No such repository, or a review older than a day |
| 422 | No commits in the range |
| 429 | Too many reviews waiting |
| 502 | The model refused or failed: the message says why |

`GET /health` answers without a token, for load balancers and Docker's health check.

## From n8n

1. Start the server where n8n can reach it (the same Docker network, or behind your reverse proxy with https).
2. In n8n, create a **Header Auth** credential: name `Authorization`, value `Bearer <your token>`.
3. Import [`examples/n8n-sprint-review.json`](../examples/n8n-sprint-review.json): every other Friday at 15:00 it asks for the review of the last 14 days and posts the headline and themes to Slack. Pick your credentials in the HTTP Request and Slack nodes, and change the repository.

The HTTP Request node waits up to 10 minutes. On n8n Cloud, or with Make or Zapier, use `?wait=false` and a Wait node or loop that asks `GET /reviews/<id>` until it is done.

## Security

- **A token is required** whenever the server listens beyond this computer. It refuses to start on `0.0.0.0` without `SPRINT_REVIEW_TOKEN`. Use a long random one, and https in front of it (a reverse proxy) when it is reachable over a network.
- **Without a token, only this computer.** The server then answers only requests addressed to `127.0.0.1`, `localhost` or `::1` at its own port, refuses requests that come from another website (an `Origin` that isn't the server itself), and takes a POST only as `Content-Type: application/json` (415 otherwise). So a web page open in your browser can't start a review or read one.
- **Requests can't change what is called or fetched.** The model, its key, screenshots, the brand website and the output folder are the server's config; a request that sets them gets 400.
- **Local repositories only from `--repos`**, by folder name: `../`, absolute paths and anything outside that folder are refused. Mount it read-only.
- **Files are kept a day** in a temporary folder, then removed. Every review's files are readable by anyone with the token: one server per team, or per trust boundary.
- **The same data goes to the model** as with the CLI: commit text and file names, never code. See [security](security.md).

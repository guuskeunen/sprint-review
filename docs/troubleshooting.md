# Troubleshooting

Start with `npx @guuskeunen/sprint-review doctor`. It checks the config, the git history (and whether the checkout misses commits of the sprint that `origin/main` or `origin/develop` has), the API key (with Anthropic, OpenAI, Gemini, Mistral and OpenRouter it asks the provider whether the key works and the model exists, which costs nothing; with Vertex AI it signs in and names the account, project and location; Azure, Bedrock and local models are checked for a key or a running server only) and your Node version, and says how to fix each one.

Add `--live` to also try the model, as a run would call it: one tiny tool call, plus one 64x64 picture when screenshots are set up with `screenshots.check` on. It costs a fraction of a cent (nothing with a local model) and says which model answered and how long it took. It catches what a key check can't: a model id the provider doesn't take (such as `gemini-3.1-pro` for `gemini-3.1-pro-preview`), a model that takes no tool calls, one that doesn't read images, and a rate limit or empty quota. Only the configured model is asked, not `model.fallback`, so a wrong id can't hide behind it. Without `--live`, doctor makes no model call. In the MCP server, `check_sprint_review_setup` takes `live: true` for the same check.

```
✓ Live check: gemini-3.6-flash answers through the tool (1.4 s, cost <$0.01)
✓ Live check: gemini-3.6-flash reads images (1.9 s, cost <$0.01)
```

**`fetch failed` after a few minutes:** the answer streams, so a VPN or proxy that drops quiet connections no longer ends a run. If it still happens, the output says which try failed and why; check that `api.anthropic.com` is reachable.

### "This checkout's history starts on …" or "has a shallow history"
The repository was cloned with only part of its history, which is common in CI. A shallow clone is fine as long as it reaches back to before the sprint started (`git clone --shallow-since=<a week before the sprint>`); the error names the date to fetch from. To be safe, fetch everything. In GitHub Actions:

```yaml
- uses: actions/checkout@v4
  with:
    fetch-depth: 0
```

In GitLab CI set `GIT_DEPTH: 0`. Locally: `git fetch --unshallow`.

### "No commits found from … to …"
- Check the dates: `sprint.days` counts back from today, both days included.
- Merge commits are skipped. With squash or rebase merges that's fine. With merge commits, the work is in the merged branch's commits, which are included.
- Commits matching `ignore` are left out.
- In CI, make sure the branch you want is checked out, usually your main branch.

### "… of … commits not read" in checks.md
The sprint is longer than the model reads at once (`model.maxInputChars`). Every product commit still gets a line, so what's left out is usually docs and chores. If product commits are left out too, narrow `productPaths` or `ignore`, or raise `model.maxInputChars` when your model takes more.

### "Only the newest … commits were read"
The sprint has more commits than `limits.commits` (3,000), so its first days are missing. Raise the limit, or leave noise out with `ignore`.

### "Pull requests skipped: no GITHUB_TOKEN or GH_TOKEN"
The repository is on GitHub, but there is no token, so the writer sees only the commit messages and none of the pull request descriptions. Being logged in to `gh` is not enough: its token is in the keychain, not in the environment. Run `export GH_TOKEN=$(gh auth token)`, then `--dry-run` to see how many pull requests are found. An MCP server only gets the environment its config passes to it, so put the token in the server's `env` too. To leave pull requests out on purpose, set `github: { pullRequests: false }`.

### "ANTHROPIC_API_KEY is not set"
Create a key at [console.anthropic.com](https://console.anthropic.com), then `export ANTHROPIC_API_KEY=sk-ant-...` in your shell or add it as a repository secret in CI.

### "Anthropic API 401"
The key is wrong or revoked. The tool doesn't try the fallback model for this.

### "Anthropic API 429" or "529"
Rate limited or overloaded. The tool retries three times with a pause, then tries the fallback model. Run it again a little later if it still fails.

### "The model returned nothing usable"
Every theme and the headline failed the checks, usually because the sprint has only tooling commits. Run with `--dry-run` to see which commits count as product work, and check `productPaths` and `nonProductTypes`.

### A theme I expected is missing
Look in `checks.md`. A point that named no real commit, or broke a rule, was dropped there. A theme that lost all its points was dropped too.

### Everything is under the hood, or "No product changes"
Your `productPaths` probably don't match. They're path prefixes from the repository root, such as `src/` or `apps/web/src/`. Run `--dry-run`: commits marked `[no product code]` didn't match. When no commit in the range matches, the deck says "No product changes" and the run still succeeds; the "No product changes" check in `checks.md` lists the folders the commits changed, so a missing one is easy to spot. `sprint-review doctor` warns about it too.

### "Screenshots not taken" or "No screenshots in the deck" in checks.md
The pictures set up in the config weren't taken, so the deck has only the ones that were there already, or none. The check says why. Most often the browser doesn't start: run `sprint-review doctor`, which starts it, and install it with `npx playwright install --with-deps chromium` (in CI, before the sprint-review step). "Some screenshots not taken" names the pages whose step failed or whose element wasn't found; the log says which. To fail the run instead of making a deck without pictures, set `screenshots.required: true` or pass `--require-screenshots`.

### No before and after slides
- `screenshots.source` must be `git` or `folder`.
- With `git`, `dir` is a path from the repository root, and the PNGs must have changed during the sprint.
- A screen only gets a slide when the AI could say what changed. Tiny changes are skipped.
- Every screen looks changed because of the menu? Set `ignore.left` and `ignore.top`.

### The labels are in English but my content isn't
The fixed labels ship in English, Dutch, German, French and Spanish. For other languages, override them with `labels`. See [configuration](configuration.md#labels).

### The logo doesn't show
`brand.logo` must point to a PNG, JPG, SVG, WebP or GIF, relative to the config file. `doctor` checks that it exists.

### Still stuck?
[Open an issue](https://github.com/guuskeunen/sprint-review/issues) with the output of `doctor` and `--dry-run`. Leave out anything private.

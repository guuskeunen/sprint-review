# Models and providers

sprint-review works with any model that can answer in a fixed JSON shape. Claude is the default because it writes the best slides; the others are there for choice, cost and privacy.

## Which to pick

| Situation | Use |
|---|---|
| Best slides, simplest setup | `anthropic` (default), Claude Opus with Sonnet as fallback |
| Your company already has Claude through AWS | `bedrock` |
| Your company already has Azure OpenAI | `azure` |
| Gemini through Google Cloud, or data that must stay in a region | `vertex` |
| One key for many models, or comparing them | `openrouter` |
| Nothing may leave your network | `ollama` or `lmstudio` |

## Tested models

What "tested" means here, honestly:

- **Verified:** run end to end against the real service with this version.
- **Code tested:** the request and answer handling are covered by the test suite against recorded or fake responses, but not yet run against the live service. These should work; please [report how it went](https://github.com/guuskeunen/sprint-review/issues/new?title=Model%20report:%20).

| Provider | Model | Status | Quality of the slides |
|---|---|---|---|
| `anthropic` | `claude-opus-5-5` | The default. Verified: benchmark 100/100, live runs on 80 and 294 commits | Best: clear themes, good effect sentences. About $0.30 a review |
| `anthropic` | `claude-sonnet-5-5` | The fallback. Verified: benchmark 100/100, live runs on 80 and 294 commits | Very good. About $0.20 a review |
| `bedrock` | Claude through Bedrock | Code tested; request signing checked against AWS's official test vector | Same as Claude directly |
| `openai` | `gpt-6.2-sol` | Verified: benchmark 97/100, live runs on 80 and 294 commits (in JSON mode: it takes no tools with reasoning on Chat Completions) | Very good |
| `openai` | `gpt-5.4-mini` | Verified: benchmark 87/100, live runs | Plainer: fewer themes, more lines the reader flags. Fast |
| `openai`, `azure` | Other GPT models | Code tested | Expected good |
| `openrouter` | Any | Code tested | Depends on the model |
| `gemini` | `gemini-3.6-flash` | Verified: benchmark 100/100, live runs on 80 and 294 commits | Good, and the cheapest: about $0.02 a review. Thinner on long ranges |
| `gemini` | Other Gemini models | Code tested | Expected good |
| `vertex` | Gemini through Vertex AI | Code tested; the endpoint and settings are the ones `gemini` uses through Vertex | Same as Gemini directly |
| `mistral` | Mistral models | Code tested | Expected decent |
| `ollama`, `lmstudio` | Qwen, Llama, Mistral and others, 30B+ recommended | Code tested | Works, but plainer: fewer and flatter themes |

Whatever the model, every answer goes through the same checks: a point that can't be traced to a real commit is dropped, word limits hold, tooling goes under the hood. A weaker model gives a plainer deck, not a wrong one.

Tried a model? Open an issue with the provider, model and how the deck read, and it goes in this table.

## Setup per provider

Keys always come from environment variables, never from the config.

### Anthropic (default)

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

No config needed. To pick another model: `model: { name: claude-sonnet-5-5 }`.

### Amazon Bedrock

```yaml
model:
  provider: bedrock
  name: us.anthropic.claude-opus-5-5-v1:0   # your model or inference profile id, from the Bedrock console
  region: eu-central-1                      # or set AWS_REGION
```

Credentials, one of:

- a **Bedrock API key**: `export AWS_BEARER_TOKEN_BEDROCK=...` (simplest; create one in the Bedrock console)
- **AWS access keys**: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and, for temporary credentials, `AWS_SESSION_TOKEN`. This is what `aws-actions/configure-aws-credentials` sets in GitHub Actions, so OIDC roles work.

Your account needs access to the model in that region (Bedrock console → Model access).

### OpenAI

```yaml
model: { provider: openai, name: gpt-5.1 }
```

```bash
export OPENAI_API_KEY=sk-...
```

### Azure OpenAI

```yaml
model:
  provider: azure
  name: my-deployment                                   # your deployment name
  baseUrl: https://my-resource.openai.azure.com/openai/v1
```

```bash
export AZURE_OPENAI_API_KEY=...
```

### OpenRouter

```yaml
model: { provider: openrouter, name: anthropic/claude-sonnet-5.5 }
```

```bash
export OPENROUTER_API_KEY=sk-or-...
```

### Google Gemini

```yaml
model: { provider: gemini, name: gemini-3.6-flash }
```

Gemini is asked to think at low effort: its thinking counts against `maxTokens`, and at its default effort it could use up the room before it wrote the slides.

```bash
export GEMINI_API_KEY=...
```

Use the exact id Google lists: preview models end in `-preview` (`gemini-3.1-pro-preview`, not `gemini-3.1-pro`). `sprint-review doctor --live` tries the model once for a fraction of a cent, so a wrong id shows before a run.

### Google Vertex AI

Gemini through your Google Cloud project, signed in with a service account. Choose the location to keep the data in a region: `eu` or `us` (multi-regions), a region such as `europe-west4`, or `global` (the default).

```yaml
model:
  provider: vertex
  name: gemini-3.8-flash
  project: acme-prod        # or set GOOGLE_CLOUD_PROJECT; default: the key file's project
  location: eu              # or set GOOGLE_CLOUD_LOCATION; default global
```

```bash
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account-key.json
```

Without `GOOGLE_APPLICATION_CREDENTIALS`, the login of `gcloud auth application-default login` is used. The service account needs the **Vertex AI User** role in the project. sprint-review gets its own access token from the key and gets a new one before the hour is up, so a long run doesn't fail when the first token expires.

Not every model is offered in every location: in `eu`, Gemini Pro models answer 404 and Flash models work. `sprint-review doctor` signs in for free and says which account, project and location it uses; `doctor --live` tries the model there for a fraction of a cent. Use the model's Gemini name (`gemini-3.8-flash`); the `google/` prefix Vertex wants is added for you. The cost is counted at the Gemini API's list price; set `model.price` if your contract differs.

In GitHub Actions, sign in with the key before the sprint-review step. `google-github-actions/auth` writes the key to a file and sets `GOOGLE_APPLICATION_CREDENTIALS`, and nothing more is needed: no access token, and so no IAM Service Account Credentials API.

```yaml
      - uses: google-github-actions/auth@v3
        with:
          credentials_json: ${{ secrets.VERTEX_SERVICE_ACCOUNT_KEY }}
      - uses: guuskeunen/sprint-review@v0
```

Workload identity federation (`workload_identity_provider` instead of a key) makes a different kind of credentials file, which sprint-review can't use yet.

### Mistral

```yaml
model: { provider: mistral, name: mistral-large-latest }
```

```bash
export MISTRAL_API_KEY=...
```

### Ollama (local)

```bash
ollama pull qwen3:32b
OLLAMA_CONTEXT_LENGTH=32768 ollama serve     # a large context window matters
```

```yaml
model: { provider: ollama, name: "qwen3:32b" }
```

No key needed. Run `sprint-review doctor` to check that Ollama answers and the model is there, and `doctor --live` to check that it answers through the tool and, with `screenshots.check`, reads images.

### LM Studio (local)

Load a model, start the server (Developer tab), then:

```yaml
model: { provider: lmstudio, name: qwen3-32b }
```

### Any other OpenAI-compatible endpoint

A gateway, vLLM, LiteLLM, Groq, Together, DeepSeek…

```yaml
model:
  provider: openai
  name: the-model
  baseUrl: https://my-gateway.example.com/v1
```

## Prompt caching

One run asks the model several times: the writer (and once more if its first answer was unusable), the reader, the rewrite, and one call per screenshot. Where a provider caches prompts, the part that is sent again is billed at a fraction of the input price.

| Provider | How | What is marked |
|---|---|---|
| `anthropic` | `cache_control` breakpoints, cached for five minutes | The system prompt (with the tool before it) on every call; on the writer also the end of its messages, the commit log included, since a retry sends exactly the same |
| `bedrock` | `cachePoint` blocks, in the same places | Only for Claude and Amazon Nova; other models reject them and get none. An application inference profile ARN does not name its model, so it gets none either |
| OpenAI, Gemini, Vertex AI, Azure and the other compatible services | Automatic, by prefix | Nothing to mark: the system prompt always comes first |

The cache only works for a prefix that is long enough (about a thousand tokens or more, by model) and is identical up to the mark. The writer's system prompt and tool clear that; the reader's and the screenshot calls' prompts are short, so they are usually sent uncached at no extra charge. The calls use different tools and system prompts, so they don't share a cache with each other: the saving is on a writer retry, on a fallback to JSON mode, and on running the same range again within five minutes.

The ledger prices cached input apart. Anthropic and Claude on Bedrock: writing to the cache costs 1.25 times the input price, reading 0.1 times. Amazon Nova: reading 0.25 times, writing at the input price. The OpenAI-compatible services charge nothing extra to write; reading is estimated at 0.25 times the input price for Gemini (also on Vertex AI), 0.1 times for OpenAI and Azure and 0.5 times for the others, since it differs per model. Set `model.price.cacheRead` (and `cacheWrite`) for the exact price.

Writing to the cache costs a little more than a plain call, so a run that never repeats a prefix pays slightly more (a quarter extra on the writer's input for Anthropic). Turn it off with `model.cache: false`, also for a gateway or an older Bedrock model that rejects cache marks.

## Settings for smaller and local models

| Setting | What it does |
|---|---|
| `model.mode: json` | Ask for JSON matching the schema instead of forcing a tool call. The default for Ollama and LM Studio; try it for any server whose tool calling is unreliable. |
| `model.maxInputChars` | How much of the commit log the model gets. Default 120,000 characters, 24,000 for local models. A longer sprint is fitted to it, every product commit first; `checks.md` counts what was left out. |
| `model.maxTokens` | Room for the answer, thinking included. Default 16,000. |
| `model.fallback` | A second model when the first fails. Default Sonnet for Anthropic, none for others. |

If a model answers in text instead of through the tool, sprint-review looks for the JSON in its answer and checks it like any other. Local models are slow: a run can take several minutes.

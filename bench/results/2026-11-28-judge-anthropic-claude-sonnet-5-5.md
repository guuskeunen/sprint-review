# Blind judge: anthropic claude-sonnet-5-5

sprint-review against asked directly: **0 wins, 0 ties, 3 losses** over 3 repositories; against asked directly + PRs pasted: **0 wins, 0 ties, 3 losses** over 3 repositories. A win needs both orders.

| Repository | Against | A/B (sprint-review is A) | B/A (sprint-review is B) | Result | Unsupported lines (sprint-review / other) | Clarity | Coverage |
|---|---|---|---|---|---|---|---|
| excalidraw | asked directly | asked directly | asked directly | **loss** | 1 / 0 | 4 / 4 | 3 / 5 |
| excalidraw | asked directly + PRs pasted | asked directly + PRs pasted | asked directly + PRs pasted | **loss** | 1 / 0.5 | 4 / 4 | 3 / 5 |
| outline | asked directly | asked directly | asked directly | **loss** | 1 / 0 | 4.5 / 4 | 3 / 5 |
| outline | asked directly + PRs pasted | asked directly + PRs pasted | asked directly + PRs pasted | **loss** | 1 / 0 | 5 / 4 | 2.5 / 5 |
| plausible | asked directly | asked directly | asked directly | **loss** | 0 / 1 | 4 / 4 | 1 / 5 |
| plausible | asked directly + PRs pasted | asked directly + PRs pasted | asked directly + PRs pasted | **loss** | 0 / 0 | 4 / 4 | 1 / 5 |

### excalidraw: sprint-review against asked directly

- A/B (Deck A is sprint-review): preferred asked directly: "Deck B leads with the biggest user-facing feature (the minimap) and covers more of the changes, including the undo/redo fix, drag-to-wrap text and keyboard zoom, in plain language, while Deck A's headline skips the minimap and it omits several changes."
- B/A (Deck A is asked directly): preferred asked directly: "Deck A has an accurate headline and covers more of the sprint's important changes (minimap, text editing, flowcharts, frames, undo/redo, 404 and promo banner), while Deck B frames the sprint as text-only and leaves out several changes."
- Not supported in sprint-review: "A frame around a selection also holds items inside selected shapes"

### excalidraw: sprint-review against asked directly + PRs pasted

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted: "Deck B covers more of the important changes (minimap behaviour, text resizing from the sides, undo/redo ordering, collaboration merging, tracking tags) and explains their value in plain language, while Deck A is accurate but thinner and has one slightly garbled line."
- B/A (Deck A is asked directly + PRs pasted): preferred asked directly + PRs pasted: "Deck A covers far more of the important changes in plain business language, including the minimap, the text-resize and zoom work, collaboration safety and undo/redo, while its only clear overreach is a speculative SEO benefit; Deck B omits several major items and misstates the frame-wrapping change."
- Not supported in sprint-review: "A frame around a selection also holds items inside selected shapes"
- Not supported in asked directly + PRs pasted: "Mistyped or missing web addresses now show a proper 404 page instead of the editor. This is better for search engines and for returning visitors."

### outline: sprint-review against asked directly

- A/B (Deck A is sprint-review): preferred asked directly: "Deck B covers far more of the two weeks' user-facing changes (sharing controls, guest restrictions, settings autosave, auth reconnect, upsell pages, Greek, mobile fixes) and all its claims trace to the evidence, while Deck A is clear but omits many of these and has one unsupported maintenance claim."
- B/A (Deck A is asked directly): preferred asked directly: "Deck A covers nearly all the user-facing changes (sharing controls, guest restrictions, authentication reconnect, upsell pages, Greek, mobile fixes) with every line supported, while Deck B omits many of them and includes one claim the evidence doesn't back."
- Not supported in sprint-review: "Dependencies and tooling are updated regularly and tested automatically"
- Not supported in sprint-review: "Copying the page link keeps your chosen search filters"

### outline: sprint-review against asked directly + PRs pasted

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted: "Deck B covers far more of the user-facing changes (sharing and permissions, auth provider reconnect, settings autosave, mobile fixes, Greek, reliability fixes) in business-friendly groupings and keeps its claims supported by the evidence, while Deck A is cleaner but omits many changes and includes one unsupported claim."
- B/A (Deck A is asked directly + PRs pasted): preferred asked directly + PRs pasted: "Deck A covers far more of the user-facing work (sharing controls, provider reconnect, guest limits, settings auto-save, mobile fixes, upsell pages) and every line is supported by the evidence, while Deck B is easy to read but omits much of the sprint and includes an unsupported search-filter claim."
- Not supported in sprint-review: "Copying the page link keeps your chosen search filters"

### plausible: sprint-review against asked directly

- A/B (Deck A is sprint-review): preferred asked directly: "Deck B covers the main user-facing changes (MCP, signups, billing and pricing, deletion notices, UI fixes, API logging) and the technical work in plain language, with only one embellished line, while Deck A has a single section, an empty technical list, and a headline claim its body never backs up."
- B/A (Deck A is asked directly): preferred asked directly: "Deck A covers the main user-facing changes (MCP and ChatGPT, disposable-email signup blocking, invite limits, deletion dates, pricing invoices, table fixes, API logging, Paddle groundwork) in plain language, while Deck B lists only a few MCP points and leaves its technical section empty."
- Not supported in asked directly: "We now record requests made with API keys, including failed ones, and keep them for 3 months. This will help support and sales see how teams use the API."
- Not supported in asked directly: "This will help support and sales see how teams use the API."

### plausible: sprint-review against asked directly + PRs pasted

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted: "Deck B covers the sprint's main business-relevant changes (ChatGPT/MCP, invoice pricing, deletion-date notices, signup and invite abuse protections, API request log, Paddle Billing groundwork) in plain language that the evidence supports, while Deck A lists only the AI-assistant theme and leaves its technical section empty."
- B/A (Deck A is asked directly + PRs pasted): preferred asked directly + PRs pasted: "Deck A covers the main user-facing changes (ChatGPT/MCP, disposable-email signup block, invite rate limit, invoice pricing, deletion dates, table fixes, API logging, Paddle groundwork) in plain language that the evidence supports, while Deck B covers only the AI assistant item and leaves its technical section empty."

## The same reader and the slide fit, on these decks

Not judged: the same second reader and the same fit measures as `--compare`, on the decks the judge read.

| Repository | Way | Reader stumbles |
|---|---|---|
| excalidraw | sprint-review | 9 |
| excalidraw | asked directly | 11 |
| excalidraw | asked directly + PRs pasted | 13 |
| outline | sprint-review | 5 |
| outline | asked directly | 8 |
| outline | asked directly + PRs pasted | 16 |
| plausible | sprint-review | 3 |
| plausible | asked directly | 9 |
| plausible | asked directly + PRs pasted | 8 |

| Case | Way | Words/point | Points over 16 words | Titles over the limit | Code terms | Ticket/PR numbers |
|---|---|---|---|---|---|---|
| excalidraw | sprint-review | 11.1 | 0/16 | 0 | 0 | 0 |
| excalidraw | asked directly | 19.2 | 8/12 | 4 | 0 | 0 |
| excalidraw | asked directly + PRs pasted | 22.6 | 10/14 | 3 | 1 | 0 |
| outline | sprint-review | 10.4 | 0/18 | 0 | 0 | 0 |
| outline | asked directly | 15.9 | 10/21 | 1 | 0 | 0 |
| outline | asked directly + PRs pasted | 20 | 13/19 | 4 | 0 | 0 |
| plausible | sprint-review | 9.7 | 0/3 | 0 | 0 | 0 |
| plausible | asked directly | 17.5 | 7/13 | 4 | 0 | 0 |
| plausible | asked directly + PRs pasted | 20.3 | 8/12 | 6 | 0 | 0 |

## The input

| Repository | Range | Read on | Commits | Pull requests | Same as pinned |
|---|---|---|---|---|---|
| excalidraw/excalidraw | 2026-11-09 to 2026-11-22 | 9c2e462 | 16 (9c2e462 to 1440f2d) | 15 | yes |
| outline/outline | 2026-11-09 to 2026-11-22 | ee3c88b | 127 (ee3c88b to 3402c2a) | 40 | yes |
| plausible/analytics | 2026-11-09 to 2026-11-22 | 418da46 | 34 (418da46 to 021c419) | 11 | yes |

Both ways read the same commits through sprint-review's GitHub reader. sprint-review ran its real pipeline (pull requests on; issues, releases, the changelog and screenshots off). The direct ask got the commits as a `git log --stat`-style paste and the same request as in `--compare`. The judge, the same model told it is an independent reviewer, got the commit log and the pull requests as evidence and the two decks as plain text under neutral names, and was asked twice with the decks swapped. See docs/benchmark.md for the prompt and its limits.

Spent: about $1.48 in 36 calls; estimated before the run: 36 calls, about 321,868 input and 38,400 output tokens with claude-sonnet-5-5: about $1.03.

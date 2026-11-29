# The whole job: anthropic claude-sonnet-5-5

sprint-review against by hand in a chat: **0 wins, 1 ties, 3 losses** over 4 cases. A win needs both orders.

## The verdict

| Case | A/B (sprint-review is A) | B/A (sprint-review is B) | Result | Unsupported (sprint-review / by hand) | Clarity | Visual quality | Real screens | Coverage |
|---|---|---|---|---|---|---|---|---|
| bike-shop-screens | by hand in a chat | by hand in a chat | **loss** | 4 / 4.5 | 4 / 3 | 3 / 4.5 | 3 / 5 | 4 / 5 |
| excalidraw | by hand in a chat | by hand in a chat | **loss** | 0 / 0.5 | 4.5 / 4.5 | 4 / 4 | no screenshots | 3 / 5 |
| outline | by hand in a chat | by hand in a chat | **loss** | 0 / 0 | 4 / 4 | 4 / 4 | no screenshots | 3 / 5 |
| plausible | sprint-review | by hand in a chat | **tie** | 0.5 / 1.5 | 4.5 / 3.5 | 4 / 2.5 | no screenshots | 3 / 5 |

### bike-shop-screens

- A/B (Deck A is sprint-review): preferred by hand in a chat: "Deck B uses the product's Fraunces and Source Sans fonts, logo and real screens beside the points they illustrate, and covers every shipped change. Deck A uses the wrong fonts, has three icon-only content slides, and claims that columns were dropped on the phone list, which the evidence doesn't show."
- B/A (Deck A is by hand in a chat): preferred by hand in a chat: "Deck A is on-brand (Fraunces, Source Sans, teal, logo), uses real screens well and covers every user-facing change in plain language, whereas Deck B is generic, mostly icon slides, with a weak before/after treatment and some unsupported claims."
- Not supported in sprint-review: "The list drops Status and Ready columns; each customer row gains a second line."
- Not supported in sprint-review: "Status labels next to the bar can be used to filter the repairs list by status"
- Not supported in sprint-review: "Today, Tomorrow and This week tabs and a search box replace the three filter groups"
- Not supported in sprint-review: "Which paper tickets would you rather photograph than type in?"
- Not supported in sprint-review: "A photo of a handwritten ticket can replace some of the typing."
- Not supported in sprint-review: "Header shows a 'Regular customer' badge and summary; contact buttons are now icons."
- Not supported in by hand in a chat: "Bike service dates to know who is due"
- Not supported in by hand in a chat: "See which channels a customer uses"
- Not supported in by hand in a chat: "Long histories stay short: the latest three entries show, with “Show more” for the rest."
- Not supported in by hand in a chat: "Swipe sideways to see the other columns, instead of squeezing everything in."
- Not supported in by hand in a chat: "Customer and job stay easy to read in the list of open repairs."
- Not supported in by hand in a chat: "No more checking three places to see what a customer has bought or had fixed."
- Not supported in by hand in a chat: "The status counts are also calculated more efficiently behind the scenes."

### excalidraw

- A/B (Deck A is sprint-review): preferred by hand in a chat: "Deck B covers nearly every change in the evidence (collab edits, undo stacking, banner tracking tags, 404 details) and adds per-audience talking points plus a flagged Alt+M conflict, while Deck A is clean but leaves out several notable changes and offers nothing tailored to marketing, sales or support."
- B/A (Deck A is by hand in a chat): preferred by hand in a chat: "Deck A covers nearly all 16 PRs accurately, with PR numbers, tracking-tag details for marketing, the 404 change for support, and a flag to confirm the Alt+M minimap shortcut, while Deck B is cleaner but thinner and leaves out most business-relevant detail."
- Not supported in by hand in a chat: "Smoother large drawings help demos of big boards."

### outline

- A/B (Deck A is sprint-review): preferred by hand in a chat: "Deck B covers far more of the real changes (auth reconnect, Copilot/MCP, export and notification fixes, performance numbers) and tailors them to marketing, sales and support with team tags and a customer-says cheat sheet, and I found nothing in it that the evidence contradicts, while Deck A is accurate but leaves many notable changes out."
- B/A (Deck A is by hand in a chat): preferred by hand in a chat: "Deck A covers nearly every user-visible change (share expiry, search, table filters, notifications, auth reconnect, upsell pages, mobile, locale size, MCP, security) with audience tags and a support/sales cheat sheet, and all of it checks out against the commits and PRs, whereas Deck B is cleaner but leaves out many changes that matter to marketing, sales and support."

### plausible

- A/B (Deck A is sprint-review): preferred sprint-review: "Deck A is clean, plain-language and tells the user-visible story with every claim supported, while Deck B covers more but has several slides that overflow and clip content, plus some technical jargon and a few overstated talking points."
- B/A (Deck A is by hand in a chat): preferred by hand in a chat: "Deck A covers every major change in the evidence (ChatGPT/MCP fix, Paddle Billing groundwork, SSRF and SSO hardening, API request log, housekeeping) with accurate figures and team-specific talking points, while Deck B is cleaner but skips the security hardening and most of the billing and API work."
- Not supported in sprint-review: "Tests now check the MCP connection against the official suite; tool updates"
- Not supported in by hand in a chat: "Stricter SSO verification"
- Not supported in by hand in a chat: "Enterprise feature list is easier to scan"
- Not supported in by hand in a chat: "Failed billing events can be replayed"

## The effort

Not judged. Human steps are an estimate (see docs/benchmark.md); machine time and cost are measured on this run.

| Case | Way | Human steps | Machine time | Model calls | Tokens in / out | Cost |
|---|---|---|---|---|---|---|
| bike-shop-screens | sprint-review | 1 (0 when scheduled) | 49.3 s | 11 | 23,411 / 6,500 | $0.12 |
| bike-shop-screens | by hand in a chat | 8 (estimate) | 91.1 s | 1 | 4,678 / 13,309 | $0.14 |
| excalidraw | sprint-review | 1 (0 when scheduled) | 53.2 s | 3 | 17,248 / 7,704 | $0.12 |
| excalidraw | by hand in a chat | 6 (estimate) | 95 s | 1 | 12,527 / 14,947 | $0.17 |
| outline | sprint-review | 1 (0 when scheduled) | 65.5 s | 3 | 38,483 / 9,016 | $0.18 |
| outline | by hand in a chat | 6 (estimate) | 99.7 s | 1 | 40,128 / 15,113 | $0.23 |
| plausible | sprint-review | 1 (0 when scheduled) | 51.5 s | 3 | 18,589 / 6,470 | $0.11 |
| plausible | by hand in a chat | 6 (estimate) | 73.2 s | 1 | 17,230 / 11,700 | $0.15 |

By hand, for bike-shop-screens: (1) collect the git log of the sprint, (2) export the screenshots of the changed screens, (3) look up the brand: color, logo, font names, (4) write the request, (5) paste the log and attach the pictures, (6) save the answer as an HTML file, (7) drop the pictures into the placeholders, (8) open it and check it.

## The rendered decks

Not judged. Measured on the slides taken (1280 x 720, at most 12), by the same rule for both: see docs/benchmark.md. Overflow: visible text partly outside the window or the slide. Small text: under 24 px on a 1920 x 1080 screen, so under 16 px at 1280 x 720.

| Case | Way | Slides (taken / in the deck) | Found by | Overflowing | Small text | Screenshots shown | Brand color on | Pictures dropped in |
|---|---|---|---|---|---|---|---|---|
| bike-shop-screens | sprint-review | 11 / 11 | `.slide` | 0 | 0 | 6 | 11 of 11 slides | n/a |
| bike-shop-screens | by hand in a chat | 10 / 10 | `.slide` | 0 | 0 | 4 | 10 of 10 slides | 15 |
| excalidraw | sprint-review | 9 / 9 | `.slide` | 0 | 0 | 0 | no brand color | n/a |
| excalidraw | by hand in a chat | 12 / 12 | `.slide` | 0 | 12 | 0 | no brand color | 0 |
| outline | sprint-review | 9 / 9 | `.slide` | 0 | 0 | 0 | no brand color | n/a |
| outline | by hand in a chat | 12 / 14 | `.slide` | 0 | 12 | 0 | no brand color | 0 |
| plausible | sprint-review | 9 / 9 | `.slide` | 0 | 0 | 0 | no brand color | n/a |
| plausible | by hand in a chat | 11 / 11 | `.slide` | 1 | 9 | 0 | no brand color | 0 |

## The input

| Case | Kind | Range | Commits | Pull requests | Screenshots | Brand |
|---|---|---|---|---|---|---|
| bike-shop-screens | sample | 2026-11-03 to 2026-11-16 | 8 | 0 | 4 | color, logo, heading font, body font |
| excalidraw | real repository | 2026-11-09 to 2026-11-22 | 16 | 15 | 0 | none |
| outline | real repository | 2026-11-09 to 2026-11-22 | 127 | 40 | 0 | none |
| plausible | real repository | 2026-11-09 to 2026-11-22 | 34 | 11 | 0 | none |

sprint-review ran its real pipeline and its deck.html was taken as it is. By hand in a chat: one message with the git log, the pull requests, the after-screenshots and the brand, in a person's own words, one answer as an HTML file, the pictures dropped into its placeholders, nothing checked or rewritten. The judge, the same model unless set otherwise, told it is an independent reviewer, got the evidence and both decks as slide pictures under neutral names, twice with the decks swapped. See docs/benchmark.md for both prompts and the limits.

Spent: about $2.08; estimated before the run: 36 calls, about 548,947 input and 80,800 output tokens with claude-sonnet-5-5: about $1.91.

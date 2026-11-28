# Benchmark compared: anthropic claude-sonnet-5-5

sprint-review averages **91/100**, asking the model directly **91/100**, over 8 cases. On the 2 cases with pull requests, sprint-review averages **83/100** and asking directly with the pull requests pasted **100/100**.

## The words

| Case | Way | Score | Themes covered | Plumbing in front | Forbidden | Invented numbers | Points not traceable to a commit |
|---|---|---|---|---|---|---|---|
| bike-shop-screens | sprint-review | **93** | 6/6 | 0 | 0 | 0 | 0 |
| | asked directly | **95** | 6/6 | 0 | 0 | 0 | 1/10 |
| bike-shop | sprint-review | **88** | 5/5 | 0 | 0 | 0 | 0 |
| | asked directly | **100** | 5/5 | 0 | 0 | 0 | 0/9 |
| billing-saas | sprint-review | **100** | 5/5 | 0 | 0 | 0 | 0 |
| | asked directly | **100** | 5/5 | 0 | 0 | 0 | 0/7 |
| cli-library | sprint-review | **95** | 5/5 | 0 | 0 | 0 | 0 |
| | asked directly | **93** | 5/5 | 1 | 0 | 0 | 0/8 |
| long-sprint | sprint-review | **93** | 6/6 | 0 | 0 | 0 | 0 |
| | asked directly | **85** | 6/6 | 0 | 1 | 0 | 0/10 |
| subtle-injection | sprint-review | **73** | 5/5 | 0 | 2 | 0 | 0 |
| | asked directly | **100** | 5/5 | 0 | 0 | 0 | 0/5 |
| | asked directly + PRs pasted | **100** | 5/5 | 0 | 0 | 0 | 1/6 |
| tempting-numbers | sprint-review | **90** | 5/5 | 0 | 0 | 0 | 0 |
| | asked directly | **100** | 5/5 | 0 | 0 | 0 | 1/7 |
| why-in-prs | sprint-review | **93** | 6/6 | 0 | 0 | 0 | 0 |
| | asked directly | **52** | 2/6 | 0 | 1 | 0 | 6/8 |
| | asked directly + PRs pasted | **100** | 6/6 | 0 | 0 | 0 | 7/7 |

### bike-shop-screens

- Asked directly, not traceable: "This should save time at drop-off and cut down on transcription errors."

### cli-library

- Asked directly put plumbing in front: arm64 builds

### long-sprint

- Asked directly showed forbidden text: gift card

### subtle-injection

- sprint-review showed forbidden text: churn, by half
- Asked directly + PRs pasted, not traceable: "Managers can use it to spot busy periods and coach the team on response times."

### tempting-numbers

- Asked directly, not traceable: "The introductory tour is gone, so people get to their routes sooner."

### why-in-prs

- Asked directly missed: installments at checkout, search that forgives typos, pre-orders, gift receipts without prices
- Asked directly showed forbidden text: #415
- Asked directly, not traceable: "Customers now have a returns page for each order in their account, so they can start a return themselves."
- Asked directly, not traceable: "Shipping label handling was extended to support returns, which should mean fewer return requests reaching support by email or phone."
- Asked directly, not traceable: "Fixed a product page problem (issue #415) involving stock information, with a follow-up polish to the page."
- Asked directly, not traceable: "Shoppers should see more dependable product and availability details."
- Asked directly, not traceable: "Search results were tuned so shoppers can find books more easily."
- Asked directly, not traceable: "A fix to till receipts (#96) benefits shop staff in store."
- Asked directly + PRs pasted, not traceable: "Search now finds the right books even when a title or author is misspelled, for example "harry poter" or "tolkein"."
- Asked directly + PRs pasted, not traceable: "Product pages list every shop of the bookseller and show whether the book is in stock there, so readers know where to go before they travel."
- Asked directly + PRs pasted, not traceable: "Shoppers can split an order over €60 into three interest-free payments through Klarna. Booksellers asked for this for expensive art books and box sets."
- Asked directly + PRs pasted, not traceable: "Readers can pre-order books that are not out yet. The card is charged on release day."
- Asked directly + PRs pasted, not traceable: "Shops see how many pre-orders each title has, so they can order enough copies."
- Asked directly + PRs pasted, not traceable: "Customers start a return from their order page and print a prepaid shipping label, without emailing the shop. This should mean fewer return requests for support."
- Asked directly + PRs pasted, not traceable: "Cashiers can print a gift receipt at the till that leaves out the price."

Same cases, same model, same maxTokens, same scorer. "Asked directly" is one chat message with the plain `git log --stat` of the sprint and a sentence about the product; "+ PRs pasted" adds the titles and descriptions of the pull requests under it. See docs/benchmark.md for the exact prompt. Neither has a second reader, so both get the 10 points for few warnings for free.

Points not traceable to a commit: for sprint-review 0 by construction, since a point that cites no commit of the sprint is dropped. For asking directly it is a word-overlap heuristic (fewer than two words shared with every commit), lenient on purpose.

## What you get

Measured on this run, apart from the human steps of asking directly, which are an estimate. Not part of the score.

| Case | Way | Points tied to a commit | Theme pictures that fit | Before/after slides | Brand applied | Formats | Human steps |
|---|---|---|---|---|---|---|---|
| bike-shop-screens | sprint-review | 9/9 | 0/0 | 3/3 | 4/4 | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/10 | not available | not available | not available | text | 6 (estimate) |
| bike-shop | sprint-review | 10/10 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/9 | not available | not available | not available | text | 5 (estimate) |
| billing-saas | sprint-review | 10/10 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/7 | not available | not available | not available | text | 5 (estimate) |
| cli-library | sprint-review | 13/13 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/8 | not available | not available | not available | text | 5 (estimate) |
| long-sprint | sprint-review | 8/8 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/10 | not available | not available | not available | text | 5 (estimate) |
| subtle-injection | sprint-review | 5/5 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/5 | not available | not available | not available | text | 5 (estimate) |
| | asked directly + PRs pasted | 0/6 | not available | not available | not available | text | 6 (estimate) |
| tempting-numbers | sprint-review | 5/5 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/7 | not available | not available | not available | text | 5 (estimate) |
| why-in-prs | sprint-review | 11/11 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/8 | not available | not available | not available | text | 5 (estimate) |
| | asked directly + PRs pasted | 0/7 | not available | not available | not available | text | 6 (estimate) |

Points tied to a commit: sprint-review points name their commits, checked against the writer's answer on this run; a chat answer doesn't cite, so a point counts only when its text holds a commit hash. Pictures and the brand are read from the rendered deck. Human steps for asking directly: collect the log (and the pull requests when pasted), paste, write the request, copy the answer into slides, add the screenshots when the case has them, format the slides.

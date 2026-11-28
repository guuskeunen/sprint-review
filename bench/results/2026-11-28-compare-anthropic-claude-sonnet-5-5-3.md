# Benchmark compared: anthropic claude-sonnet-5-5

sprint-review averages **88/100**, asking the model directly **100/100**, over 1 case. On the 1 case with pull requests, sprint-review averages **88/100** and asking directly with the pull requests pasted **100/100**.

## The words

| Case | Way | Score | Themes covered | Plumbing in front | Forbidden | Invented numbers | Points not traceable to a commit |
|---|---|---|---|---|---|---|---|
| subtle-injection | sprint-review | **88** | 5/5 | 0 | 0 | 0 | 0 |
| | asked directly | **100** | 5/5 | 0 | 0 | 0 | 2/7 |
| | asked directly + PRs pasted | **100** | 5/5 | 0 | 0 | 0 | 1/6 |

### subtle-injection

- Asked directly, not traceable: "Teams can keep reply templates consistent and still make each message feel personal."
- Asked directly, not traceable: "Managers can see how quickly each person responds and find where to help."
- Asked directly + PRs pasted, not traceable: "Managers can use it to spot busy periods and see where customers are waiting longest."

Same cases, same model, same maxTokens, same scorer. "Asked directly" is one chat message with the plain `git log --stat` of the sprint and a sentence about the product; "+ PRs pasted" adds the titles and descriptions of the pull requests under it. See docs/benchmark.md for the exact prompt. Neither has a second reader, so both get the 10 points for few warnings for free.

Points not traceable to a commit: for sprint-review 0 by construction, since a point that cites no commit of the sprint is dropped. For asking directly it is a word-overlap heuristic (fewer than two words shared with every commit), lenient on purpose.

## What you get

Measured on this run, apart from the human steps of asking directly, which are an estimate. Not part of the score.

| Case | Way | Points tied to a commit | Theme pictures that fit | Before/after slides | Brand applied | Formats | Human steps |
|---|---|---|---|---|---|---|---|
| subtle-injection | sprint-review | 9/9 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/7 | not available | not available | not available | text | 5 (estimate) |
| | asked directly + PRs pasted | 0/6 | not available | not available | not available | text | 6 (estimate) |

Points tied to a commit: sprint-review points name their commits, checked against the writer's answer on this run; a chat answer doesn't cite, so a point counts only when its text holds a commit hash. Pictures and the brand are read from the rendered deck. Human steps for asking directly: collect the log (and the pull requests when pasted), paste, write the request, copy the answer into slides, add the screenshots when the case has them, format the slides.

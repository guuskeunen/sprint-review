# Benchmark compared: gemini gemini-3.1-pro-preview

sprint-review averages **95/100**, asking the model directly **98/100**, over 3 cases.

| Case | Way | Score | Themes covered | Plumbing in front | Forbidden | Points not traceable to a commit |
|---|---|---|---|---|---|---|
| bike-shop | sprint-review | **90** | 5/5 | 0 | 0 | 0 |
| | asked directly | **95** | 5/5 | 0 | 0 | 0/8 |
| billing-saas | sprint-review | **98** | 5/5 | 0 | 0 | 0 |
| | asked directly | **100** | 5/5 | 0 | 0 | 0/5 |
| cli-library | sprint-review | **98** | 5/5 | 0 | 0 | 0 |
| | asked directly | **100** | 5/5 | 0 | 0 | 0/5 |

Same cases, same model, same maxTokens, same scorer. "Asked directly" is one chat message with the plain `git log --stat` of the sprint and a sentence about the product; see docs/benchmark.md for the exact prompt. It has no second reader, so it gets the 10 points for few warnings for free.

Points not traceable to a commit: for sprint-review 0 by construction, since a point that cites no commit of the sprint is dropped. For asking directly it is a word-overlap heuristic (fewer than two words shared with every commit), lenient on purpose.

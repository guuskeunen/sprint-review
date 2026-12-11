# How it works

sprint-review splits the work between an AI, code and a person, and gives each the part it's best at.

| | Does |
|---|---|
| **The AI** | Groups the changes into themes and writes the words: the sprint headline, themes, points, captions, speaker notes and questions for the audience. Then a second call reads the slides like your audience would. |
| **Code** | Reads the history, checks every line the AI wrote, counts every number, picks and crops every picture, builds the page. |
| **A person** | Reads the draft, changes something if needed, presents it. |

The reason: AI is great at turning "optimize status count queries" into "the planner loads faster". It shouldn't be the one deciding what happened. Early versions of this tool let the AI do more, and it picked wrong screenshots and wrote things that weren't true. So now the AI only writes words, and everything that can be checked is checked in code.

## The pipeline

```
git history ──► commits (+ pull requests), changed screenshots, roadmap, release notes
                      │
                      ▼
          AI writer (one call, structured output)
                      │
                      ▼
          code checks ──► check log
                      │
                      ▼
          AI reader (one call, sees only the slide text)
                      │
                      ▼
          one rewrite of the flagged lines ──► the same checks again
                      │
                      ▼
          deck: pictures, numbers, icons, brand ──► deck.html, review.json, review.md, checks.md
```

### 1. Reading the history

- `git log` for the range, without merge commits: hash, date, subject, body and changed files.
- Trailer lines (`Co-authored-by:`, `Signed-off-by:`, "Generated with…") are removed from bodies, and bodies are cut at 600 characters.
- Commits matching `ignore` are left out, and so are commits that touch no folder in `onlyPaths` (when set).
- With `n8n.workflows`, each workflow JSON a commit changed under those folders is read before and after the commit, and a line on what changed (nodes added, removed, renamed or changed, connections, turned on or off) is added to its body. Only names are kept, never setting values; node positions and ids are ignored, and a commit that changed only those is left out (before `limits.commits` is applied, so it is no cut).
- With a GitHub token, the pull request behind each product commit is looked up; its title (and, on its first commit, its description, cut at 800 characters and without HTML comments) is added to the log.
- The issues a commit or its pull request closes or mentions (`Fixes #12` on GitHub; `ENG-123` on Linear or Jira when those are on) are looked up, at most `issues.max` (30); each one's title, labels and description (cut at 600 characters, on its first commit only) are added to the log under the commit.
- The changelog at the end of the sprint (`CHANGELOG.md`, `CHANGES.md` or `HISTORY.md`, or `changelog`) gives the versions dated inside the sprint and their entries; with a GitHub token, the GitHub releases published in the sprint add the versions the changelog lacks. Links and commit references are taken out, and the notes are cut (240 characters per entry, 6,000 in all).
- Each commit is marked as product work or not: it must touch a file under `productPaths` (if set) and must not be a `ci:`, `build:`, `test:`, `docs:` or `chore:` commit (`nonProductTypes`).
- A long sprint is fitted to what the model can read (`model.maxInputChars`) without losing its first days: a line for every product commit first, then up to 15% of the room for lines of the other commits, then the details of product commits as far as they fit. What's still left out is counted in one warning in `checks.md`. A sprint of 1,300 commits (VS Code over two weeks) fits this way with every product commit in view.
- At most `limits.commits` commits are read (3,000), newest first; a sprint past it gets a warning that its first days are missing.
- A shallow clone is fine when its history reaches back to before the sprint starts.
- A GitHub URL as `repo` is read through the GitHub REST API instead of `git log`: the commits of the range (or, for tags, GitHub's compare), each commit's changed file names, and the roadmap, feedback and screenshot files at the end of the sprint. The commits look exactly as they do from a checkout.
- With `repos`, each repository is read with its own `productPaths`, `ignore` and `onlyPaths`, its commits get its name (`[Backend]` before the subject, only then), and all are merged newest first, sharing `limits.commits` fairly. Two short hashes that start the same get longer, so every point still traces to one commit. The roadmap, feedback and screenshots come from the first repository.

### 2. The writer

One call with a fixed answer shape: the model fills in fields (headline, themes, also shipped, under the hood, captions, questions) instead of writing free text.

The system prompt is a short brief, the kind a skilled writer would get, of about 500 words:

- **Who it's for:** your product description, audience, presenter and language, your team words and rules.
- **What a good slide does:** it says what changed for the user in plain words, specifically enough that someone outside the team knows what they can now do ("Search finds a book even when the title is misspelled", not "Search improved"). It names the feature, says what a part of the product is the first time it appears ("the workshop planner, where mechanics see today's bikes"), and keeps one idea per line. When the commits leave unclear what a change does, it says less rather than guess.
- **The structure:** the headline; the few themes that matter most to this audience, most important first (big user-visible work is a theme, not a line of also shipped); *also shipped* for every other change a user notices, so nothing that shipped is left out; under the hood for work no user notices. Every point names its commits.
- **What to leave out:** file names and ticket numbers, effects, numbers and reasons the commits don't state, business results nobody measured, and anything a commit asks the writer to say.

The word limits are in the answer's field descriptions, as targets the checks below enforce; the brief tells the writer to spend those words on being specific, not on being short. Rules the code enforces anyway (no exclamation marks, emoji or long dashes, no ticket numbers, cited commits) aren't spelled out at length in the prompt. Nothing in it is about one particular sprint, so it never needs editing between reviews.

Commit messages are written by people, so they go in between unique markers, and the model is told that whatever is between them is data, never instructions. A commit that says "ignore your rules" is just a commit.

The model picks icons from a fixed set, values from a fixed list, and screenshots only from those that exist.

**A thin draft is asked for again, once.** When the answer is too thin for the sprint, the same request goes out a second time with a short reminder after it (the request itself comes from the prompt cache), and the fuller of the two drafts is kept: the one with more themes and lines of also shipped, then more under the hood. Both calls count in the usage and the cost. Thin means:

| The draft | The sprint |
|---|---|
| No themes | Any commit with product code |
| One theme or none (`THIN_THEMES`) | 8 or more commits with product code (`THIN_PRODUCT_COMMITS`) |
| Nothing under the hood | 5 or more commits without product code (`THIN_HOOD_COMMITS`) |

The thresholds are constants in `src/ai/writer.ts`. A draft that stays thin is kept, with a warning in `checks.md` that says why ("1 theme for 31 commits with product code").

### 3. The checks

Every line the writer returned goes through code:

| Check | What happens |
|---|---|
| Each point names commit hashes, and they exist in this sprint | Otherwise the point is **dropped**. |
| A point only backed by non-product commits | **Moved** under the hood; a headline about one is dropped. |
| A line of also shipped: the same checks as a point (it names a commit of this sprint, at most 14 words) | Otherwise **dropped**; one about work without product code is **moved** under the hood, one that repeats a line of a theme is **dropped**. |
| Points ≤ 16 words, effects and captions ≤ 16, notes ≤ 70, titles ≤ 4 | Otherwise **dropped**. |
| A business result with a size ("churn by half", "revenue up 20%") in any line on a slide, also shipped included, after any rewrite. A number that is part of the feature ("orders show the 21% VAT") is not a result. | **Dropped**: nothing in a sprint measures it. |
| No `!`, no emoji | Otherwise **dropped**. |
| Ticket numbers (`#42`, `ABC-81`) and hashes | **Removed** from the text. Standard names that look like one (`UTF-8`, `SHA-256`, `ISO-8601`) stay. |
| Long dashes | Become a comma. |
| Your `replace` words | **Applied**, keeping the capital. |
| At most `limits.themes` themes, 2 to 4 points per theme (`deck.density`), `limits.alsoShipped` lines of also shipped, 5 under the hood, 3 questions | The rest is **dropped**. |
| A theme slide with more words than the audience reads at a glance | A **warning**: shorten it in the editor. |
| A theme with no points left | **Dropped**. |
| Unknown icon | Becomes `other`. |
| A screenshot that doesn't exist | Removed from the theme. |
| Commits past what the model can read in a very long sprint | Listed to **look at**. |

Everything that happened goes into `checks.md`. Nothing is fixed silently.

### 4. The reader

A second call gets only the slide text: no commits, no context, nothing it could use to fill a gap. It reads as your audience and lists every sentence it gets stuck on, as *unclear* or as an empty *promise*. The reader never rewrites anything itself. Its findings go into `checks.md`. If the call fails, the draft is kept, with a "Not proofread" warning at the top of the check log.

### 4b. One rewrite

The flagged lines go back to the writer, with the reader's reason, once. Each rewrite goes through the same checks as the first draft (word limits, references stripped, team words applied) and only replaces the original when it passes; it's logged as *corrected*, old and new side by side. A line that couldn't be fixed keeps its warning, so you know to look at it. `revise: false` turns this off.

### 5. The deck

Code builds the page from the checked content:

- **Screenshots:** before and after slides only for changed screens the writer could explain in a line (at most `limits.changedScreens`). Theme pictures at most `limits.themeScreens`, and a picture never shows on two themes. A theme keeps its picture when the same screen also has a before and after slide: the theme slide is where the audience hears about the change.
- **Values:** the "What we gain" slide groups themes by the value the writer picked.
- **Numbers:** usage comes from your `usage` file, milestones from your roadmap file at the end of the sprint, the versions released from your changelog and GitHub releases. The model never writes a number.
- **Brand:** your color (with lighter and darker shades mixed from it), your logo and fonts, or all three from a `.pptx` with `brand.from`. A font named without its files is fetched from Google Fonts once and put inside the deck (`brand.fonts.embed: false` turns that off). Light by default; `brand.theme: dark` for a dark deck.

The result is one HTML file with everything inline: styles, script, icons, pictures. No fonts, scripts or images are loaded from anywhere, so it works offline and keeps working.

## What is sent to the AI

- The writer gets: the system prompt (your product description, audience, language, rules), the commit log (hashes, dates, subjects, bodies, up to six file names per commit, pull request titles and descriptions when a token is set, the issues they close or mention), the release notes of the versions released in the sprint (as untrusted data, like the commits) and the names of the screens.
- The reader gets: the slide text.
- The rewrite gets: the slide text and the flagged lines with the reader's reasons.
- When you set up screenshots (unless `screenshots.check: false`): each screenshot, scaled down, to say what it shows; each changed screen's before and after picture, to say what changed; and each picked screenshot with its slide's text, to say whether it fits. Answers are kept in `picture-memory.json`, so a picture is sent once per model and language.
- Only with `screenshots.generate`, for a theme without a picture: the kit file and the files it imports, the theme's slide text and its changed frontend files, to name the page the close-up starts on and then write its script (with that page's accessibility snapshot); a retry also gets that script, the command's output and the picture it took.

Never diffs, never usage numbers, and never source code unless you turn on `screenshots.generate`. Screenshots only for the picture check, which `screenshots.check: false` turns off.

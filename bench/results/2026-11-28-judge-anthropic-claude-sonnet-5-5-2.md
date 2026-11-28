# Blind judge: anthropic claude-sonnet-5-5

Setups: list, budget, meeting. Each was fixed before running, and all chosen setups are reported. A win needs both orders.

## Setup `list`

Both decks as plain lists, no limit on either side (the first judge, unchanged).

sprint-review against asked directly: **0 wins, 0 ties, 3 losses** over 3 repositories; against asked directly + PRs pasted: **0 wins, 0 ties, 3 losses** over 3 repositories.

| Repository | Against | A/B (sprint-review is A) | B/A (sprint-review is B) | Result | Unsupported lines (sprint-review / other) | Clarity | Coverage |
|---|---|---|---|---|---|---|---|
| excalidraw | asked directly | asked directly | asked directly | **loss** | 1 / 0 | 4 / 4 | 4 / 5 |
| excalidraw | asked directly + PRs pasted | asked directly + PRs pasted | asked directly + PRs pasted | **loss** | 1 / 2 | 4 / 4 | 3.5 / 5 |
| outline | asked directly | asked directly | asked directly | **loss** | 0 / 0 | 4 / 4 | 3 / 5 |
| outline | asked directly + PRs pasted | asked directly + PRs pasted | asked directly + PRs pasted | **loss** | 0 / 0 | 4 / 4 | 3 / 5 |
| plausible | asked directly | asked directly | asked directly | **loss** | 1.5 / 1 | 3 / 4 | 3 / 5 |
| plausible | asked directly + PRs pasted | asked directly + PRs pasted | asked directly + PRs pasted | **loss** | 1.5 / 1 | 3.5 / 4 | 3 / 5 |

## Setup `budget`

The direct ask told the same limits sprint-review works within, with an "also shipped" list for the rest; judged as in list.

sprint-review against asked directly + PRs pasted, same budget: **0 wins, 0 ties, 3 losses** over 3 repositories.

| Repository | Against | A/B (sprint-review is A) | B/A (sprint-review is B) | Result | Unsupported lines (sprint-review / other) | Clarity | Coverage |
|---|---|---|---|---|---|---|---|
| excalidraw | asked directly + PRs pasted, same budget | asked directly + PRs pasted, same budget | asked directly + PRs pasted, same budget | **loss** | 1 / 0 | 4 / 4 | 3.5 / 5 |
| outline | asked directly + PRs pasted, same budget | asked directly + PRs pasted, same budget | asked directly + PRs pasted, same budget | **loss** | 0 / 0 | 4 / 5 | 3 / 4.5 |
| plausible | asked directly + PRs pasted, same budget | asked directly + PRs pasted, same budget | asked directly + PRs pasted, same budget | **loss** | 1 / 1.5 | 3 / 4 | 3.5 / 4.5 |

## Setup `meeting`

The decks of list, judged for a 15-minute sprint review on slides: clarity and focus as well as coverage, and which deck a stakeholder would better remember and act on.

sprint-review against asked directly: **0 wins, 1 ties, 2 losses** over 3 repositories; against asked directly + PRs pasted: **0 wins, 0 ties, 3 losses** over 3 repositories. Better remembered: against asked directly: **0 wins, 1 ties, 2 losses** over 3 repositories; against asked directly + PRs pasted: **0 wins, 0 ties, 3 losses** over 3 repositories.

| Repository | Against | A/B (sprint-review is A) | B/A (sprint-review is B) | Result | Unsupported lines (sprint-review / other) | Clarity | Coverage | Remembered (A/B, B/A) | Remembered |
|---|---|---|---|---|---|---|---|---|---|
| excalidraw | asked directly | asked directly | sprint-review | **tie** | 1 / 0 | 4 / 4 | 4 / 4.5 | asked directly, sprint-review | **tie** |
| excalidraw | asked directly + PRs pasted | asked directly + PRs pasted | asked directly + PRs pasted | **loss** | 1 / 2 | 4 / 4 | 4 / 5 | asked directly + PRs pasted, asked directly + PRs pasted | **loss** |
| outline | asked directly | asked directly | asked directly | **loss** | 0 / 0 | 4 / 4 | 3.5 / 4.5 | asked directly, asked directly | **loss** |
| outline | asked directly + PRs pasted | asked directly + PRs pasted | asked directly + PRs pasted | **loss** | 0 / 0 | 4 / 4 | 3 / 5 | asked directly + PRs pasted, asked directly + PRs pasted | **loss** |
| plausible | asked directly | asked directly | asked directly | **loss** | 2 / 2 | 3 / 4 | 3 / 5 | asked directly, asked directly | **loss** |
| plausible | asked directly + PRs pasted | asked directly + PRs pasted | asked directly + PRs pasted | **loss** | 1.5 / 1 | 3 / 4 | 3 / 4.5 | asked directly + PRs pasted, asked directly + PRs pasted | **loss** |

### excalidraw: sprint-review against asked directly (list)

- A/B (Deck A is sprint-review): preferred asked directly: "Deck B leads with the minimap and text-editing improvements in plain, user-benefit wording and covers nearly every change, including the promo banner, the 404 page and undo/redo stacking, without making claims the evidence contradicts, while Deck A misdescribes the frame-wrap change."
- B/A (Deck A is asked directly): preferred asked directly: "Deck A covers the minimap, text editing, website and promo changes in plain language and every line is supported, while Deck B is also clear but misdescribes the frame-wrap change and gives the website and promo changes less emphasis."
- Not supported in sprint-review: "Wrapping a selection in a frame also includes shapes nested inside the selected items"

### excalidraw: sprint-review against asked directly + PRs pasted (list)

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted: "Deck B explains the minimap, text editing, frame and flowchart changes and the promo banner and 404 work in plain, user-facing terms, and covers more of the changes (collab merge, ui.disabled, undo ordering), with only two slightly overstated lines, while Deck A is terser and mislabels the frame-wrap change."
- B/A (Deck A is asked directly + PRs pasted): preferred asked directly + PRs pasted: "Deck A explains user-visible benefits and covers more of the evidence, including the promo banner tracking and collaboration fixes. It has two overstated lines in its technical list. Deck B is briefer and has one factual error about frame wrapping, and it leaves out the collab text-merge fix and the ui.disabled option."
- Not supported in sprint-review: "Wrapping a selection in a frame also includes shapes nested inside the selected items"
- Not supported in asked directly + PRs pasted: "Open text editor is now cleaned up when the editor is closed, which fixes a memory leak"
- Not supported in asked directly + PRs pasted: "Added tests for all of the above"

### excalidraw: sprint-review against asked directly + PRs pasted, same budget (budget)

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted, same budget: "Deck B covers more of the important changes, including the frame z-position, the worker-rendered minimap and the 404 page, and it has no unsupported claims, while Deck A misdescribes the frame-wrap change and folds in less detail."
- B/A (Deck A is asked directly + PRs pasted, same budget): preferred asked directly + PRs pasted, same budget: "Deck A is fully supported by the evidence and covers more of the changes (frame stacking, 404 page, share target removal, promo banner, undo/redo order), while Deck B misdescribes the frame-wrap change as including shapes "nested inside the selected items"."
- Not supported in sprint-review: "Wrapping a selection in a frame also includes shapes nested inside the selected items"

### excalidraw: sprint-review against asked directly (meeting)

- A/B (Deck A is sprint-review): preferred asked directly: "Both decks are supported by the evidence, but B's headline names the minimap as the main feature, its themes are written in plain user language, and it covers more of the changes (text-wrap-when-zoomed-out, collab merge, 404 and service worker, tests) without losing focus."
- B/A (Deck A is asked directly): preferred sprint-review: "Deck B is tighter and keeps jargon out, while still covering nearly everything, including the promo banner, the 404 page and the Esc fix. Deck A is accurate but longer and its maintenance section is full of developer terms like "Reconciliation logic" and "Service worker"."
- A/B: better remembered: asked directly: "B's headline and its grouped themes ("Find your way around big boards", "Text editing that feels better") give stakeholders a clear minimap-plus-text-editing story to repeat, while A's vaguer headline understates the minimap."
- B/A: better remembered: sprint-review: "Deck B's short headline and its themes of text editing, text width, minimap and flowchart/frames are easy to recall, and its "Also shipped" list is quick to scan."
- Not supported in sprint-review: "Wrapping a selection in a frame also includes shapes nested inside the selected items"

### excalidraw: sprint-review against asked directly + PRs pasted (meeting)

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted: "Deck B leads with the minimap and groups the work into themes stakeholders can use, including the marketing promo tracking and the 404 page. Its two unsupported lines are minor, and Deck A's vaguer headline omits the minimap."
- B/A (Deck A is asked directly + PRs pasted): preferred asked directly + PRs pasted: "Deck A explains the user benefits in plain language and covers nearly all the important changes, including the collaboration fix and the per-message promo tracking tags. Deck B is tighter but has less business context, and it describes the frame-wrap change inaccurately."
- A/B: better remembered: asked directly + PRs pasted: "Its headline names the minimap, smoother text editing and smarter shortcuts, and it adds concrete details such as the six promo messages with tracking tags and thousands of shapes, which stakeholders can act on."
- B/A: better remembered: asked directly + PRs pasted: "Deck A's headline names the three main themes, and its benefit-led bullets (minimap, text editing, website and promotion) give stakeholders concrete things to act on."
- Not supported in sprint-review: "Wrapping a selection in a frame also includes shapes nested inside the selected items"
- Not supported in asked directly + PRs pasted: "Open text editor is now cleaned up when the editor is closed, which fixes a memory leak"
- Not supported in asked directly + PRs pasted: "Added tests for all of the above"

### outline: sprint-review against asked directly (list)

- A/B (Deck A is sprint-review): preferred asked directly: "Deck B covers the main user-facing changes (share expiry, search redesign, table filters, media resize, auto-saving settings, optimistic saves, menu typing filter) in business-friendly themes with every line supported, whereas Deck A omits several of these and pushes more into a loose "Also shipped" list."
- B/A (Deck A is asked directly): preferred asked directly: "Deck A covers more of the important changes (search chip-bar redesign, auto-saving settings, expiring share links, filterable tables, export notifications) in business-friendly themes, while Deck B omits the search redesign and settings auto-save and buries many user-facing items under "Also shipped"."

### outline: sprint-review against asked directly + PRs pasted (list)

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted: "Both decks stick to the evidence, but Deck B groups the work into themes stakeholders care about (sharing control, search, editing, settings, mobile) and covers more of the important changes, including the search filter redesign, auto-saving settings and the shared resize handles."
- B/A (Deck A is asked directly + PRs pasted): preferred asked directly + PRs pasted: "Deck A groups the work into business-readable themes and covers more of the important changes (search chip bar, settings auto-save, export notifications, sharing controls, mobile fixes, imports), and every line is supported by the evidence. Deck B is accurate and concise but omits several notable items and splits many user-facing features into a loose "Also shipped" list."

### outline: sprint-review against asked directly + PRs pasted, same budget (budget)

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted, same budget: "Both decks stay within the evidence, but Deck B covers more of the user-visible changes (auto-saving settings, consistent media resize handles, mobile Safari fix, Copilot MCP client, import fixes) and groups them into clearer, benefit-led themes for business audiences."
- B/A (Deck A is asked directly + PRs pasted, same budget): preferred asked directly + PRs pasted, same budget: "Deck A groups the work into clear user-facing themes and covers more of the important changes (search redesign, auto-saving settings, resize and aspect-ratio lock, mobile fixes, export notifications, optimistic saves), while Deck B is terser, leaves the menu-filter feature unnamed and demotes major editor work to "also shipped"."

### outline: sprint-review against asked directly (meeting)

- A/B (Deck A is sprint-review): preferred asked directly: "Both decks are supported by the evidence, but B covers more of the important changes (search filter redesign, settings auto-save, optimistic saves, the 1.13 release, import reliability) and groups them into themes a stakeholder can remember, while A is tidier but leaves out several headline items."
- B/A (Deck A is asked directly): preferred asked directly: "Deck A has a specific headline and groups every important change under business-readable themes, including autosaving settings, optimistic saves and import reliability that Deck B omits, and I found no unsupported lines in either deck."
- A/B: better remembered: asked directly: "B frames the release in memorable business themes (safer sharing, faster search, richer editing, easier admin) and ties them to the 1.13 release, which gives stakeholders clearer things to act on."
- B/A: better remembered: asked directly: "Its headline names concrete features (expiring share links, search filter chips, filterable tables), and its five themes give stakeholders clear things to act on, while Deck B's headline is vague and its long "Also shipped" list is easy to forget."

### outline: sprint-review against asked directly + PRs pasted (meeting)

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted: "Deck B groups the work into business-meaningful themes that explain why each change matters (sharing control, search, editing, settings, mobile), and covers more of the important changes, including auto-saving settings, menu filtering and the v1.13 release. Its technical list is long but is kept separate from the main themes."
- B/A (Deck A is asked directly + PRs pasted): preferred asked directly + PRs pasted: "Deck A has a specific headline and five business-themed groups. It covers nearly all the major changes accurately, including the search chip bar, auto-saving settings, resize handles and share expiry, while Deck B drops several of these and sorts many features into a flat "Also shipped" list."
- A/B: better remembered: asked directly + PRs pasted: "Deck B's five themes (safer sharing, faster discovery, better editing, clearer settings, mobile polish) give stakeholders a memorable story, with expiring share links, filterable tables and search filters as clear takeaways."
- B/A: better remembered: asked directly + PRs pasted: "Its headline and five themes (sharing control, finding information, editing, settings and notifications, mobile) give stakeholders concrete features to recall, such as expiring links and filterable tables, whereas Deck B's generic headline and long tail list dilute them."

### plausible: sprint-review against asked directly (list)

- A/B (Deck A is sprint-review): preferred asked directly: "Deck B says plainly what shipped, including the disposable-email rejection, the invite limits, the API request log's 3-month retention and the Paddle Billing groundwork, and almost all of it matches the evidence; Deck A is vaguer, never says what the sign-up check does, and has a misleading headline."
- B/A (Deck A is asked directly): preferred asked directly: "Deck A covers more of the real changes in plain language, including disposable-email rejection, invite limits, the conformance suite and billing groundwork. Deck B is shorter but vague. For example, its sign-up section never says what is being checked."
- Not supported in sprint-review: "Headline: Getting into Plausible got smoother, from sign-up to AI assistants."
- Not supported in sprint-review: "Dependencies are updated and tested automatically"
- Not supported in asked directly: "Support and product teams will be able to see how teams use the API once this is surfaced."

### plausible: sprint-review against asked directly + PRs pasted (list)

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted: "Deck B covers more of the work accurately and plainly, including the disposable-email rejection, the API request log, the SSRF hardening and the billing groundwork, while Deck A leaves out what its sign-up check actually does and has a misleading "smoother" headline."
- B/A (Deck A is asked directly + PRs pasted): preferred asked directly + PRs pasted: "Deck A states plainly what changed (ChatGPT connection, disposable-email rejection, invoice on the pricing page, API request logging, Paddle groundwork) with mostly supported detail, while Deck B's sign-up section never says what is being checked and its headline calls a stricter sign-up "smoother"."
- Not supported in sprint-review: "Headline: Getting into Plausible got smoother, from sign-up to AI assistants."
- Not supported in sprint-review: "Dependencies are updated and tested automatically"
- Not supported in asked directly + PRs pasted: "This will help support and sales see how customers use the API, and will help with billing."

### plausible: sprint-review against asked directly + PRs pasted, same budget (budget)

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted, same budget: "Deck B is clearer for business audiences (it names the disposable-email rejection, API log retention, and the email and priority-stream changes) and covers more of the sprint, though it has a couple of overreaching lines."
- B/A (Deck A is asked directly + PRs pasted, same budget): preferred asked directly + PRs pasted, same budget: "Deck A explains the changes in plain language and covers more of them, including the deletion-notice dates, API request logging and the disposable-email block. Deck B's sign-up section never says what is being checked, and it covers fewer items."
- Not supported in sprint-review: "Dependencies are updated and tested automatically"
- Not supported in asked directly + PRs pasted, same budget: "Customers can see at a glance how long they have left."
- Not supported in asked directly + PRs pasted, same budget: "Billing webhook failures are now stored for debugging and replay."

### plausible: sprint-review against asked directly (meeting)

- A/B (Deck A is sprint-review): preferred asked directly: "Deck B covers the main changes more fully and names them plainly (disposable-email rejection, invite limits, API request recording, MCP conformance, Paddle groundwork), while Deck A's sign-up section never says what is being checked and its headline stretches the facts."
- B/A (Deck A is asked directly): preferred asked directly: "Deck A states what changed in each theme, including the disposable-email rejection that Deck B never names, and it covers the billing, API logging and security work, although its API-usage claim goes beyond the evidence."
- A/B: better remembered: asked directly: "Deck B names concrete outcomes a stakeholder can act on (disposable-email signups rejected, trial invite cap, ChatGPT and query_stats via MCP, API usage records kept 3 months), whereas Deck A leaves the sign-up change unnamed and gives little to act on."
- B/A: better remembered: asked directly: "Its four themes each say what the change is and why it matters (AI assistant access, abuse prevention, API usage visibility, the Paddle move), whereas Deck B's sign-up section never says what is being checked."
- Not supported in sprint-review: "Headline: Getting into Plausible got smoother, from sign-up to AI assistants."
- Not supported in sprint-review: "Dependencies are updated and tested automatically"
- Not supported in asked directly: "Support and product teams will be able to see how teams use the API once this is surfaced."
- Not supported in asked directly: "Headline: This sprint made Plausible easier to connect to AI assistants, safer against signup abuse and fraud, and clearer for teams and billing, while we laid the groundwork for a move to Paddle Billing."
- Not supported in asked directly: "We now record each API request made with a credential, including who made it and which site it targeted. We keep these records for 3 months."

### plausible: sprint-review against asked directly + PRs pasted (meeting)

- A/B (Deck A is sprint-review): preferred asked directly + PRs pasted: "Deck B states concretely what changed and why it matters (ChatGPT connecting, disposable-email rejection, invite limits, API logging with its flag and 3-month retention), while Deck A is vaguer, never names the sign-up check, and has a misleading "smoother" headline for what is a stricter sign-up."
- B/A (Deck A is asked directly + PRs pasted): preferred asked directly + PRs pasted: "Deck A names the real changes in plain terms (disposable-email rejection, MCP versions, API request logging, Paddle groundwork), while Deck B's sign-up section never says what is being checked and its headline is vague."
- A/B: better remembered: asked directly + PRs pasted: "Deck B has a specific headline and concrete outcomes (ChatGPT can connect, disposable emails rejected, 10 invites per 24h, API logging behind a flag) that stakeholders can act on, whereas Deck A's sign-up item never says what is being checked."
- B/A: better remembered: asked directly + PRs pasted: "A's headline and four themed sections give stakeholders concrete outcomes to recall, such as ChatGPT connecting, disposable-email rejection and API usage logging, whereas B's vague headline and unexplained sign-up bullets are easy to forget."
- Not supported in sprint-review: "Headline: Getting into Plausible got smoother, from sign-up to AI assistants."
- Not supported in sprint-review: "Dependencies are updated and tested automatically"
- Not supported in asked directly + PRs pasted: "This will help support and sales see how customers use the API, and will help with billing."

## The same reader and the slide fit, on these decks

Not judged: the same second reader and the same fit measures as `--compare`, on the decks the judge read.

| Repository | Way | Reader stumbles |
|---|---|---|
| excalidraw | sprint-review | 12 |
| excalidraw | asked directly | 6 |
| excalidraw | asked directly + PRs pasted | 7 |
| excalidraw | asked directly + PRs pasted, same budget | 16 |
| outline | sprint-review | 11 |
| outline | asked directly | 13 |
| outline | asked directly + PRs pasted | 15 |
| outline | asked directly + PRs pasted, same budget | 14 |
| plausible | sprint-review | 12 |
| plausible | asked directly | 8 |
| plausible | asked directly + PRs pasted | 9 |
| plausible | asked directly + PRs pasted, same budget | 10 |

| Case | Way | Words/point | Points over 16 words | Titles over the limit | Code terms | Ticket/PR numbers |
|---|---|---|---|---|---|---|
| excalidraw | sprint-review | 11.3 | 0/12 | 0 | 0 | 0 |
| excalidraw | asked directly | 20.2 | 10/12 | 3 | 0 | 0 |
| excalidraw | asked directly + PRs pasted | 21.6 | 9/13 | 3 | 1 | 0 |
| excalidraw | asked directly + PRs pasted, same budget | 11.7 | 0/16 | 2 | 0 | 0 |
| outline | sprint-review | 10.9 | 0/16 | 0 | 0 | 0 |
| outline | asked directly | 16.2 | 6/19 | 1 | 0 | 0 |
| outline | asked directly + PRs pasted | 21.7 | 12/15 | 3 | 0 | 0 |
| outline | asked directly + PRs pasted, same budget | 10.3 | 0/18 | 1 | 0 | 0 |
| plausible | sprint-review | 9.5 | 0/11 | 0 | 0 | 0 |
| plausible | asked directly | 17.7 | 8/13 | 5 | 1 | 0 |
| plausible | asked directly + PRs pasted | 20.3 | 9/12 | 5 | 1 | 0 |
| plausible | asked directly + PRs pasted, same budget | 12.6 | 0/14 | 1 | 1 | 0 |

## The decks the judge read

### excalidraw: sprint-review

```text
Headline: Editing text and moving around big drawings gets smoother.

Main changes:
1. Text editing
   - Switching away no longer ends the edit; the text stays open
   - Changes made in another tab or by a collaborator show up in the editor
   - Centered text no longer jitters while typing
2. Text width
   - Dragging the left or right side sets the wrap width without leaving the editor
   - Alt+W switches automatic resizing of a text on and off
   - Toggling auto-resize keeps the edit open, and tilted text stays put
3. Minimap
   - A small map sits bottom-left; drag its frame to move the view
   - Toggle it from the footer, Alt+M, context menu or Preferences
   - Zoom buttons reappear when an app embedding Excalidraw turns the map off
4. Flowchart and frames
   - Alt+arrow jumps to the nearest node in the pressed direction
   - Wrapping a selection in a frame also includes shapes nested inside the selected items
   - Dragging a frame over big groups of shapes no longer lags

Technical and maintenance work:
- Closing the app with a text editor open now cleans it up fully
- Translations updated for many more languages

Also shipped:
- Zooming with the keyboard while typing keeps the caret in place
- Guest banner shows a different Excalidraw+ promo on each load
- Unknown web addresses on excalidraw.com show a proper not-found page
- Color picker shortcuts work in popped-out windows
- Esc closes only the shape switch popup, without deselecting
- Undoing several layer-order changes restores the right stacking
- Panning large drawings does less redundant drawing work
```

### excalidraw: asked directly

```text
Headline: This sprint added a minimap for navigating large boards and made text editing smoother and more reliable, with a few fixes for everyday polish.

Main changes:
1. Find your way around big boards
   - A new minimap shows the whole board in a small overview. Users can drag it to move around and zoom from it.
   - The minimap can be switched on or off from the footer, the menu, the command palette or Alt+M.
   - Teams that embed Excalidraw can now hide the minimap. When it is hidden, the familiar zoom in and zoom out buttons come back.
2. Text editing that feels better
   - Switching to another tab or app while typing no longer ends the edit. Users pick up where they left off, and changes from collaborators show up.
   - Centered and right-aligned text no longer jitters or shimmers as users type, and zooming with the keyboard stays focused on the cursor.
   - Users can drag the sides of a text box to set where it wraps, without leaving the editor. Alt+W turns auto-resize on or off, and text wraps wider when zoomed out.
3. Faster, smarter diagramming
   - Wrapping a selection in a frame with W now also takes in nearby items inside the selection, and keeps standalone containers.
   - Alt+arrow in flowcharts now jumps to the node that most naturally comes next in the chosen direction.
   - Dragging a frame no longer lags when large groups are selected, and undo and redo restore the stacking order of items more reliably.
4. Website and reach
   - Unknown web addresses now show a proper 404 page instead of the app.
   - The promo banner now rotates between several Excalidraw+ offers, such as presentations, comments, teams, voice chat and the CLI.
   - Translations were updated across dozens of languages.

Technical and maintenance work:
- Faster drawing: removed redundant canvas transforms for cached elements.
- The color picker keeps keyboard focus when Excalidraw runs in a secondary window or document.
- An open text editor is now cleaned up when the app closes, which fixes a memory leak.
- Reconciliation logic updated so collaborative edits merge cleanly with text being edited.
- Service worker and routing tightened to match the new 404 behavior. The unused web share target and the catch-all rewrite were removed, and robots.txt was simplified.
- Follow-up fixes to text auto-resize: a visual hint that added noise was reverted, and the toggle now works while editing.
- Test coverage added for the minimap, text editing, flowcharts, groups, routes and cross-document behavior.
```

### excalidraw: asked directly + PRs pasted

```text
Headline: Excalidraw now has a minimap for navigating big drawings, much smoother and more reliable text editing, and smarter shortcuts for frames and flowcharts.

Main changes:
1. Find your way around big drawings
   - New minimap in the bottom-left corner shows the whole drawing. Drag the viewport box to move around, or click outside it to jump there.
   - Turn it on or off from the footer, the right-click menu, the command palette or Preferences. Your choice is remembered in the browser.
   - Products that embed Excalidraw can hide the minimap. They then get the simple zoom in / zoom out buttons back.
2. Text editing that stays out of your way
   - Switching to another tab or app and coming back no longer ends your text edit. If the text changed elsewhere in the meantime, for example by a collaborator, you carry on from the latest version.
   - Typing in centered or right-aligned text no longer makes the other lines jitter.
   - Zoom shortcuts (Ctrl/Cmd +, -, 0) now zoom around the text cursor, so you don't lose your place.
   - Text boxes can be resized by dragging their sides while you edit, with an Alt+W shortcut for the auto-resize toggle. Toggling it on rotated text no longer shifts the text.
3. Faster, smarter diagramming
   - Wrapping a selection in a frame with `w` now also picks up the elements sitting inside or just around it.
   - Alt+arrow in flowcharts now jumps to the node you'd expect in the direction you press, rather than a far-away or sideways one.
   - Drawing a frame around very large groups, with thousands of shapes, no longer lags or glitches.
   - Panning large drawings is smoother.
4. Website and promotion
   - The guest banner now shows one of six Excalidraw+ and product messages at random on each load: Presentations, Draw with AI, Comments, Teams, Voice chat and the CLI. Each has its own tracking tag so marketing can compare them.
   - Unknown web addresses on excalidraw.com now show a proper 404 page instead of loading the app.

Technical and maintenance work:
- Color picker keeps keyboard focus in pop-out windows (reported by Obsidian plugin users), so palette shortcuts work there
- Open text editor is now cleaned up when the editor is closed, which fixes a memory leak
- Real 404 responses for unknown paths; the service worker only serves the cached app for known routes
- Removed the unused web share target and simplified robots.txt
- Undo/redo keeps the original stacking order of elements across several steps
- Translations updated for dozens of languages through Crowdin
- New ui.disabled option lets host apps opt out of specific controls, with a changelog entry
- Collaboration merging no longer drops remote changes to a text being edited
- Added tests for all of the above
```

### excalidraw: asked directly + PRs pasted, same budget

```text
Headline: This sprint made text editing smoother and more reliable, and added a minimap for navigating large boards.

Main changes:
1. Minimap for big boards
   - A new minimap shows the whole board, so users can see where they are.
   - Users can drag the minimap's viewport box to move around quickly.
   - Switch it on or off from the footer, Preferences, or the command palette.
2. Text editing that stays put
   - Switching tabs or apps no longer ends a text edit in progress.
   - Edits made elsewhere, including by collaborators, show up when you return to the text.
   - Centered text no longer jitters while you type.
3. Easier text wrapping
   - While typing, drag a text's side edge to set its wrap width.
   - A new Alt+W shortcut turns text auto-resize on or off.
   - Zoom with the keyboard while typing, and the cursor stays in place.
4. Smarter framing shortcut
   - Pressing W to frame a selection now includes nearby elements that sit inside it.
   - The new frame sits beneath overlapping elements instead of covering them.
   - Undo and redo now keep the original stacking order of elements.
5. Faster flowchart navigation
   - Alt+arrow now jumps to the node that really looks next in that direction.
   - It no longer skips to far-away or sideways nodes in common layouts.
6. Smoother large drawings
   - Drawing a frame around large groups no longer lags or glitches.
   - Panning across big boards is lighter on the browser.

Technical and maintenance work:
- Minimap is drawn in a background worker, so it doesn't slow down drawing.
- Embedders can switch the minimap off with a new ui.disabled option.
- Unmounting the editor now cleans up an open text editor, preventing memory leaks.
- Unknown web addresses now return a real 404 page instead of the app.
- Removed the unused web share target and simplified robots.txt.

Also shipped:
- Guest promo banner now rotates between several Excalidraw+ and CLI messages.
- Translations updated for many languages.
- Color picker keeps keyboard focus in popout windows, fixing palette shortcuts there.
- Enter and Esc in the shape switch popup now only close the popup.
- Toggling auto-resize no longer shifts rotated text or closes the editor.
```

sprint-review's checks on excalidraw:

- warning: Editing text and moving around big drawings gets smoother. (The reader got stuck here: 'Smoother' doesn't say what actually changes.)
- warning: Also shipped: Panning large drawings does less redundant drawing work (The reader got stuck here: Technical; what does the user notice?)
- warning: Also shipped: Color picker shortcuts work in popped-out windows (The reader got stuck here: 'Popped-out windows' is not clear to non-technical people.)
- warning: Also shipped: Undoing several layer-order changes restores the right stacking (The reader got stuck here: 'Layer-order' and 'stacking' are jargon-like.)
- warning: Under the hood: Closing the app with a text editor open now cleans it up fully (The reader got stuck here: Can't tell what was cleaned up or why it matters.)
- corrected: Keyboard flowcharts and frames pick the shapes people expect. → Alt+arrow jumps between flowchart shapes, and frames include nested shapes. (Rewritten because the reader got stuck: What 'expect' means here is vague; what changes?)
- corrected: Zoom buttons return when the map is switched off in a host app → Zoom buttons reappear when an app embedding Excalidraw turns the map off (Rewritten because the reader got stuck: 'Host app' is unexplained; unclear when buttons were hidden.)
- corrected: The auto-resize toggle keeps the edit open and a rotated text stays in place → Toggling auto-resize keeps the edit open, and tilted text stays put (Rewritten because the reader got stuck: Unclear what problem happened before with rotated text.)
- corrected: Wrapping a selection in a frame also takes in elements inside it → Wrapping a selection in a frame also includes shapes nested inside the selected items (Rewritten because the reader got stuck: Elements inside what? Which elements were missed before?)
- corrected: Dragging a frame over large groups no longer lags → Dragging a frame over big groups of shapes no longer lags (Rewritten because the reader got stuck: Unclear what 'large groups' means to a user.)
- warning: Flowchart and frames (This theme name joins two topics. One topic per slide reads better: split it, or name what they share.)

### outline: sprint-review

```text
Headline: Outline gets easier to filter, share and keep tidy.

Main changes:
1. Table filters
   - Filter option in the column menu and on header cells, also in reading mode
   - Conditions include is, contains and is empty, combined across columns
   - Filters only hide rows in your own view
2. Search filters
   - Updated, Created and Published filters accept a custom date range
   - Copying the browser link of a filtered search shares the same filters.
   - Search fixes: the user filter's order, the title-only icon and plural wording
3. Share links
   - Set an expiry date when sharing a document or collection publicly
   - Expires column and expiry menu in the shared links table
   - Menu offers presets, a custom date and removal of the expiry
4. Menus
   - Works in context menus, dropdowns and editor toolbar dropdowns
   - Section headings in menus look lighter, with no line above them.
5. Notifications
   - Completed and failed exports show name, status, format and time
   - The export email is not sent if you read the notification first.
   - Notification settings are grouped into collapsible sections with group switches
6. Settings
   - Locked features show admins which plan includes them, such as Audit log.
   - Admins can reconnect the sign-in service, and members keep their linked accounts.

Technical and maintenance work:
- Saving long documents no longer fails because of search indexing size
- Errors during database maintenance are quieter and clients can retry
- Tighter permission checks and safer handling of log data
- Language files are smaller and refresh after upgrades
- Libraries and tools are kept up to date automatically

Also shipped:
- Resize PDFs and media by dragging corners, with a proportion lock.
- Hovering a mention shows a button to switch between text and card.
- On phones, shared pages show a search icon in the header.
- Greek is available as a language
- Guests can no longer join groups or create custom emoji
- Suspended users no longer appear in mention suggestions
- The list of people suggested when you type a mention loads faster.
- Pasting a URL over a link replaces the link
- The handle for dragging content appears only when hovering the editor's side.
- Mobile header actions no longer cover the sidebar menu button
- The sidebar groups shared sub-documents under the shared document they belong to.
- Workspace logo shows as a square in General settings
```

### outline: asked directly

```text
Headline: Outline 1.13 makes it easier to share, find and format knowledge, with expiring share links, redesigned search filters, filterable tables and a snappier, more reliable app.

Main changes:
1. Safer, more controlled sharing
   - Public share links can now have an expiry date. Admins can set a workspace default, and viewers see a clear notice once a link has expired.
   - The shared links table has a new Expires column and a menu to set a preset or custom expiry, or remove it.
   - Guests can no longer join groups or create custom emoji. Permissions on document user lists are tighter too.
2. Faster, clearer search
   - Search filters are redesigned as a row of chips that is easier to scan and extend.
   - Date filters now offer a custom date range for Created, Updated and Published.
   - Mention and link suggestions appear faster, and suspended users no longer show up in them.
3. Richer editing
   - Tables can now be filtered by column right in the editor.
   - Images, videos, PDFs and embeds share one set of resize handles, with an aspect ratio lock so width and height can change independently.
   - Mentions can be switched between inline and card display from a hover menu.
   - Pasting a URL over an existing link now replaces the link. Menus can be filtered by typing, and several spacing issues around images and lists are fixed.
4. Easier administration and settings
   - General and Profile settings now save automatically, and the settings layout is tidier.
   - Notification settings are grouped into collapsible sections.
   - Export completion now appears in the notifications center with a download button.
   - Admins can reconnect an authentication provider without breaking members' linked accounts.
   - Self-hosted workspaces see preview pages for Enterprise-only settings, with upgrade options.
5. Smoother everyday use
   - Changes such as settings and toggles appear instantly and roll back if saving fails.
   - Mobile fixes: public share search moves into the header, header buttons no longer overlap the menu button while editing, and the status bar color and sticky hover states on touch screens are fixed.
   - Greek is now a supported language, with refreshed translations in many others.
   - Nested documents show correctly under their shared parent in the sidebar.

Technical and maintenance work:
- Released v1.13.0 and moved to Node.js 26.13.1.
- Database performance work: new indexes, narrower row locking, lock timeouts on requests, and batched or cached lookups for backlinks, shares, Slack and Notion imports.
- Import reliability: empty or canceled imports no longer block new ones, archive reads are limited, and import attachments are scoped to the importing team.
- Security hardening across session and authentication tokens, passkey challenges, S3 upload policies, log and error-report sanitization, and MCP update validation.
- Smaller locale files and fewer locale fetches for faster page loads.
- Fewer error alerts when the database is read-only or briefly unavailable.
- Fixes for the document search index limit, duplicate revisions and Slack notifications on Done, and Markdown export of nested callouts.
- Replaced the GitLab client library and the deprecated url.parse(), and split the server routes into focused modules.
- Routine dependency updates (React 19.3.1, AWS SDK, ProseMirror, react-day-picker, date-fns, uuid and others).
```

### outline: asked directly + PRs pasted

```text
Headline: Outline v1.13 makes shared content easier to control and explore, with expiring share links, filterable tables, a redesigned search filter bar, and smoother settings and notifications.

Main changes:
1. Safer, more controlled sharing
   - Public share links can now have an expiry date. A new Expires column and a Set expiry menu in the shared links list let admins manage expiry in one place.
   - Guests can no longer join groups or add custom emoji, so they only see content explicitly shared with them.
   - Admins can reconnect a sign-in provider (for example after a Google domain change) without breaking members' linked accounts.
2. Find and work with information faster
   - Search filters have a new chip bar. Users can filter by author, collection, document type and status, and can pick custom date ranges for created, updated and published dates.
   - Tables in documents can be filtered by column, including in reading mode, without changing the document for other readers.
   - Menus and toolbar dropdowns can be filtered by typing, and mention suggestions load faster and no longer include suspended users.
3. Better editing experience
   - Images, videos, PDFs and embeds now share the same resize handles. PDFs get an aspect ratio lock, so landscape PDFs can be sized correctly.
   - Mentions have a hover menu to switch between inline and card display.
   - Several editor fixes: pasting a URL over a link now replaces it, there is no more stray blank line above images, and the code block copy toolbar no longer jumps to the wrong block.
4. Clearer settings and notifications
   - General and Profile settings now save automatically, and settings pages have a tidier layout.
   - Notification settings are grouped into collapsible sections with a switch to turn a whole group on or off.
   - Finished exports now show up in the notifications center with a Download button. The email is skipped if the user has already read the notification.
5. Polish for mobile and global teams
   - Public shares on mobile have search as a header button. Fixes stop header actions from overlapping the menu button and correct the status bar colour on iOS Safari.
   - Greek is now available as a language, and translations were updated across all supported languages.
   - Admins on the community edition can see which paid features exist, and which plan includes them, on new settings pages.

Technical and maintenance work:
- Released v1.13.0 and updated Node.js to 26.13.1.
- Faster page loads: locale files are much smaller, stale translations are refreshed after upgrades, and the sidebar no longer jumps when a document is created.
- Optimistic saves: setting changes appear instantly and roll back if the save fails.
- Performance work on backlinks, Notion imports, document share lookups, Slack jobs and database locking, plus new database indexes.
- Import fixes: empty imports no longer block new ones, relative image paths are no longer downloaded, and archive reads are limited.
- Search indexing can no longer fail on very large documents, such as long CJK imports.
- Reliability: database maintenance causes less error noise, migrations no longer hang when two instances start together, and Datadog request tracing is more accurate.
- Security hardening: tighter permissions on the document users list, session and passkey handling, S3 upload policy and log and error-report sanitization.
- MCP fixes: document update modes are validated, and Microsoft 365 Copilot can register as an OAuth client.
- Invite-accepted emails now respect unsubscribe, and email wording says workspace instead of team.
- Routine dependency upgrades (React, date picker, uuid, diff, ProseMirror, AWS SDK and others); the GitLab client was replaced with a lightweight one.
```

### outline: asked directly + PRs pasted, same budget

```text
Headline: This sprint made Outline easier to search, share and edit, with table filters, expiring share links and a faster, steadier app.

Main changes:
1. Smarter search and filters
   - Search has a new filter bar, including custom date ranges.
   - Filter table rows by column, even in reading mode, without changing the document.
   - Type in any menu to quickly find the item you need.
2. Safer sharing
   - Set expiry dates on public share links.
   - See and change expiry for each link in the shared links list.
   - Guests can no longer join groups or create custom emoji.
3. Better editing
   - Resize images, videos, PDFs and embeds with consistent handles.
   - Lock or unlock a PDF's aspect ratio, so landscape PDFs fit.
   - Switch mentions between inline and card display from a hover menu.
4. Simpler settings
   - General and Profile settings now save automatically, with no Save button.
   - Notification settings are grouped into collapsible sections with one switch each.
   - Admins can reconnect a sign-in provider and keep member accounts linked.
5. Export and notifications
   - Finished or failed exports now show in the notifications panel.
   - Download an export straight from its notification.
   - Export emails are skipped if you already read the notification.
6. Better on mobile
   - Public share pages now have search in the header on mobile.
   - Editing buttons no longer cover the sidebar menu button on phones.
   - The iPhone Safari status bar shows the right color.

Technical and maintenance work:
- Faster mention suggestions, document opening, backlinks and Notion imports, with smaller language files.
- Edits and settings changes now appear instantly and roll back if saving fails.
- Fixed document saves failing on very large documents with many distinct terms.
- Calmer error handling during database maintenance, plus stronger log and token security checks.
- Fixed startup hangs when two instances run migrations together.

Also shipped:
- Greek is now available as a language option.
- Enterprise-only settings pages now show which plan includes them.
- Lighter menu headers, with no divider above groups.
- Pasting a URL over a link now replaces the link.
- Suspended users no longer appear in mention suggestions.
- Imports with nothing to import now fail instead of blocking new imports.
- Fixed an empty line above images at the start of a paragraph.
- Unsubscribing from invite accepted emails is now respected for SSO sign-ins.
- Language files now refresh after upgrades, so translations don't go stale.
- Code block hover toolbar no longer jumps to the block above.
- Notifications popover now closes when you open another page.
- Sidebar no longer jumps when you create a document inline.
- Markdown imports no longer try to download missing relative images.
- Microsoft 365 Copilot can now register as an MCP client.
- Full-width tables now display correctly in the template editor.
- Fixed nested shared documents in the sidebar and trash list filtering.
```

sprint-review's checks on outline:

- warning: This sprint: Outline gets easier to filter, share and keep tidy. (The reader got stuck here: Vague claim; 'keep tidy' not explained.)
- corrected: Search filters now sit in a compact bar of chips above results. → Search filters sit in one compact bar above the results. (Rewritten because the reader got stuck: What are 'chips'? Unclear what users see.)
- corrected: User filter order, title-only icon and plural wording are corrected → Search fixes: the user filter's order, the title-only icon and plural wording (Rewritten because the reader got stuck: Which problems were wrong before? Cannot retell the change.)
- corrected: Filter choices are written into the page address, so a filtered search can be shared → Copying the browser link of a filtered search shares the same filters. (Rewritten because the reader got stuck: 'Page address' unclear; what does the user actually do?)
- corrected: Menu group headers are lighter, with no divider above them → Section headings in menus look lighter, with no line above them. (Rewritten because the reader got stuck: Which menus, and what difference for users?)
- corrected: Locked placeholder pages show admins which plan includes Audit log and other features → Locked features show admins which plan includes them, such as Audit log. (Rewritten because the reader got stuck: What is a locked placeholder page? Unclear when seen.)
- corrected: Admins can reconnect a sign-in provider and keep member accounts linked → Admins can reconnect the sign-in service, and members keep their linked accounts. (Rewritten because the reader got stuck: Reconnect when, and what problem does this solve?)
- corrected: Aspect ratio lock and corner handles for resizing PDFs and media → Resize PDFs and media by dragging corners, with a proportion lock. (Rewritten because the reader got stuck: Jargon; what does the user do or gain?)
- corrected: Hover button switches mentions between inline and card display → Hovering a mention shows a button to switch between text and card. (Rewritten because the reader got stuck: Inline versus card display not explained; which button?)
- corrected: Drag handle appears only when hovering the editor side → The handle for dragging content appears only when hovering the editor's side. (Rewritten because the reader got stuck: What is the drag handle and 'editor side'?)
- corrected: Nested shared documents appear under their shared parent in sidebar → The sidebar groups shared sub-documents under the shared document they belong to. (Rewritten because the reader got stuck: Unclear what changed from before.)
- corrected: Mobile public shares show search as a header icon → On phones, shared pages show a search icon in the header. (Rewritten because the reader got stuck: Where was search before? Unclear change.)
- corrected: Export email is skipped if you read the notification first → The export email is not sent if you read the notification first. (Rewritten because the reader got stuck: Unclear which email, and how it is skipped.)
- corrected: Mention suggestions load faster → The list of people suggested when you type a mention loads faster. (Rewritten because the reader got stuck: No detail on what was changed or how much faster.)
- corrected: Typing in an open menu narrows its items to what you want. → Typing in an open menu shows only the items that match. (Rewritten because the reader got stuck: Which menus exactly, and what is typed?)

### plausible: sprint-review

```text
Headline: Getting into Plausible got smoother, from sign-up to AI assistants.

Main changes:
1. AI assistants
   - ChatGPT can connect, which failed before with older protocol versions
   - A new query tool lets an assistant ask for a site's stats
   - Unsupported protocol versions now get a correct error reply
2. Sign-up
   - The check runs while typing and again on submit
   - Invited users and SSO sign-ins are not affected
   - Only self-service sign-ups are checked, and only in the cloud edition
3. Team switcher
   - My Personal Sites shows even when there are no other teams
   - Teams are sorted in the list
   - Team setup can start from My Personal Sites
4. Pricing page
   - Matches the invoice option already on the home page pricing
   - Sites and team members share one line in the enterprise plan

Technical and maintenance work:
- Checks of external app and domain addresses are harder to abuse
- Groundwork for moving billing to Paddle's newer billing system
- API requests are now recorded behind a flag, for usage tracking
- Dependencies are updated and tested automatically
- Old code and one-off tools are removed and code is reorganised

Also shipped:
- Deletion notice email subjects show the deletion date
- Trial accounts can send at most 10 team invites per 24 hours
- Long text no longer spills out of cells in settings tables
- New site setup now goes to provisioning by default
```

### plausible: asked directly

```text
Headline: This sprint made Plausible easier to connect to AI assistants, safer against signup abuse and fraud, and clearer for teams and billing, while we laid the groundwork for a move to Paddle Billing.

Main changes:
1. Ask your analytics from AI assistants
   - AI assistants that connect through MCP can now query your stats directly with a new query_stats tool.
   - ChatGPT and other clients that use older MCP protocol versions can now connect. We also fixed an incorrect error response for unsupported versions.
   - We now test our MCP support against the official conformance suite, so it stays compatible as the standard evolves.
2. Safer signups and team invitations
   - Self-service signups with disposable email addresses are now rejected in the cloud edition. Invited users and SSO users are not affected.
   - Trial accounts are limited to 10 team member invitations per 24 hours, which helps stop abuse. Subscribers have a separate limit.
   - Hardened security around outbound requests, including SSO domain verification and OAuth client lookups.
3. Clearer teams, billing and notices
   - The team switcher always shows My Personal Sites. Teams are now sorted consistently and the styling matches the rest of the account menu.
   - Invoices now appear on the in-app pricing page.
   - Account deletion notice emails now show the actual deletion date in the subject line.
   - New sites now go through the provisioning flow by default instead of the register flow.
   - Long text in settings and admin tables no longer overflows its cells.
4. Better visibility into API usage
   - We now record each API request made with a credential, including who made it and which site it targeted. We keep these records for 3 months.
   - Support and product teams will be able to see how teams use the API once this is surfaced.

Technical and maintenance work:
- Paddle Billing groundwork: new database tables, a combined view of Classic and Billing subscriptions, Billing IDs on all plans and enterprise plans, and billing-aware limits, locking and usage checks.
- Added a billing_webhook_failures table and a billing interval on Billing subscriptions.
- Removed the triggers on the combined subscriptions view.
- Hardened the SSRF protection: it no longer follows redirects and no longer creates unbounded atoms. OAuth client metadata fetching now stops when a response is over the size limit.
- Removed the app-side SSO domain verification escape hatch, and made the SSO tests independent of DNS.
- Restructured the stats query code into a clearer Query module namespace. This prepares for a separate funnel query, and fixed a latent bug in the case-sensitivity filter validation.
- Separated site transfers from regular invitations in the teams code.
- Reverted the temporary switch of the priority email stream back to normal.
- Removed the one-off email suppression backfill and dead code in the query API schema.
- Updated frontend and end-to-end test dependencies, including minimatch, eslint and typescript-eslint.
```

### plausible: asked directly + PRs pasted

```text
Headline: This sprint Plausible became connectable from ChatGPT and other AI assistants, signups got tighter against abuse, and the groundwork for the Paddle Billing move was laid.

Main changes:
1. AI assistants can connect to Plausible
   - ChatGPT can now connect to Plausible, which it could not before because it uses an older version of the MCP protocol. Plausible now supports versions from 2025-03-26 through 2025-11-25.
   - An assistant connected through MCP can now query stats with the new query_stats tool.
   - We now check our MCP server automatically against the official conformance test suite, so other AI clients should connect more reliably.
2. Safer signups and team invites
   - Self-service signups with disposable email addresses are now rejected on the cloud version. Invited users and SSO users are not affected.
   - Trial accounts are now limited to 10 team member invites per 24 hours, which cuts down on abuse.
   - Connecting third-party apps to Plausible is more robust, and fetching an app's details stops early if the response is too large.
3. Clearer pricing, billing and account screens
   - The in-app pricing page now lists payment by invoice for enterprise plans, matching the website. Sites and team members now share one line in the enterprise feature list.
   - Account deletion notice emails now show the actual deletion date in the subject line.
   - The team switcher always shows My Personal Sites, and teams are sorted consistently.
   - Long text in settings tables (shields, API keys, connected apps, security and others) no longer overflows its cells.
4. Better insight into API usage
   - Stats API and Sites API requests can now be logged per team and kept for 3 months. It is behind a feature flag and not yet switched on for everyone.
   - This will help support and sales see how customers use the API, and will help with billing.

Technical and maintenance work:
- Paddle Billing groundwork: new database tables and a combined view of Classic and Billing subscriptions. Billing IDs were added to the static and enterprise plans, and limits, locking and usage checks now handle both subscription types.
- New table to store billing webhook events that failed processing, so they can be debugged and replayed.
- Hardened the outbound request client used for app and SSO domain checks. It no longer follows redirects and fixes an unbounded growth of internal resources (the atom count issue).
- Removed the app-side escape hatch for SSO domain verification, so tests no longer depend on DNS.
- Stats query code was reorganised under one module namespace, and filter and date parsing were separated as groundwork for funnel queries. A latent bug in the case-sensitivity filter check was fixed.
- Site transfers were separated from regular invitations in the code.
- The API credential and site are now assigned earlier in the API authorization plug, with no change to responses. This supports the request logging.
- Reverted the temporary email priority stream switch.
- Removed dead code: a one-off Postmark suppression backfill and an unused comparison_mode schema definition.
- Updated front-end dev dependencies (minimatch, eslint and typescript-eslint) in the app and in the e2e tests.
```

### plausible: asked directly + PRs pasted, same budget

```text
Headline: This sprint, Plausible connected to ChatGPT and AI tools, tightened signup and security, and prepared the move to Paddle Billing.

Main changes:
1. AI assistant connections
   - ChatGPT can now connect to Plausible, after a compatibility fix for older protocol versions.
   - AI tools can query your stats through the new query_stats tool.
   - Connection requests from AI apps are checked more safely and stop early on oversized data.
2. Cleaner signups
   - Self-service signups with disposable email addresses are now rejected on the cloud version.
   - Invited members and SSO users can still join with any address.
   - Trial accounts can send at most 10 team invites per 24 hours.
3. Pricing page update
   - The in-app pricing page now lists payment by invoice for enterprise plans.
   - Enterprise plan features are tidier, with sites and team members shown on one line.
4. Team switching improvements
   - My Personal Sites now always appears in the team switcher.
   - Teams are sorted consistently, and switcher text matches other account menu links.
5. Clearer deletion emails
   - Deletion notice emails now show the actual deletion date in the subject line.
   - Customers can see at a glance how long they have left.
6. API usage tracking
   - Stats API and Sites API requests are now recorded per team, kept for three months.
   - Teams get a foundation for future API usage insights, still behind a feature flag.

Technical and maintenance work:
- Groundwork for Paddle Billing: new subscription tables, plan IDs, and billing-type handling across limits and billing screens.
- Hardened outbound requests for SSO and app approvals: redirects no longer followed, memory growth fixed.
- MCP server now tested in CI against the official conformance suite.
- Query code reorganized under a clearer module structure, preparing for funnel queries.
- Billing webhook failures are now stored for debugging and replay.

Also shipped:
- Long text no longer overflows table cells in settings pages.
- New site setup now defaults to the provisioning flow instead of registration.
- Priority email stream restored after a temporary switch to the default stream.
- Site transfers are separated from regular invitations in the code.
```

sprint-review's checks on plausible:

- warning: This sprint: Getting into Plausible got smoother, from sign-up to AI assistants. (The reader got stuck here: 'Smoother' says no concrete change; what actually happens?)
- warning: ChatGPT can connect, which failed before with older protocol versions (The reader got stuck here: What is a protocol version, and why did it fail?)
- warning: Unsupported protocol versions now get a correct error reply (The reader got stuck here: Unclear what this means for a user or assistant.)
- warning: A new query tool lets an assistant ask for a site's stats (The reader got stuck here: Unclear how this differs from 'read stats' already stated.)
- warning: Teams are sorted in the list (The reader got stuck here: Sorted by what? Name, date? Unclear what changes.)
- warning: Team setup can start from My Personal Sites (The reader got stuck here: What does 'team setup' mean and how does it start?)
- warning: Also shipped: New site setup now goes to provisioning by default (The reader got stuck here: What is provisioning, and what does the user see?)
- warning: Sites and team members share one line in the enterprise plan (The reader got stuck here: Unclear what the user sees or why it matters.)
- warning: Also shipped: Long text no longer spills out of cells in settings tables (The reader got stuck here: Which text, which tables? Hard to picture the change.)
- warning: The check runs while typing and again on submit (The reader got stuck here: Unclear what the user sees when an address is rejected.)


## The input

| Repository | Range | Read on | Commits | Pull requests | Same as pinned |
|---|---|---|---|---|---|
| excalidraw/excalidraw | 2026-11-09 to 2026-11-22 | 9c2e462 | 16 (9c2e462 to 1440f2d) | 15 | yes |
| outline/outline | 2026-11-09 to 2026-11-22 | ee3c88b | 127 (ee3c88b to 3402c2a) | 40 | yes |
| plausible/analytics | 2026-11-09 to 2026-11-22 | 418da46 | 34 (418da46 to 021c419) | 11 | yes |

Both ways read the same commits through sprint-review's GitHub reader. sprint-review ran its real pipeline (pull requests on; issues, releases, the changelog and screenshots off). The direct ask got the commits as a `git log --stat`-style paste and the same request as in `--compare` (in `budget`, with sprint-review's limits and an "also shipped" list). The judge, the same model told it is an independent reviewer, got the commit log and the pull requests as evidence and the two decks as plain text under neutral names, and was asked twice with the decks swapped. See docs/benchmark.md for the prompts and their limits.

Spent: about $2.88 in 60 calls; estimated before the run: 60 calls, about 649,849 input and 62,400 output tokens with claude-sonnet-5-5: about $1.92.

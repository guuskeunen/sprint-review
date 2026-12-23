# Editing and presenting

## Most of the time: just present it

The deck is a draft, but it's written to be presented as it is. Read it through once, glance at `checks.md`, and go.

## Changing the content

### In the editor

Making a review in a terminal opens the deck in your browser right away, with **Download** to share it as a PDF or PowerPoint and **Edit** to change it. The editor keeps running in the terminal for that button until Ctrl+C. Later, or for an older review:

```bash
npx @guuskeunen/sprint-review edit sprint-reviews/2026-11-16/review.json
```

`--no-edit` opens nothing and starts no editor; neither happens in CI or without a terminal. The editor is a local page in your browser: the content on the left, the live deck on the right. Every change shows in the deck as you type, before you save. Click into a theme and the preview jumps to its slide. *What changes for you* has the lines per group of the audience, when the review has them. Each point of a theme has an icon menu: pick one to show it above the point on the slide, or *(no icon)* to take it off. *Also changed* is a list of lines: add, change or remove the changes users notice that didn't become a theme. Word counts show the same limits the checks use. **Save and rebuild** (or Ctrl/⌘ + S) writes `review.json` and rebuilds `deck.html` next to it (and `deck.pptx`, see [PowerPoint](#powerpoint)). Ctrl+C in the terminal stops the editor.

**Open live view** shows the deck on its own in a new window, for a second screen or a call: it follows every edit as you type and the slide you're working on.

**From the deck:** a deck opened from your disk has an **Edit** button in the top right corner. It opens the editor when it's running; when it isn't, it shows the command that starts it for this deck, ready to copy. Next to it, **Download** gives a PDF (every slide a page, through the print dialog), a copy of the deck to pass on, and the PowerPoint when one was written with the deck (by default, when `pptxgenjs` is installed). Published and shared decks don't show Edit; they show **Download** in its place, with the PDF, the deck as one HTML file that works offline, and the PowerPoint when a published `deck.pptx` sits next to the deck.

**Downloading from the editor:** **Download** in the editor's top bar gives a PDF, a PowerPoint and the deck as one HTML file. It saves your edits first, so you get what you see. Every download is named after the product, the review and its dates, such as `excalidraw-sprint-review-2026-11-09-to-2026-11-27.pdf`, so it still says what it is in a colleague's inbox. The PowerPoint is made on the spot, also when the review was written without `--pptx` (it needs `pptxgenjs`, see [PowerPoint](#powerpoint)).

The editor only listens on `127.0.0.1`, and only the page it opened can talk to it. `--port` picks another port (default 4321).

### By hand

Everything on the slides is in `review.json`, next to the deck:

```json
{
  "version": 1,
  "title": "Sprint review November 16, 2026",
  "period": "November 3 to November 16, 2026",
  "headline": "The front desk sees a whole customer on one page",
  "themes": [
    {
      "title": "Customer profile",
      "icon": "users",
      "value": "quality",
      "effect": "Front desk staff see everything a customer bought or had repaired on one page.",
      "layout": "auto",
      "points": ["Purchases, repairs and services sit in one list with their source"],
      "notes": "Open the customer page for Sarah Mitchell and point at the source labels.",
      "screen": null
    }
  ],
  "forAudience": [{ "group": "sales", "lines": ["The front desk sees which bikes a customer owns"] }],
  "alsoShipped": ["Receipts show which branch did the repair"],
  "underTheHood": [{ "text": "Vite is up to date", "kind": "maintenance" }],
  "questions": ["Which repairs would you still type in by hand?"],
  "screens": [],
  "milestones": [{ "text": "Book a repair online", "done": true }],
  "usage": [{ "label": "repairs booked", "value": 312, "previous": 268 }]
}
```

What you can change:

| To… | Edit |
|---|---|
| Fix a word | Any `headline`, `text`, `title`, `effect` (the slide's title), `points`, `notes`, `lines` of `forAudience`, `alsoShipped` or `questions`. |
| Reorder themes | Move items in `themes`. |
| Drop a slide | Remove the theme, the screen from `screens`, or empty `alsoShipped` or `underTheHood`. |
| Change what a group of the audience hears | `forAudience`: a `group` and its `lines` (the *What changes for you* slide; empty it to drop the slide). |
| Add a change users notice | A line in `alsoShipped` (the *Also changed* slide; a review without the list has no such slide). |
| Change an icon | `icon`, see `sprint-review icons`. |
| Put an icon above a point | Write the point as `{ "text": "…", "icon": "clipboard-check" }` instead of a line of text. `icon` takes a name from `sprint-review icons`; an optional `tone` colors it: `accent` (the default), `good`, `bad` or a hex color such as `#7c3aed`. The HTML deck shows the icon; the PowerPoint and `review.md` show the words. |
| Change the cover's picture | `cover`: `{ "picture": "none" }`, `"logo"`, `"auto"` or a screen's name, and `"title"` for the word under the logo. It overrides [`deck.cover`](configuration.md) for this deck; the editor's *Cover* card has the same menu. |
| Change what a theme brings | `value`: `faster`, `quality`, `less_manual_work`, `less_risk`, `insight`, or `null`. |
| Remove a theme's picture | Set `screen` to `null`. |
| Change a slide's layout | `layout`: `auto`, `split`, `full`, `icon`, `text` or `card` (see [design](design.md#theme-layouts)). |
| Label a line under the hood | `kind`: `security`, `reliability`, `speed` or `maintenance`. |
| Fix a number | `usage`. |

Then rebuild:

```bash
npx @guuskeunen/sprint-review render sprint-reviews/2026-11-16/review.json
```

`render` also picks up config changes: a new logo, color, goal or labels show up in old reviews when you render them again.

## PowerPoint

Some teams present from PowerPoint or Keynote, or want to add a slide by hand. When `pptxgenjs` is installed (`npm i -D pptxgenjs`), `deck.pptx` is written next to the deck with every review: the same slides, editable, with the speaker notes in the notes pane. That's `output.pptx: auto`, the default; `false` turns it off, `true` makes a missing `pptxgenjs` an error, and `--pptx` asks for it for one run. `render` and the editor rebuild it too.

It has the HTML deck's look: the cover and the closing on your brand color with the rings, framed screenshots, the theme icons, the value chip, and lines between rows. Every text stays a text box you can edit. A screenshot with blank page around it is trimmed, and one too tall to read whole shows its top across the frame.

**Fonts.** A PowerPoint file names its fonts but can't carry web fonts, and a computer without them picks any substitute (LibreOffice picks a serif, with other line breaks). So by default (`output.pptxFonts: safe`) a brand font that not every Windows and Mac computer has becomes Arial in `deck.pptx`; Arial, Georgia, Verdana, Tahoma, Trebuchet MS, Times New Roman and Courier New stay as they are. If everyone who opens the file has your brand fonts installed, `output.pptxFonts: brand` names them instead. The HTML deck carries its fonts inside, so it is not affected.

`npm audit` may then report `image-size`: `pptxgenjs` lists it as a dependency but never calls it, so the advisory doesn't reach sprint-review, and only a `pptxgenjs` release can remove it. To clear the report, add this to your `package.json`:

```json
"overrides": { "image-size": "^2.1.0" }
```

The HTML deck stays the richer one: animations, the presenter window and before-and-after wipes don't exist in PowerPoint.

## Presenting

Open `deck.html` in any browser. It has no outside dependencies, so it also works offline and from a USB stick.

| Key | Does |
|---|---|
| → ↓ Space Enter PageDown | Next slide |
| ← ↑ Backspace PageUp | Previous slide |
| Home / End | First / last slide |
| F | Full screen |
| P | Presenter window: speaker notes, the next slide's title and a timer, for your own screen |
| N | Show the speaker notes at the bottom of this window |

Click the right two thirds of the screen to go forward, the left third to go back. Swipe on a phone or tablet. The address ends in `#3` on slide 3, so a link can open on a specific slide.

The animations respect your system's *reduce motion* setting.

## Exporting to PDF

Print the deck (Cmd/Ctrl + P) and choose **Save as PDF**. Every slide becomes one 16:9 page, without animations or controls. Turn on **Background graphics** in the print dialog to keep the colors.

## Sharing

- **Send the file.** `deck.html` is one file, usually a few hundred kilobytes with screenshots.
- **Host it.** Any static host works: GitHub Pages (see [the GitHub Action guide](github-action.md#a-shareable-link-with-github-pages)), Netlify, S3, an intranet.
- **Paste the summary.** `review.md` is ready for a pull request, Slack or an email.

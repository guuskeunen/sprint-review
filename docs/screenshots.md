# Screenshots

Before and after pictures are what make a sprint review land. sprint-review can add two kinds of pictures:

- **Before and after slides** for screens that changed during the sprint, with one line on what to look at.
- **A screenshot on a theme slide**, when one shows what the theme is about.

There are five ways to get them: from your visual tests, from two folders, taken by the tool from URLs you choose, taken by a script of your own and kept on your machine (best on staging with demo data, so no customer data ends up on a slide), or close-ups the model writes a script for while it makes the review. Screenshots are always optional: without them, theme slides show an icon instead and the deck still looks complete.

Which to pick:

| | Works best when | The catch |
|---|---|---|
| `git` | You have visual tests | Only the screens your tests photograph |
| `folder` | You'd rather pick the pictures yourself, or the app is hard to reach from a script | Somebody must remember a *before* picture at the start of the sprint, with the same crop |
| `capture` | The app can be opened from your machine | It needs a login: a saved session, or a test account |
| `local` | You can script the pictures yourself, such as close-ups of new features with Playwright on test data | The pictures live on one machine; a review made elsewhere (CI) doesn't have them |
| `generate` | New features hide in panels and dialogs that no fixed script opens, and nobody keeps a list of close-ups up to date | It sends your kit and the changed frontend files to the model, and needs Playwright where the review is made |

## Option 1: pictures from your visual tests (`git`)

If your project has visual regression tests (Playwright `toHaveScreenshot`, Cypress, Storybook, Chromatic exports…), the reference pictures live in the repository and change in the same commit as the UI. That makes them perfect: real screens, made-up test data, and a history.

```yaml
screenshots:
  source: git
  dir: e2e/__screenshots__/screens.spec.ts
  names:
    dashboard: Dashboard
    customer-page: Customer page
  ignore: { left: 240, top: 64 }
```

How it works:

1. It lists the PNG files under `dir` that changed during the sprint.
2. For each one it takes the version at the start and at the end of the sprint. A picture that only appeared during the sprint uses its first version as "before".
3. It compares them pixel by pixel, skipping `ignore.left` pixels on the left of desktop pictures (a side menu) and `ignore.top` pixels at the top (a top bar). So adding one menu item doesn't mark every screen as changed. Small differences (anti-aliasing, a moving background) stay under the tolerance.
4. On desktop it crops both pictures to where the change is, so the slide shows that part large.
5. The AI writes one line per changed screen on what to look at, or skips it when the change is too small. Only screens with such a line get a slide.

`dir` is a path from the repository root.

## Option 2: two folders (`folder`)

Export or take pictures any way you like, and put them in two folders:

```
screens/
  before/
    dashboard-desktop.png
    customer-page-desktop.png
    customer-page-phone.png
  after/
    dashboard-desktop.png
    customer-page-desktop.png
    customer-page-phone.png
```

```yaml
screenshots:
  source: folder
  before: screens/before
  after: screens/after
```

Pictures that are in both folders and differ are compared exactly as above. Pictures in `after` are also available for theme slides.

## Option 3: the tool takes them (`capture`)

No visual tests? Give sprint-review the pages and it photographs them with Playwright. Each run keeps the pictures in a folder per day; the next review compares the last pictures from before the sprint with the newest ones. A review from one release to the next (`--from v1.0.0 --to v1.1.0`) also takes pictures from the day of the first release as its before.

```bash
npm install --save-dev playwright-core   # uses the Chrome you have installed
# or: npm install --save-dev playwright && npx playwright install chromium
```

```yaml
screenshots:
  source: capture
  baseUrl: https://staging.example.com
  pages:
    customer-page: /customers/1042      # screen key: path or full URL
    planner: /planner?branch=north
    planner-progress:                   # one element: a card, a panel, a chart
      url: /planner?branch=north
      selector: "section:has(h2:text-is('Progress'))"
    margin:                             # opened first: steps run before the picture
      url: /rates
      selector: "[data-testid=margin-card]"
      steps:
        - fill: { "Hours per week": "32", "Sale rate": "75" }   # plain words: the field's label
        - click: "text=Calculate"                               # else a Playwright selector
        - wait: "[data-testid=margin-verdict]"                  # a selector to appear, or milliseconds
  devices: [desktop, phone]             # default: desktop
  mask: [".email", "[data-private]"]    # painted over before the picture is taken
  hide: ["[aria-label=Chat]"]           # invisible while the picture is taken: a chat button, a cookie bar
  storageState: .auth/staging.json      # optional: a logged-in session (see below)
  wait: 800                             # ms after the page settles, default 500
  storage: .sprint-review/screenshots   # default
  names:
    customer-page: Customer page
```

Take today's pictures:

```bash
npx @guuskeunen/sprint-review capture
```

You rarely need to: making a review takes today's pictures first when its sprint ends today and there are none yet (`onReview: false` turns that off). Those are this review's *after* and the next review's *before*. If they can't be taken (logged out, the app is down), the review says so and goes on with the pictures there are. Keep the storage folder between runs: commit it, or cache it in CI. The first run has nothing to compare with, so its pictures only show on theme slides. A review only uses pictures taken by the sprint's last day, since later ones can show work from after it. When all of them are later, or none were taken during the sprint, it says so.

### Logging in

Two ways, pick one:

- **A saved session** (simplest). Log in once in a browser that saves the session: `npx playwright-core codegen --channel=chrome --save-storage=.auth/staging.json https://staging.example.com/login`, log in, close the window. Point `storageState` at the file and keep it out of git. Capture saves the session back after every run, because apps often hand out a new token on each visit and the old one stops working. It lasts as long as the app keeps a session alive between reviews; when it is gone, capture stops with "Not logged in" and you log in again.
- **A test account** (for CI, or an app that logs you out often). Capture fills in the login form itself. The config names the environment variables that hold the values, never the values. Use an account that can see only demo data. It doesn't work with single sign-on or two-factor login.

```yaml
  login:
    url: /login
    fields:
      "input[type=email]": SCREENSHOT_EMAIL        # names of environment variables
      "input[type=password]": SCREENSHOT_PASSWORD
    submit: "button[type=submit]"
```

When a page sends capture to a login page (`/login`, `/signin`, `/auth`), it stops right away rather than photographing the login page ten times.

- **Components make the best slides.** A selector crops the picture to one card or panel, which reads far better on a slide than a whole page, whose text ends up a few pixels tall. The writer prefers them, and they are taken at twice the sharpness (whole pages at normal sharpness, to keep the deck small) (any Playwright selector works: CSS, `text=`, `:has()`, `xpath=`). A selector that finds nothing is skipped and named in the output.
- **Steps open what the picture is about.** `click`, `fill`, `press` (a key, such as `Enter`) and `wait` run in order after the page loads, so a dialog, a panel or a filled-in form can be photographed. A field named in plain words is found by its label; anything with selector syntax is a Playwright selector. A step that can't be done skips that picture and is named in the output; the rest goes on.
- **`hide` takes floating widgets out of the picture**, such as a chat button over the corner of a card. Playwright applies it while taking the picture, so the page's Content Security Policy can't block it.
- **Point it at staging with demo data**, never production. `mask` is a safety net, not a plan.
- **No Playwright browser download?** Set `SPRINT_REVIEW_CHROME` to a Chrome or Chromium binary.

## Option 4: your own script (`local`)

Some pictures don't belong in your visual tests: a close-up of each new feature is useful for one review, and as a test it would fail the build at every small change and make a pull request of every update. Let your own script take them, and sprint-review keep them on this machine, never in git or CI:

```yaml
screenshots:
  source: git                          # your visual tests, as before (or folder, capture, or none)
  dir: web/e2e/__screenshots__
  local:
    command: npm --prefix web run review-shots   # run from the repository root
    output: web/review-shots                     # where it writes its PNG files
    # storage: .sprint-review/local-screenshots  # default; keep it out of git
  names:
    rates: Cost price and margin
```

Making a review whose sprint ends today runs the command first, unless today's pictures are there already, and copies the PNG files it wrote (`rates-desktop.png`; older files in `output` are left alone) into a folder per day. `sprint-review capture` takes them on demand. A review uses the newest pictures by the sprint's last day, and compares them with the last ones before it started, so a close-up that changed gets a before-and-after slide and a new one is there for its theme slide. A screen the main source also has keeps the main source's picture. `onReview: false` turns the automatic run off. `source: local` uses these pictures only.

If the command fails, the review says so and goes on with the pictures there are.

## Option 5: close-ups written at review time (`generate`)

A fixed list of close-ups needs a pull request every sprint: a script per new feature, its test data, a name and a description in the config. Nobody keeps that up, so the features hidden in a panel or a dialog get no picture. With `generate`, sprint-review writes the close-ups itself, for the themes it just found:

```yaml
screenshots:
  source: git                                       # or folder, capture, local, or leave it out
  dir: web/e2e/__screenshots__
  generate:
    kit: apps/web/e2e/review-shots/kit.ts           # read first: what a script imports, and an example
    scripts: apps/web/e2e/review-shots/generated    # where the scripts go; keep it out of git
    command: npm --prefix apps/web run review-shots # runs every script in that folder
    output: apps/web/e2e/review-shots/out           # where they write their PNG files
    # storage: .sprint-review/generated-screenshots # default; keep it out of git
    # interact: look                                # only look: no forms filled in, no buttons that save (default use)
    # deny: [/settings, /admin]                     # paths a script may not open or call
    # denyMethods: [DELETE]                         # request methods blocked in every script
```

When a review of a sprint that ends today is made, after the themes are chosen and their pictures checked:

1. **The page of each close-up, opened first.** In one call, the model names the page each close-up starts on, a path in your app such as `/rates`. sprint-review writes a small probe per page that opens it with the kit's `test` and saves its accessibility snapshot (the real buttons, headings and labels), runs `command` once for all of them, and deletes the probes. The kit has to export `test`, and Playwright 1.49 or later. A page the model can't name, or a probe that fails, just leaves that script without its page.
2. **A script per theme slide without a picture.** The model reads the kit, the files the kit imports by a relative path (its fixtures, screens and test setup, up to 40,000 characters, so it uses records and names that exist), the page the probe saw, and the theme's changed frontend files (components, views, routes, and the files they import, such as the API types; tests and stories are left out) and writes one Playwright script, `<key>.spec.ts` in `scripts`, that opens the feature and calls the kit's close-up helper with the screen key it was given: the theme's title in lowercase with dashes, `margin-calculator`. The script brings the feature into the state the slide describes (a panel open, fields filled in, the result showing) and photographs the whole section that holds the change, not the smallest card. Only themes with a slide of their own get one (the first two, three or four by [`deck.density`](configuration.md#deck), and any you give a layout in the editor): the themes past those share a slide of cards, which shows no picture. With `generate` on, `limits.themeScreens` defaults to `limits.themes`, so every theme slide can get a picture; a limit you set wins.
3. **One run for all of them.** `command` runs once. A script may answer an API call the kit doesn't with `page.route` and made-up data.
4. **A check of each picture** against the slide's text, as for any picture (with `check` on). A script that failed, took no picture, or took one that doesn't show the change, is written once more with its own error, the picture, and the page as it was when the script failed (Playwright's accessibility snapshot, `error-context.md`, with the real buttons and labels; the probe's page when there is none), and the command runs again for those. A theme that still has no good picture keeps its icon.
5. **Named and described from the theme:** the theme's title is the picture's name and its slide title the alt text, so the config needs no `names` or `descriptions` for these.
6. **Kept, then cleaned up.** The pictures go into a folder per day in `storage`, like `local`'s, so the next sprint has them as "before". The scripts are deleted. Nothing is committed and nothing runs in your CI.

**It gets better with every review.** A script whose picture made it onto a slide is kept in `storage`, under `scripts/`, with the files it was written from. A new script gets the two kept scripts closest to its theme (the same feature first, then the most changed files in common) as examples of how to open your app and find things in it. These are the tool's own notes, never committed and never run again: at most the newest 20 are kept. Delete the folder to start over. In CI, cache `storage` between runs to keep them ([how](github-action.md#screenshots-taken-in-ci)).

**`replace: true`** also writes a script for a theme whose picture is a whole desktop page. When its close-up passes the check, the slide shows the close-up instead; otherwise the page stays. It costs one more call per such theme.

`checks.md` lists each close-up, kept or dropped with the reason (for a failed script, its own error). A sprint that ended before today gets none, since the scripts open the code as it is now; `onReview: false` turns it off. `sprint-review capture` doesn't take them: they need the review's themes. In a GitHub workflow, install Playwright's Chromium before the action.

**What it costs:** one call that names the pages, one call per theme to write its script, one more per retry, and the picture check that runs anyway. `--dry-run` counts them.

### What a script may do

sprint-review does not stop a script from changing data or opening a page. The scripts are written by a model and run with your command, against whatever your kit opens: **the kit decides what a click can reach.**

- **Mock the API (recommended).** A kit whose `test` starts the app with its API answered by made-up data (`page.route`, or a mock server) needs no login, and nothing a script clicks reaches real data. With this, the default `interact: use` is safe: a script may fill in a form and press Save, because nothing is saved anywhere.
- **A live environment is a risk.** A kit that logs in to a staging or demo site (with `storageState` or a login, as [`capture`](#logging-in) does) gives the model's scripts that session: a script may approve, reject, delete, save, send or invite there, or open admin pages, and other people may see it. `sprint-review doctor` warns when the kit logs in to a site that is not this machine. If you can't mock the API, use a test account that can't do much, on data you can reset, and set the three settings below.

Three settings narrow what a script does:

- **`interact: look`** asks the model only to look: go to a page, open tabs, panels, menus and dialogs, hover and scroll. It never fills in a form or presses a button that saves, sends, approves, rejects, invites or deletes. A feature that only shows after a form is filled in gets no close-up.
- **`deny`** lists paths in your app a script may not open or call, such as `/settings` or `/admin`, and everything under them. sprint-review writes a guard, `sprint-review-guard.ts`, next to the scripts: the kit's `test`, extended to block every request to such a path, and to close a page that your app's own routing moves to one. Each script imports the kit through it; a script that doesn't, or that imports Playwright's own `test` or a browser, is not run. A page on the list is not probed either. The guard is deleted with the scripts.
- **`denyMethods`** blocks requests with those methods, such as `DELETE` or `PUT`, through the same guard. Blocking by method alone is not enough for an app that changes data with `POST` and also reads with it (server functions, RPC, GraphQL): there, list the paths that change data in `deny`.

A blocked request fails the script with the reason (`sprint-review blocked what screenshots.generate.deny forbids: DELETE /api/rates/1`), so the retry knows to stay away. The kit's own mocks are asked first: a request your kit answers never reaches the network, so the guard doesn't block it. The guard catches a model's mistake; it is not a sandbox, since a script is code that runs on your machine.

**Rules in the kit win.** Write the rules for your app in the kit, in plain words (`// Never open a candidate's Delete dialog`): the model is told that rules in the kit that limit what a script may do win over its own instructions, in either mode. A rule can only narrow what a script does, never widen it.

### A good kit file

The kit is what the model knows about your test setup, so it decides how good the scripts are. Keep it to one file of a few hundred lines that exports:

- **`test` and `expect`** with the app started and its API mocked on made-up data, so a script needs no login, no customer data shows, and nothing a script clicks changes real data (see [what a script may do](#what-a-script-may-do)).
- **The fixtures**: the records the mocked API returns, so a script can open a known customer or order. Files the kit imports by a relative path are sent with it, so the fixtures can live in their own file.
- **The screens**: the routes of the app, with a line on what each one shows.
- **A close-up helper**, `closeUp(page, name, element)`, that hides floating widgets, photographs the element at a fixed width, and writes `<name>-desktop.png` to `output`.
- **One example close-up**, written the way you want them: go to a page, open the panel, wait until it is filled in, call `closeUp`.

Make the command run only what is in the scripts folder, and pass when it is empty: a Playwright project of its own with `--pass-with-no-tests`, for example, switched on by an environment variable so it never runs with your other tests.

## Close-ups with Playwright

A whole page shows a card or a dialog only when it is open, and too small to read on a slide. A close-up opens the feature on test data and photographs that element alone. With Playwright, a project of its own keeps them out of your test runs:

```ts
// e2e/review-shots/close-ups.spec.ts: run with `playwright test --project=review-shots`
import { test, expect } from '@playwright/test'

const CLOSE_UPS = [
  {
    name: 'rates', // the file is rates-desktop.png; screenshots.names gives it a readable name
    async open(page) {
      await page.goto('/rates')
      await page.getByLabel('Monthly salary').fill('3400')
      await page.getByLabel('Sale rate per hour').fill('75')
      await expect(page.getByTestId('margin-verdict')).toBeVisible()
    },
    element: (page) => page.getByTestId('cost-price-card'),
  },
]

test.use({ viewport: { width: 1440, height: 900 } })
for (const shot of CLOSE_UPS) {
  test(shot.name, async ({ page }) => {
    await shot.open(page)
    await shot.element(page).screenshot({
      path: `review-shots/${shot.name}-desktop.png`,
      animations: 'disabled',
      // Floating widgets (a chat button, a cookie bar) are not part of the feature.
      style: '[aria-label="Chat"] { visibility: hidden !important }',
    })
  })
}
```

Point `local.command` at that project, `local.output` at `review-shots`, and add the folder to `.gitignore`.

- **Use the test data your other tests use** (a mocked API, fixtures), so no customer data ends up on a slide.
- **Photograph the element, not the page.** sprint-review leaves a picture that is clearly narrower than the whole pages as it is, instead of cropping it again. Prefer elements wider than tall: a tall one (one column) is shown whole but small. A board of columns reads better than one column.
- **Hide floating widgets with `style`** (or `stylePath` on `toHaveScreenshot`). A `<style>` tag added with `page.addStyleTag` can be blocked by the page's Content Security Policy, and the widget stays in the picture without an error.
- **Keeping close-ups in your visual tests instead?** `--update-snapshots` rewrites only pictures that fail the comparison, so a change under the suite's tolerance (a small widget in a large picture) keeps the old picture. Delete the file to write it fresh.

## When pictures are missing

Everything that goes wrong with the pictures is a warning in `checks.md`, not only a line in the log: screenshots that could not be taken (a browser that doesn't start, a `local` command that fails), pages `capture` skipped, pictures left out because of their date, a video that isn't there or is over 8 MB, and a deck with no picture at all although screenshots are set up. In CI, the job summary shows them.

To fail the run instead, set `required: true` (or pass `--require-screenshots`). A capture that fails then stops the run before any model call, so it costs nothing; a run that finds no picture at all for the deck fails at the end. Pictures that were taken but fit no slide don't fail it: a sprint of changes nobody can see on a screen gets a deck with icons, and the warning. `sprint-review doctor` starts the browser to check it works.

## File names

| File name | Screen key | Device |
|---|---|---|
| `customer-page-desktop.png` | `customer-page` | desktop |
| `customer-page-phone.png` | `customer-page` | phone |
| `customer-page-mobile.png` | `customer-page` | phone |
| `customer-page.png` | `customer-page` | desktop |
| `dashboard-mobile-chromium-linux.png` | `dashboard` | phone (Playwright's browser and platform suffix is dropped) |

The screen key turns into a readable name ("customer-page" → "Customer page") unless you set one in `names`. The writer chooses a theme's picture by that name alone, without seeing the picture, so name a screen after what it shows: "Editor with the minimap open" gets put on the minimap slide, while "Editor" may get left off as too general. The order of `names` is also the order of the slides.

A desktop before-and-after slide shows the part of the page around the change. When the change runs past the bottom of that part, the part grows down to show it whole.

Phone pictures are shown upright, in a phone frame: one phone screen around the change, with the change framed, and → zooms in on where it starts. A phone picture gets a before and after slide only when the desktop picture of the same screen did not change too; otherwise the desktop slide shows the change, larger.

## Short video clips

A feature you click through shows better moving. Record a few seconds of it with any screen recorder, save it as `.mp4` or `.webm` (8 MB at most, since it goes inside the deck), and name it per screen key:

```yaml
screenshots:
  source: git
  dir: e2e/__screenshots__
  videos:
    planner: docs/clips/planner.mp4
```

A theme showing that screen plays the clip muted in a loop while its slide is open, with the screenshot as its first frame. With reduced motion, in PowerPoint and on paper, the screenshot shows.

## Dark mode

With `brand.theme: dark`, a light screenshot glares on the black slides. If your app has a dark mode, give the deck dark pictures too:

- **Capture:** set `screenshots.darkMode: true` and every page is also photographed in the app's dark mode (Playwright's `colorScheme: dark`). It only works when the app follows the system setting.
- **Git or folders:** add the dark picture next to the light one with `-dark` in the name: `planner-desktop-dark.png`.

The dark deck uses a dark pair when both the before and the after picture have one, and the light pair otherwise, so a comparison never mixes the two (that would count every screen as changed). A light picture on the dark deck is dimmed a little.

## Letting the model look at the pictures

The writer never sees the screenshots: it chooses one by its name. A close-up named "The 3 Ws" can then land on a theme it only sounds close to. Two ways to fix that:

- **Describe them yourself** in `descriptions`, a line per screen key. Free, and nothing extra is sent.
- **Let the model look**, which it does unless you turn it off:

```yaml
screenshots:
  source: capture
  check: false   # keep the screenshots on this machine
```

Before writing, the model does two things:

- **It says in a line what each picture shows**, so the writer chooses by what is on it.
- **It compares each changed screen's before and after picture**, and says in a line the one change that matters most to a user, and where it is. The writer writes the before-and-after slide from that, not from a guess based on the commit text, and the frame on the slide goes around that change, even when something else changed higher up the page. A screen whose pictures differ only in their data (other names, numbers, dates, more rows), or only in placeholder text, an empty-state message or sample data, gets no slide, and `checks.md` says so.

After writing, it gets each theme's picture with the slide's text and says whether the picture shows what the slide says. A picture that doesn't is taken off, and so is one of the right screen that shows only empty states, placeholders or test data where the change would be (cards that all say "not rated yet"): the slide shows its icon, and `checks.md` says why. A line you wrote in `descriptions` is used as is.

**A close-up of the change.** When the model checks a theme's desktop picture, it also says where on it the change is. If that is one part of the page (a card, a panel, a field), the slide shows that part with some room around it instead of the whole page, which is too small to read on a slide. `checks.md` lists the slides that got one. Phone pictures are one screen already and stay whole, and so does a picture that is a close-up of one element already: a `capture` page with a `selector`, or a picture clearly narrower (under 90%) than the widest desktop picture, since whole pages are as wide as the window. Set `closeUps: false` for whole pictures.

The model answers in the deck's `language`. Its lines are also the pictures' alt text, in the deck and the PowerPoint, so a screen reader says what a screenshot shows.

**A second run pays only for new pictures.** The answers are kept in `picture-memory.json` in the output folder, by the picture's own bytes, the model and the language. Run the same sprint again, or the next sprint with screens that didn't change, and those questions cost nothing. A new picture, model or language is asked again. Commit the file next to your reviews (or keep it in your CI cache) to share it; delete it to start over. It holds only the model's one-line answers, never the pictures.

What it costs and sends:

- **One small call per screen, one per changed screen (both pictures), and one per theme with a picture**, each only the first time. Each picture is scaled down to 1280 pixels wide (the top of a long page). With Gemini or Claude, a few cents per review.
- **The screenshots go to your model provider,** with your `mask` applied, so use demo data. With Ollama or LM Studio they stay on your machine; pick a model that reads images (Qwen2.5-VL, Llama 3.2 Vision, Gemma 3).
- **A model that can't read images** leaves the pictures as they are, with a warning in `checks.md`. When the first three questions all fail (a wrong model name, a model without image support), the run stops asking about pictures at once instead of failing every call: one warning says why and points to `sprint-review doctor --live`.
- **Describing the pictures and comparing before with after run at the same time**, four calls at a time each, so they add seconds, not minutes.

`sprint-review doctor` says whether the check is on and where the pictures go.

## Tips

- **Use made-up data in your test fixtures.** Then the pictures are safe to show anywhere.
- **Photograph each new feature up close.** A whole page shows a card or a dialog only if it is open, and too small to read. A script that opens the feature and photographs that element, kept on your machine with `screenshots.local`, gives its theme slide a picture. When a theme slide has none, `checks.md` names it under *Theme slides without a picture*, with how to add one.
- **Set `ignore` to your layout's menu and top bar sizes**, in pixels at the screenshot's resolution.
- **Connect areas to screens** so a theme about an area shows its screen:

```yaml
areas:
  planner: { icon: calendar, label: Workshop planner, screen: planner }
```


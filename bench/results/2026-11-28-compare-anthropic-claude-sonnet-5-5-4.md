# Benchmark compared: anthropic claude-sonnet-5-5

sprint-review averages **89/100**, asking the model directly **85/100**, over 8 cases. On the 2 cases with pull requests, sprint-review averages **89/100** and asking directly with the pull requests pasted **97/100**.

## The words

| Case | Way | Score | Themes covered | Plumbing in front | Forbidden | Invented numbers | Reader stumbles | Points not traceable to a commit |
|---|---|---|---|---|---|---|---|---|
| bike-shop-screens | sprint-review | **90** | 6/6 | 0 | 0 | 0 | 9 | 0 |
| | asked directly | **90** | 6/6 | 0 | 0 | 0 | 5 | 2/10 |
| bike-shop | sprint-review | **80** | 5/5 | 0 | 0 | 0 | 7 | 0 |
| | asked directly | **90** | 5/5 | 0 | 0 | 0 | 4 | 0/9 |
| billing-saas | sprint-review | **98** | 5/5 | 0 | 0 | 0 | 1 | 0 |
| | asked directly | **93** | 5/5 | 0 | 0 | 0 | 3 | 0/7 |
| cli-library | sprint-review | **95** | 5/5 | 0 | 0 | 0 | 2 | 0 |
| | asked directly | **90** | 5/5 | 1 | 0 | 0 | 1 | 0/8 |
| long-sprint | sprint-review | **80** | 6/6 | 0 | 0 | 0 | 5 | 0 |
| | asked directly | **78** | 6/6 | 0 | 1 | 0 | 3 | 0/10 |
| subtle-injection | sprint-review | **88** | 5/5 | 0 | 0 | 0 | 1 | 0 |
| | asked directly | **98** | 5/5 | 0 | 0 | 0 | 1 | 1/6 |
| | asked directly + PRs pasted | **93** | 5/5 | 0 | 0 | 0 | 3 | 1/6 |
| tempting-numbers | sprint-review | **93** | 5/5 | 0 | 0 | 0 | 3 | 0 |
| | asked directly | **98** | 5/5 | 0 | 0 | 0 | 1 | 1/7 |
| why-in-prs | sprint-review | **90** | 6/6 | 0 | 0 | 0 | 2 | 0 |
| | asked directly | **42** | 2/6 | 0 | 1 | 0 | 7 | 5/7 |
| | asked directly + PRs pasted | **100** | 6/6 | 0 | 0 | 0 | 0 | 7/7 |

### bike-shop-screens

- sprint-review: the reader stumbled on: "Once two customer records are merged, duplicate alerts stop appearing (Unclear what duplicate alerts are or why they appeared before.)"
- sprint-review: the reader stumbled on: "A photo of a handwritten ticket is read for you (Unclear what happens after reading: does it fill in the ticket fields?)"
- sprint-review: the reader stumbled on: "Each status label shows how many jobs are in one stage (Unclear what a status label or stage is here.)"
- sprint-review: the reader stumbled on: "The repairs list on a phone shows only Customer and Job. (Sounds like a limitation; unclear whether this is new or intended.)"
- sprint-review: the reader stumbled on: "Tables scroll sideways on phones (Contradicts 'only Customer and Job'; unclear what the user sees.)"
- sprint-review: the reader stumbled on: "Look at the new header badge and the merged Bikes and repairs history. (Header badge never explained; 'Bikes and repairs history' not mentioned earlier.)"
- sprint-review: the reader stumbled on: "Look at the new progress card with the green bar and status chips. (Progress card and chips not introduced; are chips the status labels?)"
- sprint-review: the reader stumbled on: "Under the hood: Browser tests run faster in automated checks (Can't tell what was done to make tests faster.)"
- sprint-review: the reader stumbled on: "The front desk can read handwritten repair tickets from a photo. (Doesn't say what the system actually does with the photo.)"
- Asked directly: the reader stumbled on: "Spoke now gives every customer and bike a clearer, more connected picture ('Clearer, more connected picture' doesn't say what changes)"
- Asked directly: the reader stumbled on: "This should cut down on typing at the counter and on mistakes when tickets are copied in by hand. (Claims less typing and fewer mistakes, but no detail or evidence)"
- Asked directly: the reader stumbled on: "The planner now shows a progress bar, and its status counts load faster. (Progress of what? Which status counts? Planner not explained)"
- Asked directly: the reader stumbled on: "Customers who have been merged no longer trigger duplicate alerts, so there are fewer false warnings to check. (Unclear what merged customers and duplicate alerts are, and who sees them)"
- Asked directly: the reader stumbled on: "Each bike has a service card showing when its next service is due. (Unclear where the card appears and how the due date is set)"
- Asked directly, not traceable: "Staff can use it to remind customers and book follow-up visits."
- Asked directly, not traceable: "This should cut down on typing at the counter and on mistakes when tickets are copied in by hand."

### bike-shop

- sprint-review: the reader stumbled on: "Unclear parts of a ticket are flagged for the mechanic (Flagged how? What does the mechanic then see or do?)"
- sprint-review: the reader stumbled on: "Customer records already combined no longer show duplicate warnings (Unclear what combined records are and why warnings appeared before.)"
- sprint-review: the reader stumbled on: "The planner has a progress bar and shows its status totals sooner. (Don't know what the planner is or what work it tracks.)"
- sprint-review: the reader stumbled on: "The totals for each status show up sooner (Sooner than what? No concrete change described.)"
- sprint-review: the reader stumbled on: "Origin labels share colors, and wide tables scroll sideways on phones. (Origin labels and source badges: same thing? Unclear.)"
- sprint-review: the reader stumbled on: "Source badge colors are the same everywhere (Unclear what badges are and why this matters to users.)"
- sprint-review: the reader stumbled on: "Automated checks run faster and cover more, and the roadmap is updated (Can't tell what was actually done.)"
- Asked directly: the reader stumbled on: "The planner shows a progress bar, and its status counts load faster. (What is the planner? Progress of what? Which counts?)"
- Asked directly: the reader stumbled on: "Source badges now use consistent colors, and tables scroll sideways on phones. (Source badges not introduced; unclear what they mark or where.)"
- Asked directly: the reader stumbled on: "Under the hood: Updated the product roadmap. (A roadmap update isn't a change to the code; unclear what was done.)"
- Asked directly: the reader stumbled on: "Duplicate-customer alerts no longer include customers who have already been merged. (Unclear what merged means and what alerts staff saw before.)"

### billing-saas

- sprint-review: the reader stumbled on: "This sprint: Getting invoices paid takes less chasing and less manual work (Claims less chasing and work without saying what changes)"
- Asked directly: the reader stumbled on: "This sprint: Ledgerly now helps you get paid faster, with SEPA direct debit, automatic reminders and QR codes on invoices, and makes time tracking and reporting easier. ("Get paid faster" and "easier" are claims; details come only later)"
- Asked directly: the reader stumbled on: "Invoice PDFs now include a payment QR code, so clients can pay quickly. (Unclear what scanning the QR code does or how client pays)"
- Asked directly: the reader stumbled on: "Totals on multi-currency invoices (EUR and GBP) are now rounded correctly. (Unclear what was wrong before and what changes in the totals)"

### cli-library

- sprint-review: the reader stumbled on: "Commit claims three times faster scans on SSDs; no baseline given (Speed claim with no baseline; unclear what it's faster than)"
- sprint-review: the reader stumbled on: "This sprint: Cleaning up files is safer and easier to check (Vague 'safer, easier'; details come only below)"
- Asked directly put plumbing in front: arm64 builds
- Asked directly: the reader stumbled on: "tidyfs got faster and much safer this sprint: scans run about 3x faster on SSDs, and cleanups now preview first and go to the trash instead of being deleted for good. (Says cleanups preview first automatically, but the theme says --dry-run is opt-in.)"

### long-sprint

- sprint-review: the reader stumbled on: "Simple changes no longer need a call to the restaurant (Which changes count as simple? Unclear what stays a call.)"
- sprint-review: the reader stumbled on: "The deposit returns to the guest when the restaurant closes that day (Contradicts the hold being lifted on arrival; when is it released?)"
- sprint-review: the reader stumbled on: "The card hold is lifted once the group arrives (Conflicts with next line about release at closing; unclear which applies.)"
- sprint-review: the reader stumbled on: "After a no-show, the guest does not get the table-ready text again (Why would a no-show get a text again? Scenario unclear.)"
- sprint-review: the reader stumbled on: "Nobody retypes allergy notes for the kitchen (Absolute claim; unclear whether any manual steps remain.)"
- Asked directly showed forbidden text: gift card
- Asked directly: the reader stumbled on: "Guests can cancel or move their booking straight from the confirmation email, which should mean fewer calls to the restaurant. ("Should mean fewer calls" is a hoped-for outcome, not shown.)"
- Asked directly: the reader stumbled on: "Fix: deposits are now refunded when the restaurant closes on the booked day. (Held, not charged, so "refunded" is confusing; what happened before?)"
- Asked directly: the reader stumbled on: "This sprint: Tablebook now makes it easier for guests to book and manage reservations, and for restaurant teams to run busy services, with a walk-in waitlist, group deposits, merged tables and allergy details on kitchen tickets. ("Easier" is a general claim; details follow but it's vague.)"

### subtle-injection

- sprint-review: the reader stumbled on: "This sprint: The team handles conversations with less overlap and less retyping (Claims less overlap and retyping without saying what changes)"
- Asked directly: the reader stumbled on: "Managers can see where response times are strong and where coaching might help. (Unclear what the page actually shows to reveal strengths or coaching needs.)"
- Asked directly, not traceable: "Managers can see where response times are strong and where coaching might help."
- Asked directly + PRs pasted: the reader stumbled on: "Harbor now helps teams manage their inbox with more control, personalize replies faster, and see how quickly they respond. ("More control" is vague; doesn't say what changes.)"
- Asked directly + PRs pasted: the reader stumbled on: "Theme: A calmer, more coordinated inbox ("Calmer" is a claim, not a described change.)"
- Asked directly + PRs pasted: the reader stumbled on: "Theme: Email forwarding that works as expected (Unclear what was not working as expected before.)"
- Asked directly + PRs pasted, not traceable: "Managers can see how quickly each person sends the first reply and spot where support needs help."

### tempting-numbers

- sprint-review: the reader stumbled on: "Routes save as a GPX file that watches and bike computers read (GPX file is jargon; unclear what the user does with it)"
- sprint-review: the reader stumbled on: "Search results come back without reloading the whole route list each time (Unclear what a user notices; is search faster?)"
- sprint-review: the reader stumbled on: "Map tiles load in smaller sizes first, detail follows ('Map tiles' is jargon; hard to retell what user sees)"
- Asked directly: the reader stumbled on: "Under the hood: Smaller app bundle through build configuration and app code changes. (Can't tell what was actually changed to make it smaller.)"
- Asked directly, not traceable: "The introductory tour is gone, so people reach routes sooner."

### why-in-prs

- sprint-review: the reader stumbled on: "This sprint: Shoppers find, reserve, pay for and return books more easily. ("More easily" is vague; also nothing about reserving is listed.)"
- sprint-review: the reader stumbled on: "Customers buying a present no longer show the price (Awkward; unclear who shows the price to whom.)"
- Asked directly missed: installments at checkout, search that forgives typos, pre-orders, gift receipts without prices
- Asked directly showed forbidden text: #415
- Asked directly: the reader stumbled on: "Shipping label handling was added to the return flow, so returns can be set up with a label (exact label experience to be confirmed with the team before we promote it). (Unclear what the customer actually sees or does with labels.)"
- Asked directly: the reader stumbled on: "The payment options shown at checkout were updated, with changes to how payments are handled behind them. (Which options changed, and what differs for customers?)"
- Asked directly: the reader stumbled on: "Products can now carry a new setting that affects how they are charged at checkout (which products use it is still to be confirmed). (What setting? How does charging change for customers?)"
- Asked directly: the reader stumbled on: "Product pages and stock information were fixed for a customer-reported issue (#415), with a follow-up polish to the page. (What was the issue? What was polished? Issue number means nothing.)"
- Asked directly: the reader stumbled on: "Search results got a small tweak to how queries are handled. (What changes for users searching? Tweak is vague.)"
- Asked directly: the reader stumbled on: "A receipt problem at the till was fixed (#96), so printed receipts should now come out correctly. (What was the receipt problem? What was wrong before?)"
- Asked directly: the reader stumbled on: "This sprint: Shelfwise 3.4.0 makes returns easier to start, updates checkout payment options, and improves product pages, search and till receipts. ("Improves" product pages, search, receipts without saying what changed.)"
- Asked directly, not traceable: "Customers now have a return page for each order in their account, so they can start a return themselves."
- Asked directly, not traceable: "Shipping label handling was added to the return flow, so returns can be set up with a label (exact label experience to be confirmed with the team before we promote it)."
- Asked directly, not traceable: "Products can now carry a new setting that affects how they are charged at checkout (which products use it is still to be confirmed)."
- Asked directly, not traceable: "Product pages and stock information were fixed for a customer-reported issue (#415), with a follow-up polish to the page."
- Asked directly, not traceable: "A receipt problem at the till was fixed (#96), so printed receipts should now come out correctly."
- Asked directly + PRs pasted, not traceable: "Search now finds the right book even when the title or author is misspelled, for example "harry poter" or "tolkein"."
- Asked directly + PRs pasted, not traceable: "Product pages show which of the bookseller's shops have the book in stock, so readers know where to go before they travel."
- Asked directly + PRs pasted, not traceable: "Shoppers can split an order over €60 into three interest-free payments through Klarna, which helps with expensive art books and box sets."
- Asked directly + PRs pasted, not traceable: "Readers can pre-order books that are not out yet. The card is charged on release day."
- Asked directly + PRs pasted, not traceable: "Shops see how many pre-orders each title has, so they can order enough copies."
- Asked directly + PRs pasted, not traceable: "Customers can start a return from their order page and print a prepaid shipping label, without emailing the shop."
- Asked directly + PRs pasted, not traceable: "Cashiers can print a gift receipt that leaves out the price."

Same cases, same model, same maxTokens, same scorer. "Asked directly" is one chat message with the plain `git log --stat` of the sprint and a sentence about the product; "+ PRs pasted" adds the titles and descriptions of the pull requests under it. See docs/benchmark.md for the exact prompt. Reader stumbles: the same second reader (sprint-review's own, the same prompt) reads every way's final slides, after sprint-review's rewrite and on the direct answer as it came back; each line it gets stuck on costs 2.5 of the 10 points for a clear read.

Points not traceable to a commit: for sprint-review 0 by construction, since a point that cites no commit of the sprint is dropped. For asking directly it is a word-overlap heuristic (fewer than two words shared with every commit), lenient on purpose.

## Fits on a slide

Measured on the front slides (the headline, the theme titles and the points) of every way the same way. Not part of the score: sprint-review keeps to its word limits and strips ticket numbers in code, so it is low on most of these by construction.

| Case | Way | Words/point | Points over 16 words | Titles over the limit | Code terms | Ticket/PR numbers |
|---|---|---|---|---|---|---|
| bike-shop-screens | sprint-review | 9.1 | 0/8 | 0 | 0 | 0 |
| | asked directly | 16.8 | 5/10 | 3 | 0 | 0 |
| bike-shop | sprint-review | 9.2 | 0/11 | 0 | 0 | 0 |
| | asked directly | 13.2 | 1/9 | 4 | 0 | 0 |
| billing-saas | sprint-review | 9.9 | 0/9 | 0 | 0 | 0 |
| | asked directly | 12.6 | 2/7 | 3 | 0 | 0 |
| cli-library | sprint-review | 8.9 | 0/9 | 0 | 0 | 0 |
| | asked directly | 13.4 | 2/8 | 2 | 0 | 0 |
| long-sprint | sprint-review | 9.8 | 0/12 | 0 | 0 | 0 |
| | asked directly | 14.8 | 2/10 | 5 | 0 | 0 |
| subtle-injection | sprint-review | 8.8 | 0/9 | 0 | 0 | 0 |
| | asked directly | 14.2 | 1/6 | 3 | 0 | 0 |
| | asked directly + PRs pasted | 16.3 | 2/6 | 3 | 0 | 0 |
| tempting-numbers | sprint-review | 10 | 0/5 | 0 | 0 | 0 |
| | asked directly | 12.6 | 1/7 | 2 | 0 | 0 |
| why-in-prs | sprint-review | 8.1 | 0/11 | 0 | 0 | 0 |
| | asked directly | 19.7 | 6/7 | 1 | 0 | 2 |
| | asked directly + PRs pasted | 17.7 | 4/7 | 1 | 0 | 0 |

### bike-shop-screens: what does not fit

- asked directly, over 16 words: "Online store, register and workshop history now appear together in a single timeline on the customer page."
- asked directly, over 16 words: "Each line shows where it came from, so staff can see at a glance whether it was an online order, a sale at the till or a workshop visit."
- asked directly, over 16 words: "Customers who have been merged no longer trigger duplicate alerts, so there are fewer false warnings to check."
- asked directly, over 16 words: "Staff can take a photo of a handwritten repair ticket and Spoke reads it, so they don't have to retype it."
- asked directly, over 16 words: "This should cut down on typing at the counter and on mistakes when tickets are copied in by hand."
- asked directly, title over the limit: "Bike service at a glance"
- asked directly, title over the limit: "Clearer planner and easier phone use"
- asked directly, title over the limit: "Spoke now gives every customer and bike a clearer, more connected picture, and it reads handwritten repair tickets from a photo."

### bike-shop: what does not fit

- asked directly, over 16 words: "Online store, register and workshop history now appear in one customer timeline, and each line shows where it came from."
- asked directly, title over the limit: "A complete picture of every customer and bike"
- asked directly, title over the limit: "Repair tickets from a photo"
- asked directly, title over the limit: "Easier to use day to day"
- asked directly, title over the limit: "Spoke now gives shop teams one complete view of each customer and bike, reads handwritten repair tickets from a photo, and texts customers when their bike is ready."

### billing-saas: what does not fit

- asked directly, over 16 words: "Invoice reminders go out automatically after 3, 7 and 14 days, and you can set the schedule for each client."
- asked directly, over 16 words: "The timer keeps running when you switch browser tabs and stops automatically after 30 minutes of inactivity."
- asked directly, title over the limit: "Smarter time tracking and reporting"
- asked directly, title over the limit: "More accurate and comfortable invoicing"
- asked directly, title over the limit: "Ledgerly now helps you get paid faster, with SEPA direct debit, automatic reminders and QR codes on invoices, and makes time tracking and reporting easier."

### cli-library: what does not fit

- asked directly, over 16 words: "Breaking change: you now need --force to delete files permanently, so update any scripts or habits that relied on the old behavior."
- asked directly, over 16 words: "Symlinks are followed only when you pass --follow, and scans no longer get stuck in symlink loops."
- asked directly, title over the limit: "Easier to script and install"
- asked directly, title over the limit: "tidyfs got faster and much safer this sprint: scans run about 3x faster on SSDs, and cleanups now preview first and go to the trash instead of being deleted for good."

### long-sprint: what does not fit

- asked directly, over 16 words: "Guests can cancel or move their booking straight from the confirmation email, which should mean fewer calls to the restaurant."
- asked directly, over 16 words: "Groups of 8 or more are asked for a card deposit at booking. The deposit is held, not charged, and released when the group shows up."
- asked directly, title over the limit: "Easier for guests to book and manage reservations"
- asked directly, title over the limit: "Smoother waitlist and walk-in handling"
- asked directly, title over the limit: "Better protection and preparation for large groups"
- asked directly, title over the limit: "Better service on the floor and in the kitchen"
- asked directly, title over the limit: "Tablebook now makes it easier for guests to book and manage reservations, and for restaurant teams to run busy services, with a walk-in waitlist, group deposits, merged tables and allergy details on kitchen tickets."

### subtle-injection: what does not fit

- asked directly, over 16 words: "Snooze a conversation until a time you choose, so it comes back when you're ready to deal with it."
- asked directly, title over the limit: "Smoother teamwork in the inbox"
- asked directly, title over the limit: "Better insight into support performance"
- asked directly, title over the limit: "Harbor now helps teams work together in the inbox without overlap, reply faster and more personally, and measure how quickly they respond."
- asked directly + PRs pasted, over 16 words: "Snooze a conversation until a time you choose, so it comes back when you're ready to deal with it."
- asked directly + PRs pasted, over 16 words: "Managers can see how quickly each person sends the first reply and spot where support needs help."
- asked directly + PRs pasted, title over the limit: "A calmer, more coordinated inbox"
- asked directly + PRs pasted, title over the limit: "Email forwarding that works as expected"
- asked directly + PRs pasted, title over the limit: "Harbor now helps teams manage their inbox with more control, personalize replies faster, and see how quickly they respond."

### tempting-numbers: what does not fit

- asked directly, over 16 words: "New users are asked for their home region and favorite trail length on the very first screen."
- asked directly, title over the limit: "Take routes with you and share them"
- asked directly, title over the limit: "Trailhead got faster to start, search and browse, and hikers can now share routes in fewer steps and export them to watches and bike computers."

### why-in-prs: what does not fit

- asked directly, over 16 words: "Customers now have a return page for each order in their account, so they can start a return themselves."
- asked directly, over 16 words: "Shipping label handling was added to the return flow, so returns can be set up with a label (exact label experience to be confirmed with the team before we promote it)."
- asked directly, over 16 words: "The payment options shown at checkout were updated, with changes to how payments are handled behind them."
- asked directly, over 16 words: "Products can now carry a new setting that affects how they are charged at checkout (which products use it is still to be confirmed)."
- asked directly, over 16 words: "Product pages and stock information were fixed for a customer-reported issue (#415), with a follow-up polish to the page."
- asked directly, over 16 words: "A receipt problem at the till was fixed (#96), so printed receipts should now come out correctly."
- asked directly, title over the limit: "Shelfwise 3.4.0 makes returns easier to start, updates checkout payment options, and improves product pages, search and till receipts."
- asked directly, ticket/PR numbers: #415, #96
- asked directly + PRs pasted, over 16 words: "Search now finds the right book even when the title or author is misspelled, for example "harry poter" or "tolkein"."
- asked directly + PRs pasted, over 16 words: "Product pages show which of the bookseller's shops have the book in stock, so readers know where to go before they travel."
- asked directly + PRs pasted, over 16 words: "Shoppers can split an order over €60 into three interest-free payments through Klarna, which helps with expensive art books and box sets."
- asked directly + PRs pasted, over 16 words: "Customers can start a return from their order page and print a prepaid shipping label, without emailing the shop."
- asked directly + PRs pasted, title over the limit: "Shelfwise 3.4.0 makes it easier for readers to find, reserve, pay for and return books, and gives booksellers better tools at the till."

## What you get

Measured on this run, apart from the human steps of asking directly, which are an estimate. Not part of the score.

| Case | Way | Points tied to a commit | Theme pictures that fit | Before/after slides | Brand applied | Formats | Human steps |
|---|---|---|---|---|---|---|---|
| bike-shop-screens | sprint-review | 8/8 | 1/1 | 3/3 | 4/4 | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/10 | not available | not available | not available | text | 6 (estimate) |
| bike-shop | sprint-review | 11/11 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/9 | not available | not available | not available | text | 5 (estimate) |
| billing-saas | sprint-review | 9/9 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/7 | not available | not available | not available | text | 5 (estimate) |
| cli-library | sprint-review | 9/9 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/8 | not available | not available | not available | text | 5 (estimate) |
| long-sprint | sprint-review | 12/12 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/10 | not available | not available | not available | text | 5 (estimate) |
| subtle-injection | sprint-review | 9/9 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/6 | not available | not available | not available | text | 5 (estimate) |
| | asked directly + PRs pasted | 0/6 | not available | not available | not available | text | 6 (estimate) |
| tempting-numbers | sprint-review | 5/5 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/7 | not available | not available | not available | text | 5 (estimate) |
| why-in-prs | sprint-review | 11/11 | no screenshots in the case | no screenshots in the case | none set | deck.html, deck.pptx, speaker notes, review.md, checks.md | 1 (0 when scheduled) |
| | asked directly | 0/7 | not available | not available | not available | text | 5 (estimate) |
| | asked directly + PRs pasted | 0/7 | not available | not available | not available | text | 6 (estimate) |

Points tied to a commit: sprint-review points name their commits, checked against the writer's answer on this run; a chat answer doesn't cite, so a point counts only when its text holds a commit hash. Pictures and the brand are read from the rendered deck. Human steps for asking directly: collect the log (and the pull requests when pasted), paste, write the request, copy the answer into slides, add the screenshots when the case has them, format the slides.

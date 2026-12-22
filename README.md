# habo319 — Volunteer Check-in

A simple site where volunteers in the 319 grant program check in, record attendance, and log hours.

**Status:** check-in works end to end. The home page is the check-in for whichever event is open right now.

## Pages

- **Home page** https://a-cuita.github.io/habo319/: the check-in for whichever event's check-in is open right now (if two overlap, the one that started first). On a wide screen like the event iPad it's the iPad layout below; on a phone, the phone layout. When nothing is open it shows the next event and when its check-in opens, and switches over on its own once it does.
- **Event check-in** `?e=CODE`: what an event's QR code opens. A volunteer starts with their email or phone: if it matches someone registered for the event or who's checked in before, the page offers only their first name and last initial ("Pat S.") to tap; anyone else enters their name. Then they agree to the event's waivers, sign with a finger, and are checked in. Their phone remembers their details for next time. The lookup works only while the event's check-in is open.
- **Workshops** (S12-P3): an event whose name says "Workshop" is one of the 319 grant's training courses. `register/?w=EVENT ID` is its registration page (name, email or phone, and ZIP), with Share and Copy link; shared on Facebook, it shows `register/card.jpg` (drawn by `tools/make-share-card.py`), the same card for every workshop. A walk-in registers at the table: check-in asks their ZIP. Each person checked in gets a link to the after survey, `survey/?s=LINK`, which HABO Invoicing emails them the next morning; sending it shows the congratulations and opens the Bale Class (its link carries `?pass=LINK`). A workshop gets its own card in Banner Cards when it's saved, Active, which the iPad shows with a QR code to register until the workshop is over.
- **Event iPad** `?e=CODE&kiosk=1`: for the check-in table. On the right, the event's QR code, big, with "Tap here to sign-in on this device", which puts the QR code away and opens a sign-in form in its place for people without phones ("Back to the QR code" brings it back). On the iPad the form scrolls as one piece, with each waiver's words in full, and while Check in is out of sight a bar at its foot names the next thing to do ("Enter your name and email OR phone number", "Next: agree to the …", "Next: sign", "Check in"); a tap goes there. The right side keeps its swipes to itself, so reaching its end never scrolls the page. On the left, the event's card (its hosts rotating inside it) and, below it, the banner cards rotating in their own card. It resets after each check-in (and after a few idle minutes) and never remembers anyone.
- **Staff**: the small "Staff" link at the bottom of every check-in screen, including the home page when nothing is open. It takes two kinds of code:
  - **Admin PIN** (each admin's own, on the People tab): works any time. It opens the same admin tools as the Sheet's modal (events, people, waivers, cards), full screen. During an event it also opens the head count. On the event iPad, 3 idle minutes sign the admin out; elsewhere a sign-in ends after 2 idle hours or on Sign out.
  - **Event staff code** (per event, for co-hosts and helpers): opens that event's head count, only while its check-in is open. The head count shows how many have checked in and who, and lets staff record the number they counted on site.
- **Preview questions** `?questions`: the reviewer questions from the Preview Questions tab, behind the preview access code.
- Add `&preview=1` to an event page to see it with saving turned off; the admin modal's preview does this.

Check-in is open from 60 minutes before an event starts until 60 minutes after it ends (both adjustable in Settings). Volunteers are matched by first and last name plus email or phone, so family members who share a phone or email keep separate hours. Returning volunteers are welcomed back with their event count and total hours.

Wrong codes lock for 15 minutes after 5 tries: all staff sign-ins share one count, and the preview code has its own.

## How it fits together

| Part | What it is | Where it runs |
|---|---|---|
| Site: `index.html`, `assets/`, `config.js` | Static pages volunteers use on their phones | GitHub Pages, from the `main` branch: https://a-cuita.github.io/habo319/ |
| Backend: `backend/` | An Apps Script web app **bound to a Google Sheet**. The Sheet holds all data, so it can be read, audited, and hand-edited directly. | Google Apps Script, under the project owner's Google account |

`config.js` holds the backend's web app URL, the only link between the two.

Admin tools live in the Sheet itself: the **HABO 319 Admin** menu opens a modal with four views. **Events**: create and edit events, pick their waivers, assign a host and co-hosts, and see a live phone/iPad preview of the event's check-in pages, its QR code, and the link for the event iPad. **People**: profiles for staff and hosts (title, short bio, headshot), with a preview of how each person appears on public screens. **Waivers**: the waiver texts events can use, each Required or Optional, and which upcoming events use them. **Cards**: the iPad's banner cards, with a formatting toolbar (bold, italic, underline, strikethrough, size, color, alignment, lists), six layouts (text only; image left, right, or on top; image as the background; image only), an optional image, text position, and background color, previewed at the size the iPad shows them. Only people who can edit the Sheet see the menu. Admins can also open the same tools from the site, with their admin PIN under "Staff".

Banner card images are kept in a private **Banner Images** folder next to the Sheet: upload one from the modal (it's shrunk to 1200px), or drop images into the folder and pick them there.

Drawn signatures are saved as images in a private **Signatures** Drive folder next to the Sheet, linked from the Waiver Signatures tab.

Headshots are kept in a private **Headshots** Drive folder next to the Sheet. Upload one from the modal, or drop images into the folder and pick them there; either way the modal crops it to a 512px square. Public pages will get photos through the backend, so the folder never needs to be shared.

### Sheet tabs

The backend creates these on first use; all of them can be edited by hand.

- **Events**: one row per event. Waivers lists the waivers volunteers sign, as `Title (W001)`. Staff code unlocks the event's staff head count. Hosts on confirmation / Hosts in banner choose where the hosts appear: the check-in confirmation, and the event's card on the iPad (blank counts as yes). QR code on iPad shows the big QR code for phones on the event's iPad screen; unticked, the iPad shows just the sign-in form beside the event and its slideshow (blank counts as yes). A row typed in by hand gets its Event ID and Check-in code the next time the admin modal opens. Hours is a formula over Start and End, so fixing an event's times updates its hours; don't type into that column. Host and Co-hosts name people as `Name (P001)`, with co-hosts separated by `;`; a name typed without its ID is matched by name. With one person on an event, they're the host.
- **People**: one row per staff member or host. A blank Active cell counts as active; a blank "Show publicly" cell counts as no. Photo is a link to the person's headshot in Drive. **Admin PIN** (6 to 8 digits, different for each admin and from every event's staff code) lets that person use the admin tools from the site; set it here or in the modal, which never shows it.
- **Waivers**: one row per waiver. Type is Required (must agree to check in) or Optional (agree or decline, e.g. a photo release). Only Active waivers are shown; the seeded placeholders stay inactive until their text is replaced.
- **Volunteers**: one row per volunteer, created at their first check-in. Check-ins and Total hours are live formulas over the Check-ins tab.
- **Check-ins**: one row per volunteer per event. Event hours comes live from the event; type into **Adjusted hours** for exceptions (late arrival, left early) and **Hours** uses it instead. Total Hours for in-kind match reporting.
- **Banner Cards**: the cards that rotate in the iPad's banner. Title and Text hold the formatting from the modal as simple HTML; plain text typed in by hand works too (line breaks are kept). Layout is one of Text only, Image left, Image right, Image top, Image background, Image only (blank is Text only). Image is a link to a picture in Drive. Text position is Top, Middle (the default), or Bottom. Background is a color like `#dbeafe` (blank is white). A blank Active cell counts as active.
- **Registrations**: one row per person registered for a workshop, online or at the table (How), tied to their Volunteer ID and Check-in ID once they come.
- **Survey Questions**: each survey's questions in order (Survey is `After` for a workshop's after survey). Kind is Scale 1 to 5 (its two ends in Choices, like `Nothing new | A lot`), Choice (choices separated by `|`), or Written. Required is Yes or No. Change the words here; a question's ID ties its answers together, so keep it.
- **Survey Links**: each person's link to a survey, made at check-in; HABO Invoicing puts it in their email. Answered is filled in when they send it.
- **Survey Answers**: every answer, one row each, with the question as it was asked.
- **Staff Sign-ins**: every sign-in under "Staff" on the public pages (an admin, by name, or an event's staff code), every wrong code, and every lockout, with the time, the event, and whether it was on the event iPad or a phone or computer. The code typed is never recorded. Only kept here: nothing in the site or the admin modal shows it.
- **Head Counts**: every head count staff record on site, with the number checked in at that moment and the difference.
- **Waiver Signatures**: every waiver decision at check-in, with the volunteer's name, a link to the signature they drew, and a fingerprint of the exact text shown (the same text always gives the same fingerprint).
- **Settings**: `Preview access code` (the code that unlocks the preview questions; clear it to turn preview access off), `Preview intro`, `Public site URL` (where event QR codes point), `Headshots folder`, `Signatures folder`, and `Banner images folder` (filled in when each folder is first created), the check-in window (`Check-in opens (minutes before start)`, `Check-in closes (minutes after end)`), `Banner seconds per card` (3 to 120), `Bale Class link` (where the after survey's congratulations goes: the Bale Class's dev link while it's tried, its live link once it's deployed), and `Workshop pages link` (where a workshop's pages go: its registration link, its check-in links and QR code in the admin window, and the links in HABO Invoicing's emails; the check-in's dev link while workshops are tried; cleared once the site is published, they go to the Public site URL and its `register/` and `survey/`).
- **Preview Questions**: one question per row; answer choices separated by `|`, or blank for a written answer.
- **Preview Responses**: one row per answered question, with who answered and when.

## Deploying

**Site:** merge to `main`; GitHub Pages republishes within a couple of minutes. When files in `assets/` change, bump the `?v=` number on them in `index.html` so browsers fetch the new copies.

**Backend:** run from the repo root. `.clasp.json` points clasp at the Sheet's script, with `backend/` as its source folder.

```sh
tools/build-banner-view.sh   # copy the banner card renderer (assets/banner.*) into backend/
clasp push                   # upload backend/ to the script
clasp update-deployment AKfycbwQa-dTjs1ZBjkP4-bTE9Ktsxrp7j45A55sIg_nt0EWIjENT3C7kLvXKyo6qDM-Dg4V
                             # move the live web app to the new code
```

The banner card renderer lives in `assets/banner.js` and `assets/banner.css`; the event iPad uses them directly, and the admin modal uses the copy in `backend/BannerView.html`, so both draw cards the same way.

Updating that existing deployment, rather than creating a new one, keeps the web app URL the same, so `config.js` doesn't change.

The script is bound to the program's Sheet (its ID is `parentId` in `.clasp.json`), and its web app runs as the Sheet's owner, open to anyone. Opening the web app's own link serves the site itself (`backend/Page.html`, built by `tools/build-signin-page.py` from `index.html` and `assets/`), which is how changes are tried on its dev link before the site is published; `?health=1` runs a health check. Run the build after changing the site, before `clasp push`. Tests: `node test/signin/api.test.js` and `node test/signin/page.test.js`.

## Litter page

HABO's litter page (the litter class, built in steps; step 1 is the page and accounts) is separate from the check-in: its own page in `litter/`, its own Apps Script backend in `litter-backend/`, bound to its own Sheet. The check-in's Sheet is only read, to match an account to its volunteer record by email.

- **Page** `litter/` (https://a-cuita.github.io/habo319/litter/ once published): set up an account once (name, email, a handle no one else has, what the public map shows, 18 or older), signing the litter waiver with a finger, then typing the 6-digit code sent to that email; sign in on a new phone with a code to the same email; the account page. An account is an email: one account to an email, no phone. Each signing emails the person a copy of the waiver with their signature. When the waiver's words change, everyone signs the new ones the next time they open the page, before anything else. Codes and copies come from HABO's address. `litter/config.js` holds the backend's web app URL; while it's empty the page says "Coming soon".
- **Backend** `litter-backend/`: its tabs are Settings (the waiver's title and words, the address emails come from, the check-in's Sheet, the signatures folder), Accounts (with each account's latest signing), Waiver Signatures (every signing, with whether its copy was emailed), Devices (each signed-in phone, with only a fingerprint of its secret) and Changes. Opening the web app's own link serves the same page, which is how it's tried on its dev link; `?health=1` runs a health check.
- **Collecting** (step 2, `litter/collect.js` and `litter-backend/Collect.js`): Start takes the phone's location once and fetches OpenStreetMap's streets a mile around from Overpass, kept on the phone. Each litter pulse takes the location once, suggests the stretch along the streets since the last pulse (cells tapped on the map to change it), and asks what the scale shows (the app subtracts the last weighing; New bag starts again; Discard this stretch starts a new bag), with litter types, a visual rating and a break. Pause and Resume, and End with the time it stops the clock. Stretches wait on the phone until there's signal. After End, the summary fixes a stretch's weight, types, rating or cells, and takes a recorder's GPX file. The map draws the streets and cells itself, with OpenStreetMap's map pictures (Leaflet) under them. `litter/geo.js` holds the geometry, the same on the phone and in the backend: a fixed grid of tenth-mile cells laid flat at Montgomery's latitude, snapped points, street equivalent and off-street lengths, the reading (CPUE = pounds ÷ (miles ÷ active hours), Litter Index = √CPUE), and sunrise and sunset. No collection starts from 15 minutes before sunset until sunrise; a stretch past sunset earns no volunteer hours, and neither does a collection during an event its collector checked in to. A collection left alone ends after 12 hours. The Sheet's Collections, Stretches and Litter Types tabs hold them; the settings are in its Settings tab.
- **The map and your collections** (step 3, `litter/map.js` and `litter-backend/Map.js`): See the map, on the welcome screen and the account page, opens the public map to anyone, with no account: every cell a saved collection covered, coloured by its latest Litter Index on a fixed scale from 0 to 10 (the colours at 0, 5 and 10 blended; MoCiSN's blue, sand and brown to start), and tapping one shows its reading, the day, and who collected it as they chose (name, handle or neither). A collection still going, a discarded stretch and a collection staff hid aren't on it. The account page lists your collections, each with its stretches' readings and visual ratings (no means), See it on the map, and Fix it for 48 hours. The summary shows its stretches on the map in their colours. Once you have 10 collections (a setting), a stretch much slower than your usual pace (more than twice it, and at least 10 minutes more) asks "Did you take a break, or get distracted?"; it never takes time off by itself, and on the summary a recorder's track points to the cell where it stopped longest.
- **Planning, turnarounds and discarding** (Oct 24, `litter-backend/Plan.js`): Plan a collection, on the account page, maps the stretches you mean to collect (taps filled in along the street, Mark turnaround for where you'll turn back). Until you have as many collections as the break question waits for (10, a setting), Start collecting needs a plan; a collection that started from one earns 1 XP (a setting) when it ends with a weighed stretch. While collecting, the plan shows as a dashed guide, Mark turnaround records where you turn back with no weighing and no new stretch, and the next litter pulse suggests the stretch out to it and back. A stretch's length counts each piece of street once: cells in a chain are measured in order, and any other set as the shortest network joining them, with a corner cell kept on the street it shares with the next. Discard this collection, asked twice, keeps it on the record with no hours, no XP and nothing on the map.
- **Staff screen**: the invoicing app's Litter screen, under Public Engagement, lists the accounts with their check-in match, collections and volunteer hours, reviews litter types added in the field, edits the waiver's words, sets the map's colours, the break question's number of collections and the hours a collection can be changed, and lists every collection with who made it, with Hide from the map (kept, with its hours) and Put it back on the map.

Before `clasp push` of the backend, run `python3 tools/build-litter-page.py`, which copies the page into `litter-backend/Page.html` and `litter/geo.js` into `litter-backend/Geo.js`.

## History

Until October 2026 this repo held the CMRA litter-tracking app (volunteers, team leaders, GPS-tracked legs, maps). Its backend lived in an account this project no longer controls, so it was removed. The last version is commit `611e626`, kept for the planned litter-tracking rebuild.

# Changelog

## 0.2.3 - 2026-12-24

- Fix: a deal goes to the client you picked when two share a name. If you only type a shared name, the form asks which one.
- Fix: in the API and MCP, a name no longer matches a client with a different email, and a name several clients share is refused with their ids.
- Privacy: the calendar feed no longer contains deal notes and values. Calendars you already subscribed to drop them at their next refresh.
- Security: a new passcode needs at least 8 characters, and setup asks before it continues without one. A shorter passcode you already have still works; change it in Settings → Profile.
- Security: changing the passcode signs out every device, also when `AUTH_SECRET` is set. If you use both, you have to sign in once after this update.

## 0.2.2 - 2026-12-24

- Fix: text you typed is kept when saving fails. Notes come back when you open them again and save once the server answers; tasks, new cards, client materials, follow-ups and the profile form stay open or give the text back.
- Fix: a backup with an unknown locale is refused before anything changes. It used to replace the data and stop the app from loading. A backup is now restored whole or not at all.
- Fix: "today" and "tomorrow" in the API and MCP follow your time zone, taken from your browser, not the server's.
- Fix: `updatedSince` compares real times, so offsets like `+05:00` work, and refuses text that is not a date. It could silently skip changed deals.
- Fix: branding variables (`NEXT_PUBLIC_*`) work with Docker Compose.
- Docs: `OAUTH_REDIRECT_URIS` replaces the default list. The README said it adds to it.

## 0.2.1 - 2026-12-23

- Security: the CRM warns you when other devices can open it and no passcode is set. Hide the warning if a VPN or proxy already protects it.
- Change: on phones, Deals and Clients show the list much higher, under a compact title and summary.

## 0.2.0 - 2026-12-23

- **Changed, check your setup:** `docker compose` now accepts connections only from the same computer. To open the CRM from other devices at home, set `CRM_BIND=0.0.0.0` and a passcode. Coolify and other proxies that use the Dockerfile are not affected.
- Data: before an update changes the SQLite database, and before a backup is restored, the CRM saves a copy in `data/backups` (the newest five of each). If the copy can't be made, nothing is changed.
- Fix: two API requests with the same `Idempotency-Key` at the same moment no longer both run.
- Security: a Content-Security-Policy stops injected content from loading scripts or sending client data elsewhere. The API reference loads its script only if it matches a known hash.
- Security: updated indirect dependencies with known vulnerabilities.
- Security: `DATABASE_SSL=verify` also checks the PostgreSQL server's certificate. `true` still accepts any.
- Accessibility: rows in Deals and Clients no longer have buttons inside a button, tabs work with the arrow keys, and checkboxes in notes, cards and search fields have names.
- Internal: tests run on PostgreSQL in CI, and browser tests cover clients, backups, keyboard use and the security policy.
- Internal: browser tests cover setup, deals, stages, notes and invoices, and run in CI.
- Fix: when a save fails, the message says why ("Deal not found") instead of "Minified React error".
- Fix: moving, editing or ticking something that was deleted elsewhere is undone and reported. It used to look saved.
- Fix: a client without an email stays without one. The form used to save an invented `…@example.cz` address.
- Fix: checkboxes in notes and task descriptions can be ticked.
- Fix: closing a form with Esc clears it, so the next "New deal" doesn't open with the deal you edited before.
- Fix: saving no longer erases what an agent changed on the same deal meanwhile. Forms send only the fields you edited, tasks are saved one by one, and notes written on both sides are merged.
- Fix: when you and an agent change the same line of the notes, both versions are kept whole.
- Fix: opening and closing a task no longer undoes a rename an agent made meanwhile.
- Fix: notes typed right before the page is reloaded or closed are saved. If saving is not possible, the browser asks first.
- Fix: a backup with damaged tasks or invoices is refused with the place of the damage. It used to be restored and stop the app from loading.
- Fix: negative or unreadable amounts ("-500", "1e5") are refused instead of saved as another number.
- Fix: two writes at the same moment no longer fail with "database is locked" or lose one of them.
- Fix: a form stays open with the error when saving fails, and asks before it throws away edits.
- Fix: amounts keep their cents, and "25k" means 25 000. Editing a deal without touching the value leaves it exactly as it was.
- Fix: changing the currency also changes the symbol on amounts saved earlier.
- Fix: a date without a year ("5.1." typed in December) means the next one, not one eleven months ago.
- Fix: completing a project ends its next action, and Home no longer asks for one.
- Fix: a client created by typing a new name on a deal is sent to the Invoicer too.
- Fix: signing in works over plain `http://` on a home network. The session cookie was marked secure, so browsers dropped it.
- Fix: reusing an `Idempotency-Key` with a different body returns 409 instead of the first answer.
- Security: without a passcode, other websites open in your browser can no longer read or write the CRM through `/api/v1` and `/api/mcp`.
- Feature: the deal page shows invoices (add, edit, mark paid), the materials the client owes you, and the project's start and deadline.
- Change: a deal in sales shows Lead, Qualified and Proposal in its stage track. The Deals page counts open deals and active projects instead of a "close rate".
- Change: the deal form asks for a next action unless the deal is waiting on the client or completed.
- Change: grey text is darker and at least 11px, to meet the WCAG AA contrast.
- Change: row menus work with the arrow keys, tasks can change column from their card, and the phone deal list shows the next action and value.
- Fix: the page catches up with changes made through the API when you come back to its tab.
- Fix: search finds names without their accents ("novak" finds "Novák"), in ⌘K, Deals and Clients.
- Fix: ⌘K shows your own shortcut bindings, lists the best match first and no longer advertises commands that don't exist.
- Fix: `/api/v1` ids that contain `%` or `/` work.
- Fix: a wrong or missing id on a follow-up returns "not found" from the app and the API.
- Fix: restoring a backup onto a new install no longer claims it under a made-up name, and brings old free-text dates in as real dates.
- Security: a locked workspace sends the browser only your name, not your email and settings.
- Change: picking a client in ⌘K opens their details. The client details have an Edit button.
- Change: follow-ups have one due date instead of a free-text day and time. Clicking one on Home opens it.
- Change: forms and dialogs share one look, keep keyboard focus inside and give it back when closed. Task cards open with the keyboard, and deleting one asks first.
- Change: error toasts stay for 6 seconds. "Navigated to …" toasts are gone.
- Internal: `pnpm test` works on Windows. The `shadcn` package and unused code, styles and icons are removed.
- Style: subtle motion. Buttons respond to presses, row menus grow from their button, "Waiting on client" fades open, and toasts fade out.
- Feature: each view and deal has its own URL (`#/deals`, `#/deals/<id>`), so the browser's Back button and bookmarks work.
- Feature: deals in the client preview are clickable.
- Fix: deleting a deal asks for confirmation.
- Fix: plainer wording for the new deal and client toasts and the name field.
- Fix: the Docker Compose healthcheck called `wget`, which the image doesn't have, so the container never reported healthy.
- **Breaking:** running without Docker needs Node 26. The Docker image is now `node:26-slim`.

- Fix: Home keeps the deal name and due date visible next to long actions (Today rows are two lines), and a long name no longer squashes the sidebar initial.
- Fix: long Home lists open 50 rows at a time, and pipeline counts are pluralized.
- Change: a project with both an overdue invoice and blocked tasks now shows "Invoice overdue".
- Change: first-run setup asks only for name, email, currency and passcode. The locale follows the currency, and no role is filled in for you.
- Style: the first-run setup wizard is light and matches the passcode screen.
- Fix: a long deal name no longer cuts the next action or pushes Home off a phone screen, and Today shows due dates on phones.
- Fix: Clients shows each client's current project and stage instead of an open-deal count that read 0 for signed clients.
- Fix: removed "Last touch" from clients, the palette and the CSV export. Nothing ever updated it.
- Fix: the loading screen is light, so it no longer flashes dark on every load.
- Fix: a new deal starts with an empty value instead of a prefilled 25 000.
- Fix: `j` / `k` move between rows on Home, Clients and Deals (`Enter` opens). The listed `Tab` shortcut started at the sidebar, not the first deal.
- Style: the passcode screen is light like the rest of the app and shows the F key logo. Home project rows no longer truncate on desktop, and the hardcoded "Last synced just now" note is gone.
- Feature: OAuth 2.1 sign-in for `/api/mcp`, so the CRM can be added as a custom connector in claude.ai, Claude Desktop and the mobile apps. Discovery metadata, dynamic client registration, PKCE (S256), refresh token rotation, consent page on the existing passcode screen, and Connected apps in Settings → API. See `docs/mcp.md`.
- Feature: `MCP_STATIC_TOKEN` env var, a static bearer token for `/api/mcp`.
- New env var `PUBLIC_URL`: the public origin used for OAuth.
- **Breaking:** removed the old `/api/deals`, `/api/contacts` and `/api/follow-ups` routes; use `/api/v1` (`/deals`, `/clients`, `/follow-ups`). The passcode and `AUTH_SECRET` are no longer accepted as a bearer token anywhere. `/api/backup` takes the session or an API token (read to download, write to restore).
- Security: passcodes stored as unsalted SHA-256 by early versions are re-hashed with scrypt at the next login. If the database can't be read, the gate now stays closed instead of opening.
- Fix: a backup keeps which deal each follow-up belongs to (it was dropped on export), and restore no longer writes an invalid follow-up tone.
- Fix: a follow-up edit, delete or tick that fails to save is undone on screen, like every other change.
- Fix: the notes modal could save one deal's pending notes onto another when the deal changed mid-save. The modal and the ⌘K scratchpad now share one autosave hook.
- Fix: the calendar feed URL, API docs and `llms.txt` honour `PUBLIC_URL`, like OAuth.
- Internal: one auth check for server actions, one public-origin helper, one client-address helper; orphaned schemas, exports, placeholder images and old planning notes removed.
- Fix: the browser session cookie is URL-decoded before it is checked in route handlers, so the cookie fallback on `/api/v1` works.

- Fix: `PUT /api/deals` and `PUT /api/contacts` with a partial body no longer blank the fields it leaves out.
- Fix: restoring a backup keeps each deal's created and updated dates (and the newest-first order).
- Fix: a client's deal count is counted from their deals instead of a counter that was never updated.
- Fix: an absolute `DATABASE_URL` like `file:/app/data/crm.db` no longer creates a stray `app/data` folder.
- Fix: the calendar feed skips deals waiting on the client and folds long lines by bytes.
- Fix: a failed save puts the screen back to what is stored; a client created with a deal shows up without a reload.
- Fix: a typed amount like `1500.50` is no longer saved as 150050; deal lists show the stored amount.
- Fix: impossible due dates (`2026-02-31`, `45.13.`) are rejected instead of rolling over; `po 22.9.` means the 22nd.
- Fix: `/api/health` answers 503 when the database is down, so the Docker healthcheck can fail.
- Security: CSV exports defuse spreadsheet formulas; a backup file can no longer set the passcode.
- Security: five wrong passcodes in a row pause login from that address (30 seconds, doubling up to 15 minutes).
- Security: server actions validate their input.
- Security: responses carry `X-Frame-Options: DENY`, `nosniff` and a same-origin referrer policy.
- Fix: a deal waiting on the client shows "Waiting on client" in the list and on the deal, not a leftover next action or a "no next action" warning.
- Fix: saving a deal with a new client, renaming a client and deleting a deal each run in one transaction.
- Internal: `app/page.tsx` split into the `useWorkspace` hook and `components/views/`; unused code and styles removed; CI typechecks and fails on unused imports.

## 0.1.0 - 2026-11-05

First tagged release.

- One-page keyboard-first CRM with a single deal pipeline (CRM stages, then project stages).
- Per-deal project workspace: task board, client materials, invoices, notes.
- Home view with due, waiting and active projects.
- Backup and restore, `.ics` calendar feed, optional passcode.
- REST API (`/api/v1`) and MCP server (`/api/mcp`) with scoped tokens and audit log.
- SQLite by default, PostgreSQL optional. Docker image.

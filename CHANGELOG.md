# Changelog

## Unreleased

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

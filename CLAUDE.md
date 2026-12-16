# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

- `pnpm dev` — dev server on :3000 (Turbopack). Uses `DATABASE_URL`, default `file:./data/crm.db`.
- `pnpm build` — standalone production build (`output: 'standalone'`). CI runs `pnpm test` then `pnpm build`.
- `pnpm test` — all tests (`node:test` + `tsx`) against `data/test.db`. Tests wipe tables, so never point them at a real DB.
- Single file: `DATABASE_URL=file:./data/test.db node --import tsx --test tests/repository.test.ts`
- Single test by name: add `--test-name-pattern="moveDealStage"`.
- Typecheck: `pnpm typecheck` (`noUnusedLocals` is on, so unused imports and variables fail it and CI). There is no lint script (`next lint` no longer exists in this Next version).

## Architecture

Single-operator, local-first CRM: Next.js App Router, React 19, Kysely, SQLite via libsql (or Postgres when `DATABASE_URL` is `postgres://…`).

- **One-page client app.** `app/page.tsx` is the only page: the shell, navigation and modals. The sidebar and topbar are in `components/shell/`, global shortcuts in `lib/use-global-shortcuts.ts`. Home, Clients, Deals, Deal (the project workspace of one deal) and Settings are switched by the URL hash (`lib/view-route.ts`, `lib/use-view-route.ts`), not Next routes; Home, Deals, Clients and Settings live in `components/views/`. Data lives in the `useWorkspace` hook (`lib/use-workspace.ts`): it loads the whole workspace once (`fetchWorkspaceData`), updates state optimistically, then replaces it with what the server action returns, or rolls back if the save fails. Modals and the ⌘K palette (`components/command-palette/`) are mounted in `app/page.tsx`.
- **Data flow:** UI → server actions in `app/actions/crm.ts` (each wrapped in `action()`, which calls `assertAuthenticated()` and sanitizes errors) → `lib/db/repository/` (one file per entity). Outside `/api/v1`, the only REST routes are `app/api/backup` (token or session, zod-validated with `lib/validations/index.ts`), the calendar feed and health.
- **Schema and migrations:** there are no migration files. `lib/db/init.ts` `ensureDbInitialized()` creates tables and runs idempotent in-place migrations on every cold start, gated by `SCHEMA_VERSION`. To change the schema, add a step there and bump `SCHEMA_VERSION`. Kysely table types are in `lib/db/schema.ts`. JSON columns (`deliverables`, `invoices`) are parsed with `safeParseJson`.
- **Domain types:** `lib/crm-types.ts`. `DEAL_STAGES` is the single source for stage type, validation, filters and pickers. Per-deal task board (`BOARD_COLUMNS`, `cardColumn`), checklist sections and `invoices` live on the same file.
- **Home:** `components/home/today-list.tsx` and `projects-overview.tsx` render what the pure builders in `lib/home/` compute (`buildToday`: due / waiting / needs you; `buildProjects`: active PM-stage projects, urgent first, shared-axis timeline). The builders are also used by the API and are tested without a DOM.
- **Agent API and MCP:** every operation is defined once in `lib/api/operations/` (zod input/output, scope, LLM-facing description). `lib/api/rest.ts` serves them under `/api/v1/*` (catch-all route), `lib/api/openapi.ts` builds `/api/v1/openapi.json`, `lib/mcp/server.ts` exposes them as MCP tools at `/api/mcp` (stateless Streamable HTTP). `lib/api/run.ts` does scope checks, dry run, `Idempotency-Key` replay and writes `api_audit_log` rows (no UI). Tokens (`fcrm_…`, sha256-hashed, scopes read / read,write) live in `api_tokens`, managed in Settings → API. `/api/v1` and `/api/mcp` never accept the raw passcode. `packages/mcp-stdio` is a stdio proxy to `/api/mcp`. Docs: `docs/api.md`, `docs/mcp.md`.
- **OAuth 2.1 for `/api/mcp`** (claude.ai custom connectors): discovery in `app/.well-known/`, endpoints in `app/oauth/{register,authorize,token}`, storage in `lib/db/oauth.ts` (`oauth_clients`, `oauth_codes`, `oauth_tokens`, hashes only), settings in `lib/oauth/config.ts` (`PUBLIC_URL`, `OAUTH_REDIRECT_URIS`, `OAUTH_ALLOW_LOOPBACK`). The consent page reuses the passcode screen through `/?next=` (`lib/oauth/return-to.ts`). `/api/mcp` also takes `MCP_STATIC_TOKEN`; OAuth and static tokens are refused on `/api/v1`.
- **Invoicer sync (one way, CRM → Invoicer):** `lib/invoicer/` pushes clients to the Invoicer's `/api/v1/clients` with a `finv_` write token saved in `invoicer_link` (Settings → Invoicer). Creating or editing a contact (server action or `/api/v1`) calls `queueContactSync`, which runs after the response via `after()`. Matching: remembered `contacts.invoicer_client_id`, then email, then name when neither has an email (`lib/invoicer/match.ts`). Only name, email and phone are sent; billing details belong to the Invoicer. Deletes are not synced. The Invoicer never calls the CRM.
- **Public URL:** every link handed out (calendar feed, API docs, OAuth issuer, MCP resource) comes from `lib/public-origin.ts`: `PUBLIC_URL`, else the request's Host / X-Forwarded-* headers. Server actions use `actionOrigin()`.
- **Auth:** the gate is on if `AUTH_SECRET` is set **or** `workspace_settings.passcode_hash` is set in the DB. The only session is the signed cookie: `lib/auth/session.ts` `checkIsAuthenticated(req?)` checks it (pass `req` in route handlers). The passcode and `AUTH_SECRET` are never accepted as a header; API clients use tokens through `lib/api/auth.ts` `authenticateApi`. Legacy SHA-256 passcode hashes are re-hashed with scrypt on login. First run claims the workspace through the setup wizard.
- **Calendar:** it is a one-way `.ics` feed only (`lib/calendar/ical-generator.ts`, served at `/api/calendar/feed/[token]`). There is no Google OAuth.
- **Money:** amounts are stored as `raw_amount` plus a preformatted `value` string. Format with `formatMoney` / `formatDealValue` from `lib/config.ts`, using workspace settings for currency and locale (default Kč / cs-CZ).
- **Styling:** Tailwind v4 plus hand-written classes in `app/globals.css`, with shadcn/base-ui primitives in `components/ui/`. The visual language (single cobalt accent `#266df0`, hairline borders) is described in `DESIGN.md`.

## Product rules (settled — don't reopen)

- Clients are people. There are no companies, teams or roles (solo-tenancy only).
- One pipeline, `DEAL_STAGES`: CRM side **Lead · Qualified · Proposal**, then **Closed** (contract signed = CRM→PM handoff), then PM side **Deposit · Materials · Build · Handoff · Revisions · Completed**. `OPEN_DEAL_STAGES`, `PM_STAGES`, `ACTIVE_PROJECT_STAGES` and `isPmStage` slice it. There is no Paid, Won or Lost stage (legacy stages are mapped on backup restore).
- Deals are a list or table with stage filters. Don't bring back Kanban for the pipeline. The Trello-style board exists only for tasks inside one deal.
- Every deal is expected to have a next action and due date (GTD rule from `CONTRIBUTING.md`). A deal can instead be **waiting on client** (`deal.waiting`, with `waitingSince`): no next action or date is shown, there's no warning, and it sits in Today's waiting group until you clear it. Client materials (`section: 'podklady'`) are what the client owes you; they are not project tasks.
- Deal notes are `deal.notes`, edited in `components/modals/notes-modal.tsx` (also reachable from the ⌘K scratchpad). Open it on a specific deal through `notesDealId` / "Notes" in the row menu or "Open notes" on the deal detail. There are no activities: the table was dropped in schema v14 and there is no feed or log. Old backups that still carry an `activities` key import fine, the key is ignored.
- Keyboard-first: core actions get a shortcut. The shortcut list is in `components/modals/shortcuts-modal.tsx`.

## Gotchas

- `data/crm.db` holds the operator's real data. For browser smoke tests, use a copy (`sqlite3 data/crm.db ".backup <copy>"`) with `DATABASE_URL` pointing at it. Clear `passcode_hash` in the copy or the passcode screen blocks you.
- Run a second dev server from a separate directory with its own `pnpm install`. A symlinked `node_modules` breaks both Turbopack and webpack.
- Playwright is installed but its browsers may not be. Use `executablePath: '/usr/bin/chromium'`.

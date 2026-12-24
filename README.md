<p align="center">
  <img src="./brand/logo-horizontal.svg" alt="Freelancer CRM" height="56">
</p>

<p align="center">
  A keyboard-first, local-first CRM and project tracker for solo freelancers.<br>
  Leads, clients and active projects in one place, on your own machine.
</p>

<p align="center">
  <a href="https://github.com/Olinkkt/freelancer-crm/actions"><img src="https://img.shields.io/github/actions/workflow/status/Olinkkt/freelancer-crm/ci.yml?branch=main&label=CI&style=flat-square" alt="CI"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-blue.svg?style=flat-square" alt="License: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/Node-26-339933?style=flat-square" alt="Node 26">
</p>

![Demo: add three deals with the N key, jump between views with G shortcuts, search with Ctrl K](./docs/assets/demo.gif)

## Why

Sales CRMs are built for teams with quotas. A solo freelancer needs less: know who you owe a reply, what is due today, and where each project stands. Freelancer CRM does that and nothing else.

- **No dead deals.** Every deal has a next action and a due date, or it is marked *waiting on client*.
- **Sales and delivery in one pipeline.** Closing a deal hands it over to project work. No second tool.
- **Fast.** Everything has a shortcut. Changes show instantly and sync in the background.
- **Yours.** One SQLite file. Self-host it, back it up, leave whenever you like.

## Quick start

**Docker** (recommended):

```bash
git clone https://github.com/Olinkkt/freelancer-crm.git
cd freelancer-crm
docker compose up -d
```

**Without Docker** (Node 26, [pnpm](https://pnpm.io/installation)):

```bash
pnpm install
pnpm dev
```

The Docker setup accepts connections only from this computer. To use the CRM from other devices on your network, set a passcode and start it with `CRM_BIND=0.0.0.0`.

Open <http://localhost:3000>. A short setup wizard asks for your name, email, currency and a passcode. Data is stored in `data/crm.db` (Docker: the `crm_data` volume).

## Features

**Pipeline**

Lead → Qualified → Proposal → **Closed** → Deposit → Materials → Build → Handoff → Revisions → Completed

Closed means the contract is signed. Deals are a list or table with stage filters, not a Kanban board.

**Home** shows what to do now:

- **Due**: deals whose next action is due or overdue.
- **Waiting**: deals waiting on a client, with how long.
- **Needs you**: deals missing a next action or due date.
- **Projects**: active projects, urgent first, on a shared timeline.

**Project workspace** for each deal: task board, client materials checklist, invoices and notes (Markdown).

**Also**

- Clients are people. No companies, teams or roles.
- Command palette (`⌘K`) finds clients, deals and notes, and runs actions.
- Backup and restore as JSON, CSV export, and a read-only `.ics` calendar feed.
- One-way sync of contacts to a separate Invoicer app (optional, Settings → Invoicer).
- Currency and locale are configurable. You pick the currency at first run; the locale follows it.

## Keyboard shortcuts

Press `?` in the app for the full list. Every shortcut can be rebound in Settings.

| Keys | Action |
| :--- | :--- |
| `⌘K` / `Ctrl K` | Command palette |
| `N` / `C` | New deal / new client |
| `G` then `H` `D` `C` `S` | Go to Home / Deals / Clients / Settings |
| `J` `K` then `Enter` | Move through a list, open the row |
| `⌘Enter` | Submit a quick-add form |
| `Esc` | Close, or go back from a deal |

## Use it from AI agents

Every action is available as a REST endpoint and as an MCP tool, from one shared definition. Agents can read what is due, create deals, move stages and add notes.

1. Open **Settings → API** and create a token (read, or read and write).
2. Connect Claude Code:

```bash
claude mcp add --transport http freelancer-crm http://localhost:3000/api/mcp \
  --header "Authorization: Bearer fcrm_..."
```

- Claude on the web, desktop and mobile connects with OAuth 2.1, no token needed. It requires a public HTTPS URL and `PUBLIC_URL`. Steps: [docs/mcp.md](./docs/mcp.md).
- Tokens are scoped, writes support dry run and idempotent retries, and every write through the API or MCP is audit-logged, except restoring a backup.
- REST API: [docs/api.md](./docs/api.md). Interactive reference at `/api/docs`, OpenAPI at `/api/v1/openapi.json`.

## Configuration

Set variables in `.env.local` (see [`.env.example`](./.env.example)) or, with Docker, under `environment` in `docker-compose.yml`.

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | `file:./data/crm.db` | SQLite file, or `postgres://…` for PostgreSQL |
| `AUTH_SECRET` | none | Locks the app behind a login. A passcode set in the wizard does the same |
| `PUBLIC_URL` | from request headers | Public origin, no trailing slash. Needed for claude.ai and for correct calendar and API links |
| `MCP_STATIC_TOKEN` | none | Optional fixed bearer token for `/api/mcp` (32+ characters) |
| `OAUTH_REDIRECT_URIS` | Claude callbacks | Allowed OAuth redirect URIs, comma-separated. Replaces the default, so to keep claude.ai working also list `https://claude.ai/api/mcp/auth_callback` and `https://claude.com/api/mcp/auth_callback` |
| `OAUTH_ALLOW_LOOPBACK` | `false` | Allow loopback OAuth redirects (Claude Code, MCP Inspector) |
| `API_RATE_LIMIT_PER_MINUTE` | `120` | Rate limit for `/api/v1` |
| `DATABASE_SSL` | `false` | PostgreSQL over SSL: `verify` checks the server's certificate, `true` accepts any |
| `TZ` | server's | Time zone for agents' “today” until the CRM is first opened in a browser, which then sets it |
| `CRM_BIND` | `127.0.0.1` | Docker Compose only: the address to listen on. `0.0.0.0` opens it to your network |

Branding variables (`NEXT_PUBLIC_APP_TITLE`, `NEXT_PUBLIC_OPERATOR_*`, `NEXT_PUBLIC_DEFAULT_CURRENCY`, `NEXT_PUBLIC_CURRENCY_SYMBOL`, `NEXT_PUBLIC_LOCALE`) are listed in `.env.example`. They are built into the app, so rebuild after changing them:

- **Docker Compose:** put them in a `.env` file next to `docker-compose.yml`, then run `docker compose up -d --build`.
- **Without Docker:** put them in `.env.local`, then run `pnpm build`.
- **Coolify and other builders:** set them as build variables.
- The prebuilt image (`ghcr.io/olinkkt/freelancer-crm`) always has the defaults.

## Deploy

Anything that runs a Docker image works. If the CRM is reachable from the internet, set a passcode and `PUBLIC_URL`, and put it behind HTTPS.

Step-by-step for a VPS with Coolify: [DEPLOY.md](./DEPLOY.md). Health check: `/api/health`.

## Develop

```bash
pnpm dev        # dev server on :3000
pnpm check      # typecheck + tests (run before a pull request)
pnpm test       # tests only; they use data/test.db and wipe its tables
pnpm build      # standalone production build
```

Stack: Next.js 16 (App Router), React 19, Kysely, SQLite via libsql (or PostgreSQL), Tailwind CSS v4, MCP SDK, zod.

It is a one-page client app: `app/page.tsx` switches views by URL hash, and server actions call `lib/db/repository/`. There are no migration files; the schema updates itself on start. Details: [CLAUDE.md](./CLAUDE.md). Visual language: [DESIGN.md](./DESIGN.md).

## Contributing

Bug fixes, small features and docs are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) first: a few product rules are settled (solo only, one pipeline, no Kanban for deals) and pull requests against them are declined. Open an issue before anything big.

Found a vulnerability? Report it privately, see [SECURITY.md](./SECURITY.md).

## License

[AGPL-3.0](./LICENSE). Self-hosting and private changes for your own use are free. If you offer a modified version as a network service, you must share your changes under the same license.

# Contributing to Freelancer CRM

Bug fixes, small features and docs are all welcome.

## Quick start

You need Node.js 26 and pnpm (`npm install -g pnpm`).

```bash
git clone https://github.com/Olinkkt/freelancer-crm.git
cd freelancer-crm
pnpm install
pnpm dev      # http://localhost:3000
```

No configuration or database setup: SQLite is created at `data/crm.db` and a short setup wizard runs first. See `.env.example` for the options.

**Test data:** in development, the switch at the bottom of the page (or `?data=worst`, `empty`, `one`, `many`) loads fixtures for awkward cases without touching your database.

Before opening a pull request:

```bash
pnpm check    # typecheck (fails on unused imports) and tests
```

Browser tests click through the main flows (setup, deals, notes, invoices). They build the app and run it on `data/e2e.db`, which is emptied on every run:

```bash
pnpm test:e2e
```

They use your installed Chrome. Without it, run `pnpm exec playwright install chromium` and set `E2E_BROWSER_CHANNEL=chromium`.

CI also runs `pnpm test:postgres`. To run it yourself, set `TEST_POSTGRES_URL` to a PostgreSQL database that may be emptied.

Tests use `data/test.db` and wipe its tables. To run one file:

```bash
DATABASE_URL=file:./data/test.db node --import tsx --test tests/repository.test.ts
```

## What to work on

Start with issues labelled [`good first issue`](https://github.com/Olinkkt/freelancer-crm/labels/good%20first%20issue). Questions and ideas go in [Discussions](https://github.com/Olinkkt/freelancer-crm/discussions). Issues get a first reply within about a day.

For anything larger than a small fix, open an issue first so we can agree on it before you build it.

## Product rules

These are settled, and pull requests against them will be declined:

- **Solo only.** No teams, roles, permissions or companies. Clients are people.
- **One pipeline.** Lead, Qualified, Proposal, Closed, then Deposit through Completed. No Won, Lost or Paid stage.
- **Deals are a list or table**, not a Kanban board. A board exists only for the tasks inside one deal.
- **Every deal has a next action with a due date**, unless it is waiting on the client.
- **Keyboard first.** A core action needs a shortcut.
- **Local first.** It runs self-hosted with SQLite out of the box.

## Where things live

| Path | What is there |
| :--- | :--- |
| `app/page.tsx` | The only page: view switching and modals |
| `app/actions/crm.ts` | Server actions the UI calls |
| `components/` | `views/`, `home/`, `deals/`, `modals/`, `shell/` |
| `lib/db/repository/` | All database access, one file per entity |
| `lib/api/operations/` | REST and MCP operations |
| `lib/home/` | Pure logic behind the Home screen |
| `tests/` | `node:test` suites |
| `e2e/` | Playwright browser tests |

[CLAUDE.md](./CLAUDE.md) has the full architecture notes, and [DESIGN.md](./DESIGN.md) the visual language. This version of Next.js differs from older ones; its docs are in `node_modules/next/dist/docs/`.

## Common changes

- **New API or MCP operation:** add it in `lib/api/operations/` and list it in that folder's `index.ts`. REST routes, the OpenAPI spec and MCP tools are generated from the list.
- **Database schema:** there are no migration files. Add an idempotent step in `lib/db/init.ts`, bump `SCHEMA_VERSION` and update the types in `lib/db/schema.ts`.
- **UI:** attach a screenshot to the pull request.

## Pull requests

- One fix or feature per pull request.
- Add a test for new behaviour in the data layer or API.
- Use [Conventional Commits](https://www.conventionalcommits.org/), for example `fix(invoices): correct VAT rounding`.
- Add a line under `## Unreleased` in `CHANGELOG.md` if users will notice the change.

By contributing you agree that your work is licensed under [AGPL-3.0](./LICENSE).

## Releasing (maintainer)

1. Set `version` in `package.json` and rename `## Unreleased` in `CHANGELOG.md` to `## X.Y.Z - YYYY-MM-DD`.
2. Commit, then `git tag vX.Y.Z && git push origin main vX.Y.Z`.

The tag runs CI, publishes `ghcr.io/olinkkt/freelancer-crm` (amd64 and arm64) and creates the GitHub release from the changelog section.

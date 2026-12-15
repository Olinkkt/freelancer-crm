# MCP server

Connect Claude, Cursor or any MCP client to the CRM. Two ways, same tools:

| | When | Endpoint |
|---|---|---|
| **HTTP** (recommended) | The client supports remote MCP servers | `https://your-crm/api/mcp` (Streamable HTTP) |
| **OAuth** | claude.ai, Claude Desktop and the Claude mobile apps (custom connector) | same URL, sign-in instead of a token |
| **stdio** | The client only runs local commands (e.g. Claude Desktop config) | `packages/mcp-stdio`, proxies to the HTTP endpoint |

## Claude custom connector (claude.ai, Desktop, mobile)

The hosted Claude apps sign in with OAuth 2.1, so no token is pasted anywhere.

**Requirements**

- The CRM is reachable from the internet over HTTPS on port 443 (Claude connects from Anthropic's cloud, also for the mobile apps).
- The workspace has a passcode (or `AUTH_SECRET`). Without one, the consent page refuses to issue tokens.
- `PUBLIC_URL` is set to the public origin, e.g. `PUBLIC_URL=https://crm.example.com`. Without it the origin is taken from the `Host` / `X-Forwarded-*` headers, which only a trusted reverse proxy should set.

**Add it**

1. In claude.ai open **Customize → Connectors** (claude.ai/customize/connectors), then **+ Add → Add custom connector**.
2. Name: `Freelancer CRM`. URL: `https://crm.example.com/api/mcp`, exactly as `PUBLIC_URL` + `/api/mcp`.
3. Sign-in method **OAuth**, client registration **Automatic registration (DCR)**. Leave client ID and secret empty. Click **Add**.
4. Click **Connect**. A new tab opens on your CRM: unlock it with your passcode if asked, then **Allow**. Untick **Make changes** for read-only.
5. In a chat, enable the connector under **+ → Connectors**. On Team and Enterprise plans an owner adds it under Organization settings → Connectors first.

Connected apps are listed in **Settings → API → Connected apps**. **Disconnect** revokes them at once.

**How it works**

| Endpoint | Purpose |
|---|---|
| `/.well-known/oauth-protected-resource` (also `…/api/mcp`) | RFC 9728 metadata. A 401 from `/api/mcp` points here in `WWW-Authenticate`. |
| `/.well-known/oauth-authorization-server` | RFC 8414 metadata: S256 PKCE, `authorization_code` and `refresh_token` grants, public clients. |
| `POST /oauth/register` | Dynamic client registration (RFC 7591). Only allowed redirect URIs. 10/min per IP, 30/min overall. |
| `GET/POST /oauth/authorize` | Sends you to the passcode screen if needed, then the consent page. Issues a 5-minute, single-use code. |
| `POST /oauth/token` | Code exchange with PKCE, refresh with rotation. Form-encoded only. 30/min per IP, 120/min overall. |

- Access tokens (`fcrmo_…`) last 1 hour, refresh tokens (`fcrmr_…`) 30 days and rotate on every use. Only SHA-256 hashes are stored (`oauth_tokens`).
- A replayed code or rotated-out refresh token revokes everything issued from that approval.
- Access tokens are bound to the `/api/mcp` resource and are refused by `/api/v1`.
- Redirect URIs must exactly match `https://claude.ai/api/mcp/auth_callback` or `https://claude.com/api/mcp/auth_callback`. To allow other clients, set `OAUTH_REDIRECT_URIS` (comma-separated exact URLs, replaces the default list) and/or `OAUTH_ALLOW_LOOPBACK=true` (http://localhost and 127.0.0.1 on any port, for Claude Code or MCP Inspector).
- Rate limits are in memory, like the passcode throttle: one instance is assumed.

**Test it by hand**

```sh
CRM=https://crm.example.com
curl -i -X POST $CRM/api/mcp -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
# 401 with WWW-Authenticate: Bearer ... resource_metadata="$CRM/.well-known/oauth-protected-resource"
curl -s $CRM/.well-known/oauth-protected-resource
curl -s $CRM/.well-known/oauth-authorization-server
```

Or run `npx @modelcontextprotocol/inspector`, set `OAUTH_ALLOW_LOOPBACK=true` on the CRM, and use the inspector's OAuth flow against `$CRM/api/mcp`.

## Static token from the environment

`MCP_STATIC_TOKEN` (at least 32 characters, e.g. `openssl rand -hex 32`) is accepted as a bearer token on `/api/mcp` only, with read and write access. It is a fallback for Claude Code and scripts. It is never stored in the database; change the variable and restart to rotate it. Tokens from Settings → API (below) keep working and can be scoped and revoked one by one, so prefer them.

```sh
claude mcp add --transport http freelancer-crm https://crm.example.com/api/mcp \
  --header "Authorization: Bearer $MCP_STATIC_TOKEN"
```

## 1. Create a token

**Settings → API → Create token.** Start read-only. Tick **Can make changes** once you trust the agent. The token (`fcrm_…`) is shown once. After creating one, the page also shows a ready-to-paste `claude mcp add` command.

## 2. Connect

### Claude Code

```sh
claude mcp add --transport http freelancer-crm http://localhost:3000/api/mcp \
  --header "Authorization: Bearer fcrm_..."
```

### Claude Desktop (stdio)

`claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "freelancer-crm": {
      "command": "node",
      "args": ["/path/to/freelancer-crm/packages/mcp-stdio/index.mjs"],
      "env": { "CRM_URL": "http://localhost:3000", "CRM_TOKEN": "fcrm_..." }
    }
  }
}
```

Run `pnpm install` in the repo first so the SDK is available. Once the package is published to npm, `"command": "npx", "args": ["-y", "freelancer-crm-mcp"]` works too.

### Cursor

`.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "freelancer-crm": {
      "url": "http://localhost:3000/api/mcp",
      "headers": { "Authorization": "Bearer fcrm_..." }
    }
  }
}
```

## Tools

A read-only token sees only the read tools. Write tools are hidden and refused.

| Read | Write |
|---|---|
| `get_today`: what's due, waiting, missing a next action | `create_deal` |
| `get_projects_overview`: projects needing attention | `update_deal` |
| `search`: resolve a name to an id | `advance_deal_stage` (Closed = contract signed) |
| `list_deals` | `set_next_action` |
| `get_deal` | `set_waiting` |
| `list_clients` | `add_note` |
| `get_client` | `add_task`, `update_task`, `delete_task` |
| `get_workspace`: currency, stages, columns | `add_invoice`, `update_invoice` |
| | `create_client`, `update_client` |

Deleting deals and clients, and follow-up reminders, are REST-only on purpose.

Every write tool takes `dryRun: true`: it validates and returns the would-be result without saving. Errors come back as `isError` with `{ code, message, field, hint }`.

## Resources

- `crm://rules`: the model and the rules writes must follow. Agents should read it first.
- `crm://pipeline`: stages in order with their meaning, and board columns.
- `crm://today`: same as `get_today`.
- `crm://deal/{id}`: one deal.

## Prompts

- `weekly_review`: review pipeline and projects, propose fixes, apply only what you approve.
- `triage_to_deals` (`text`): turn an email or call notes into deal updates, previewed with dry run.
- `draft_follow_up` (`deal`): draft a follow-up email from a deal's notes and state. Changes nothing.

## Security

- Use a read-only token to explore. Give write access per agent, and revoke tokens you no longer use.
- On a hosted instance, use HTTPS. The token is a bearer credential.
- Every write through MCP is recorded in the audit log (`api_audit_log`, marked `via = 'mcp'`).
- When the workspace has no passcode, `/api/mcp` is as open as the rest of the app. Set a passcode before exposing it to a network.
- OAuth grants and the audit log record which connected app made each write (`token_id = 'oauth:<client_id>'`; the static token is `env:mcp-static`).

## How it works

`/api/mcp` is stateless: each request builds a server bound to the caller's token (`lib/mcp/server.ts`). Tools are generated from the same operation list as the REST API (`lib/api/operations.ts`), so validation, scopes, dry run and the audit log behave the same in both. The stdio package holds no logic; it forwards every request to `/api/mcp`.

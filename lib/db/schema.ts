interface ContactTable {
  id: string
  name: string
  email: string
  phone: string | null
  notes: string | null
  deals: number
  last_touch: string
  color: 'blue' | 'violet' | 'amber' | 'green'
  /** Id of the matching client in the Invoicer, set by the one-way sync */
  invoicer_client_id?: string | null
  created_at: string
  updated_at: string
}

interface DealTable {
  id: string
  title: string
  value: string
  raw_amount: number
  stage: string
  next: string
  next_due_date: string | null
  waiting: number
  waiting_since: string | null
  color: string
  contact_id: string | null
  contact_name: string | null
  contact_email: string | null
  notes: string | null
  start_date: string | null
  end_date: string | null
  deliverables: string | null // JSON stringified DeliverableItem[]
  invoices: string | null // JSON stringified InvoiceMilestone[]
  created_at: string
  updated_at: string
}

interface FollowUpTable {
  id: string
  deal_id: string | null
  day: string
  company: string
  action: string
  time: string
  tone: string
  completed: number // 0 or 1
  created_at: string
}

interface WorkspaceSettingsTable {
  id: string
  operator_name: string
  operator_email: string
  operator_role: string
  currency: string
  currency_symbol: string
  locale: string
  time_zone?: string | null
  passcode_hash: string | null
  is_claimed: number // 0 or 1
  calendar_feed_token?: string | null
  created_at: string
  updated_at: string
}

interface ApiTokenTable {
  id: string
  name: string
  token_hash: string
  /** First characters of the token, safe to display */
  prefix: string
  /** Comma-separated: 'read' or 'read,write' */
  scopes: string
  created_at: string
  last_used_at: string | null
  revoked_at: string | null
}

/** Every write made through an API token or MCP (no UI yet) */
interface ApiAuditLogTable {
  id: string
  at: string
  token_id: string | null
  via: string // 'rest' | 'mcp'
  operation: string
  entity_type: string | null
  entity_id: string | null
  before: string | null // JSON
  after: string | null // JSON
  dry_run: number // 0 or 1
  idempotency_key: string | null
  response: string | null // JSON, replayed for idempotent retries
  request_hash: string | null // the input the idempotency key was first used with
}

/** One row ('default'): where the Invoicer lives and the token to push clients with */
interface InvoicerLinkTable {
  id: string
  url: string
  token: string
  connected_at: string
  last_sync_at: string | null
  last_error: string | null
}

/** A client registered through dynamic client registration (RFC 7591). Public clients only (PKCE). */
interface OAuthClientTable {
  client_id: string
  client_name: string
  redirect_uris: string // JSON string[]
  created_at: string
}

/** Authorization codes: hashed, single-use, a few minutes long */
interface OAuthCodeTable {
  code_hash: string
  /** Ties every token issued from this code together, so a replayed code or refresh token revokes them all */
  family_id: string
  client_id: string
  redirect_uri: string
  code_challenge: string
  scope: string
  resource: string | null
  expires_at: string
  used: number // 0 or 1
  created_at: string
}

/** Access + refresh token pairs (both hashed). A refresh rotates the pair: the old row is revoked. */
interface OAuthTokenTable {
  id: string
  family_id: string
  access_token_hash: string
  refresh_token_hash: string
  client_id: string
  scope: string
  resource: string | null
  expires_at: string
  refresh_expires_at: string
  revoked: number // 0 or 1
  created_at: string
  last_used_at: string | null
}

export interface Database {
  contacts: ContactTable
  deals: DealTable
  follow_ups: FollowUpTable
  workspace_settings: WorkspaceSettingsTable
  api_tokens: ApiTokenTable
  api_audit_log: ApiAuditLogTable
  invoicer_link: InvoicerLinkTable
  oauth_clients: OAuthClientTable
  oauth_codes: OAuthCodeTable
  oauth_tokens: OAuthTokenTable
}

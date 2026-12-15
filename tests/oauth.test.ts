import { describe, it, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'crypto'
import { db } from '@/lib/db/client'
import { ensureDbInitialized } from '@/lib/db/init'
import { claimWorkspace } from '@/lib/db/repository'
import { createSessionToken } from '@/lib/auth/session'
import { resetRateLimits } from '@/lib/api/rate-limit'
import { listOAuthGrants, pkceChallenge, revokeOAuthClient } from '@/lib/db/oauth'
import { safeReturnTo } from '@/lib/oauth/return-to'
import { GET as protectedResource } from '@/app/.well-known/oauth-protected-resource/route'
import { GET as authServer } from '@/app/.well-known/oauth-authorization-server/route'
import { POST as register } from '@/app/oauth/register/route'
import { GET as authorizeGet, POST as authorizePost } from '@/app/oauth/authorize/route'
import { POST as token } from '@/app/oauth/token/route'
import { POST as mcp } from '@/app/api/mcp/route'
import { GET as restGet } from '@/app/api/v1/[...path]/route'

const ORIGIN = 'https://crm.example.test'
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'

async function wipe() {
  await db.deleteFrom('oauth_tokens').execute()
  await db.deleteFrom('oauth_codes').execute()
  await db.deleteFrom('oauth_clients').execute()
  await db.deleteFrom('api_audit_log').execute()
  await db.deleteFrom('workspace_settings').execute()
}

// Encoded the way Next's cookies().set() stores it (":" becomes "%3A"), as a real browser sends it
const sessionCookie = () => `crm_operator_session=${encodeURIComponent(createSessionToken())}`

async function registerClient(redirectUris = [CALLBACK]): Promise<string> {
  const res = await register(
    new Request(`${ORIGIN}/oauth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client_name: 'Claude', redirect_uris: redirectUris, token_endpoint_auth_method: 'none' }),
    })
  )
  assert.equal(res.status, 201)
  return (await res.json()).client_id
}

function authorizeQuery(clientId: string, challenge: string, extra: Record<string, string> = {}) {
  return new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: CALLBACK,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'xyz',
    scope: 'read write',
    resource: `${ORIGIN}/api/mcp`,
    ...extra,
  })
}

/** Runs the consent page and returns the code from the redirect */
async function approve(clientId: string, verifier: string, opts: { allowWrite?: boolean; decision?: string } = {}) {
  const query = authorizeQuery(clientId, pkceChallenge(verifier))
  const page = await authorizeGet(new Request(`${ORIGIN}/oauth/authorize?${query}`, { headers: { cookie: sessionCookie() } }))
  assert.equal(page.status, 200)
  const html = await page.text()
  assert.match(html, /Allow Claude to access your CRM\?/)
  const csrf = /name="csrf" value="([^"]+)"/.exec(html)?.[1]
  assert.ok(csrf)

  const form = new URLSearchParams(query)
  form.set('csrf', csrf)
  form.set('decision', opts.decision ?? 'allow')
  if (opts.allowWrite !== false) form.set('allow_write', '1')
  const res = await authorizePost(
    new Request(`${ORIGIN}/oauth/authorize`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: `${sessionCookie()}; crm_oauth_csrf=${csrf}` },
      body: form.toString(),
    })
  )
  assert.equal(res.status, 303)
  return new URL(res.headers.get('location')!)
}

function tokenRequest(fields: Record<string, string>) {
  return token(
    new Request(`${ORIGIN}/oauth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
    })
  )
}

async function exchange(clientId: string, code: string, verifier: string) {
  return tokenRequest({ grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: CALLBACK, code_verifier: verifier })
}

function mcpRequest(bearer?: string) {
  return mcp(
    new Request(`${ORIGIN}/api/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
  )
}

const newVerifier = () => crypto.randomBytes(32).toString('base64url')

describe('OAuth 2.1 for /api/mcp', () => {
  const saved = { ...process.env }

  before(async () => {
    await ensureDbInitialized()
  })

  beforeEach(async () => {
    await wipe()
    resetRateLimits()
    process.env.AUTH_SECRET = 'oauth-test-secret'
    process.env.PUBLIC_URL = ORIGIN
    delete process.env.MCP_STATIC_TOKEN
    delete process.env.OAUTH_REDIRECT_URIS
    delete process.env.OAUTH_ALLOW_LOOPBACK
    await claimWorkspace({ operatorName: 'Test Operator', operatorEmail: 'op@example.test', currency: 'EUR', currencySymbol: '€', locale: 'en-US' })
  })

  after(async () => {
    for (const k of ['AUTH_SECRET', 'PUBLIC_URL', 'MCP_STATIC_TOKEN', 'OAUTH_REDIRECT_URIS', 'OAUTH_ALLOW_LOOPBACK']) {
      if (saved[k] === undefined) delete process.env[k]
      else process.env[k] = saved[k]
    }
    await wipe()
  })

  describe('discovery', () => {
    it('serves protected resource metadata for the MCP URL', async () => {
      const doc = await (await protectedResource(new Request(`${ORIGIN}/.well-known/oauth-protected-resource`))).json()
      assert.equal(doc.resource, `${ORIGIN}/api/mcp`)
      assert.deepEqual(doc.authorization_servers, [ORIGIN])
    })

    it('serves authorization server metadata with S256 and both grants', async () => {
      const doc = await (await authServer(new Request(`${ORIGIN}/.well-known/oauth-authorization-server`))).json()
      assert.equal(doc.issuer, ORIGIN)
      assert.equal(doc.authorization_endpoint, `${ORIGIN}/oauth/authorize`)
      assert.equal(doc.token_endpoint, `${ORIGIN}/oauth/token`)
      assert.equal(doc.registration_endpoint, `${ORIGIN}/oauth/register`)
      assert.deepEqual(doc.code_challenge_methods_supported, ['S256'])
      assert.deepEqual(doc.grant_types_supported, ['authorization_code', 'refresh_token'])
    })

    it('answers an unauthenticated MCP request with a pointer to the metadata', async () => {
      const res = await mcpRequest()
      assert.equal(res.status, 401)
      assert.equal(
        res.headers.get('www-authenticate'),
        `Bearer realm="freelancer-crm", resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource"`
      )
    })
  })

  describe('registration', () => {
    it('rejects redirect URIs that are not Claude callbacks', async () => {
      const res = await register(
        new Request(`${ORIGIN}/oauth/register`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ redirect_uris: ['https://evil.example/callback'] }),
        })
      )
      assert.equal(res.status, 400)
      assert.equal((await res.json()).error, 'invalid_redirect_uri')
    })

    it('rejects a prefix of the Claude callback', async () => {
      const res = await register(
        new Request(`${ORIGIN}/oauth/register`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ redirect_uris: [`${CALLBACK}/../evil`] }),
        })
      )
      assert.equal(res.status, 400)
    })

    it('lets self-hosters allow other redirect URIs', async () => {
      process.env.OAUTH_REDIRECT_URIS = 'https://my-client.example/cb'
      assert.ok(await registerClient(['https://my-client.example/cb']))
    })

    it('is rate limited', async () => {
      let last: Response | undefined
      for (let i = 0; i < 11; i++) {
        last = await register(
          new Request(`${ORIGIN}/oauth/register`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
            body: JSON.stringify({ redirect_uris: [CALLBACK] }),
          })
        )
      }
      assert.equal(last!.status, 429)
      assert.ok(Number(last!.headers.get('retry-after')) > 0)
    })
  })

  describe('authorize', () => {
    it('sends a signed-out operator to the passcode screen and back', async () => {
      const clientId = await registerClient()
      const query = authorizeQuery(clientId, pkceChallenge(newVerifier()))
      const res = await authorizeGet(new Request(`${ORIGIN}/oauth/authorize?${query}`))
      assert.equal(res.status, 303)
      const location = new URL(res.headers.get('location')!)
      assert.equal(location.pathname, '/')
      assert.equal(safeReturnTo(location.searchParams.get('next'), ORIGIN), `/oauth/authorize?${query}`)
    })

    it('never redirects to an unregistered redirect URI', async () => {
      const clientId = await registerClient()
      const query = authorizeQuery(clientId, pkceChallenge(newVerifier()), { redirect_uri: 'https://claude.com/api/mcp/auth_callback' })
      const res = await authorizeGet(new Request(`${ORIGIN}/oauth/authorize?${query}`, { headers: { cookie: sessionCookie() } }))
      assert.equal(res.status, 400)
      assert.equal(res.headers.get('location'), null)
    })

    it('requires PKCE S256', async () => {
      const clientId = await registerClient()
      const query = authorizeQuery(clientId, pkceChallenge(newVerifier()), { code_challenge_method: 'plain' })
      const res = await authorizeGet(new Request(`${ORIGIN}/oauth/authorize?${query}`, { headers: { cookie: sessionCookie() } }))
      assert.equal(res.status, 303)
      const location = new URL(res.headers.get('location')!)
      assert.equal(location.searchParams.get('error'), 'invalid_request')
      assert.equal(location.searchParams.get('state'), 'xyz')
    })

    it('refuses to run when the workspace has no passcode', async () => {
      delete process.env.AUTH_SECRET
      const clientId = await registerClient()
      const query = authorizeQuery(clientId, pkceChallenge(newVerifier()))
      const res = await authorizeGet(new Request(`${ORIGIN}/oauth/authorize?${query}`))
      assert.equal(res.status, 403)
    })

    it('rejects a POST without the CSRF cookie', async () => {
      const clientId = await registerClient()
      const form = authorizeQuery(clientId, pkceChallenge(newVerifier()))
      form.set('csrf', 'forged')
      form.set('decision', 'allow')
      const res = await authorizePost(
        new Request(`${ORIGIN}/oauth/authorize`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: sessionCookie() },
          body: form.toString(),
        })
      )
      assert.equal(res.status, 403)
    })

    it('reports a denial back to the client', async () => {
      const clientId = await registerClient()
      const location = await approve(clientId, newVerifier(), { decision: 'deny' })
      assert.equal(location.searchParams.get('error'), 'access_denied')
      assert.equal(location.searchParams.get('code'), null)
    })
  })

  describe('token', () => {
    it('runs the whole flow: code, PKCE, MCP call, refresh rotation', async () => {
      const clientId = await registerClient()
      const verifier = newVerifier()
      const location = await approve(clientId, verifier)
      assert.equal(location.origin + location.pathname, CALLBACK)
      assert.equal(location.searchParams.get('state'), 'xyz')
      assert.equal(location.searchParams.get('iss'), ORIGIN)
      const code = location.searchParams.get('code')!

      const res = await exchange(clientId, code, verifier)
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('cache-control'), 'no-store')
      const tokens = await res.json()
      assert.equal(tokens.token_type, 'Bearer')
      assert.equal(tokens.scope, 'read write')
      assert.match(tokens.access_token, /^fcrmo_/)
      assert.match(tokens.refresh_token, /^fcrmr_/)

      // Only hashes are stored
      const row = await db.selectFrom('oauth_tokens').selectAll().executeTakeFirstOrThrow()
      assert.notEqual(row.access_token_hash, tokens.access_token)
      assert.ok(!JSON.stringify(row).includes(tokens.access_token))

      const listed = await mcpRequest(tokens.access_token)
      assert.equal(listed.status, 200)
      const tools = (await listed.json()).result.tools.map((t: { name: string }) => t.name)
      assert.ok(tools.includes('create_deal'))

      // Refresh rotates: the new pair works, the old refresh token does not
      const refreshed = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: clientId })
      assert.equal(refreshed.status, 200)
      const next = await refreshed.json()
      assert.notEqual(next.refresh_token, tokens.refresh_token)
      assert.equal((await mcpRequest(tokens.access_token)).status, 401)
      assert.equal((await mcpRequest(next.access_token)).status, 200)

      // Replaying the rotated-out refresh token ends the whole grant
      const replay = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: clientId })
      assert.equal(replay.status, 400)
      assert.equal((await replay.json()).error, 'invalid_grant')
      const afterReplay = await mcpRequest(next.access_token)
      assert.equal(afterReplay.status, 401)
      assert.match(afterReplay.headers.get('www-authenticate') ?? '', /error="invalid_token"/)
    })

    it('makes codes single-use and revokes tokens on a replay', async () => {
      const clientId = await registerClient()
      const verifier = newVerifier()
      const code = (await approve(clientId, verifier)).searchParams.get('code')!
      const first = await (await exchange(clientId, code, verifier)).json()
      const second = await exchange(clientId, code, verifier)
      assert.equal(second.status, 400)
      assert.equal((await second.json()).error, 'invalid_grant')
      assert.equal((await mcpRequest(first.access_token)).status, 401)
    })

    it('rejects a wrong code_verifier', async () => {
      const clientId = await registerClient()
      const code = (await approve(clientId, newVerifier())).searchParams.get('code')!
      const res = await exchange(clientId, code, newVerifier())
      assert.equal(res.status, 400)
      assert.equal((await res.json()).error, 'invalid_grant')
    })

    it('rejects an expired code', async () => {
      const clientId = await registerClient()
      const verifier = newVerifier()
      const code = (await approve(clientId, verifier)).searchParams.get('code')!
      await db.updateTable('oauth_codes').set({ expires_at: new Date(Date.now() - 1000).toISOString() }).execute()
      assert.equal((await exchange(clientId, code, verifier)).status, 400)
    })

    it('rejects a code redeemed by another client or with another redirect URI', async () => {
      const clientId = await registerClient()
      const other = await registerClient()
      const verifier = newVerifier()
      const code = (await approve(clientId, verifier)).searchParams.get('code')!
      assert.equal((await exchange(other, code, verifier)).status, 400)

      const code2 = (await approve(clientId, verifier)).searchParams.get('code')!
      const res = await tokenRequest({
        grant_type: 'authorization_code',
        code: code2,
        client_id: clientId,
        redirect_uri: 'https://claude.com/api/mcp/auth_callback',
        code_verifier: verifier,
      })
      assert.equal(res.status, 400)
    })

    it('rejects an expired access token', async () => {
      const clientId = await registerClient()
      const verifier = newVerifier()
      const code = (await approve(clientId, verifier)).searchParams.get('code')!
      const tokens = await (await exchange(clientId, code, verifier)).json()
      await db.updateTable('oauth_tokens').set({ expires_at: new Date(Date.now() - 1000).toISOString() }).execute()
      assert.equal((await mcpRequest(tokens.access_token)).status, 401)
    })

    it('grants read-only when the operator unticks write', async () => {
      const clientId = await registerClient()
      const verifier = newVerifier()
      const code = (await approve(clientId, verifier, { allowWrite: false })).searchParams.get('code')!
      const tokens = await (await exchange(clientId, code, verifier)).json()
      assert.equal(tokens.scope, 'read')
      const tools = (await (await mcpRequest(tokens.access_token)).json()).result.tools.map((t: { name: string }) => t.name)
      assert.ok(!tools.includes('create_deal'))
    })

    it('requires a form-encoded body', async () => {
      const res = await token(
        new Request(`${ORIGIN}/oauth/token`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ grant_type: 'refresh_token' }),
        })
      )
      assert.equal(res.status, 400)
    })

    it('is rate limited', async () => {
      let last: Response | undefined
      for (let i = 0; i < 31; i++) {
        last = await token(
          new Request(`${ORIGIN}/oauth/token`, {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-for': '203.0.113.7' },
            body: 'grant_type=refresh_token&refresh_token=x&client_id=y',
          })
        )
      }
      assert.equal(last!.status, 429)
    })

    it('stops working once the app is disconnected in Settings', async () => {
      const clientId = await registerClient()
      const verifier = newVerifier()
      const code = (await approve(clientId, verifier)).searchParams.get('code')!
      const tokens = await (await exchange(clientId, code, verifier)).json()
      assert.equal((await listOAuthGrants()).length, 1)
      await revokeOAuthClient(clientId)
      assert.equal((await mcpRequest(tokens.access_token)).status, 401)
      assert.equal((await listOAuthGrants()).length, 0)
    })

    it('does not accept OAuth tokens on the REST API', async () => {
      const clientId = await registerClient()
      const verifier = newVerifier()
      const code = (await approve(clientId, verifier)).searchParams.get('code')!
      const tokens = await (await exchange(clientId, code, verifier)).json()
      const res = await restGet(new Request(`${ORIGIN}/api/v1/deals`, { headers: { authorization: `Bearer ${tokens.access_token}` } }), {
        params: Promise.resolve({ path: ['deals'] }),
      })
      assert.equal(res.status, 401)
    })
  })

  describe('MCP_STATIC_TOKEN', () => {
    const staticToken = 'a'.repeat(16) + crypto.randomBytes(16).toString('hex')

    it('is accepted on /api/mcp', async () => {
      process.env.MCP_STATIC_TOKEN = staticToken
      assert.equal((await mcpRequest(staticToken)).status, 200)
      assert.equal((await mcpRequest(staticToken + 'x')).status, 401)
    })

    it('is ignored when too short', async () => {
      process.env.MCP_STATIC_TOKEN = 'short'
      assert.equal((await mcpRequest('short')).status, 401)
    })
  })

  describe('safeReturnTo', () => {
    it('only allows the consent page on this origin', () => {
      assert.equal(safeReturnTo('/oauth/authorize?client_id=x', ORIGIN), '/oauth/authorize?client_id=x')
      assert.equal(safeReturnTo('https://evil.example/oauth/authorize', ORIGIN), null)
      assert.equal(safeReturnTo('//evil.example/oauth/authorize', ORIGIN), null)
      assert.equal(safeReturnTo('/\\evil.example', ORIGIN), null)
      assert.equal(safeReturnTo('/settings', ORIGIN), null)
      assert.equal(safeReturnTo(null, ORIGIN), null)
    })
  })
})

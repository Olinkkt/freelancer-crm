'use client'

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { KeyRound, Plug } from 'lucide-react'
import {
  createApiTokenAction,
  listApiTokensAction,
  listOAuthGrantsAction,
  revokeApiTokenAction,
  revokeOAuthClientAction,
} from '@/app/actions/api-tokens'
import { CARD, ScopeBadge, SettingsHeader, SettingsRow, formatWhen } from '@/components/settings/parts'
import { CopyButton } from '@/components/ui/copy-button'
import { Field, FormError, INPUT } from '@/components/ui/form'
import { errorMessage, unwrap } from '@/lib/action-result'
import type { ApiToken } from '@/lib/db/api-tokens'
import type { OAuthGrant } from '@/lib/db/oauth'

function CopyLine({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2">
      <code className="flex-1 min-w-0 truncate font-mono text-[12px] bg-[#f4f5f6] border border-[#e4e7ec] rounded-md px-3 py-2">
        {text}
      </code>
      <CopyButton text={text} />
    </div>
  )
}

/** Settings → API: scoped tokens for agents, the REST API and MCP */
export function ApiTokensSettings() {
  const [tokens, setTokens] = useState<ApiToken[]>([])
  const [grants, setGrants] = useState<OAuthGrant[]>([])
  const [origin, setOrigin] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [name, setName] = useState('')
  const [canWrite, setCanWrite] = useState(false)
  const [created, setCreated] = useState<{ name: string; plaintext: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const [list, connected] = await Promise.all([unwrap(listApiTokensAction()), unwrap(listOAuthGrantsAction())])
    setTokens(list.tokens)
    setOrigin(list.origin)
    setGrants(connected)
    setLoaded(true)
  }, [])

  /** Run one change, then reload the lists */
  const run = async (work: () => Promise<unknown>, failure: string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await work()
      await refresh()
    } catch (err) {
      setError(errorMessage(err, failure))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    refresh().catch((err) => setError(errorMessage(err, 'Failed to load tokens')))
  }, [refresh])

  const create = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    run(async () => {
      const res = await unwrap(createApiTokenAction(name.trim(), canWrite ? ['read', 'write'] : ['read']))
      setCreated({ name: res.token.name, plaintext: res.plaintext })
      setName('')
      setCanWrite(false)
    }, 'Failed to create token')
  }

  const revoke = (t: ApiToken) => {
    if (!window.confirm(`Revoke "${t.name}"? Agents using it stop working immediately.`)) return
    run(() => unwrap(revokeApiTokenAction(t.id)), 'Failed to revoke token')
  }

  const disconnect = (g: OAuthGrant) => {
    if (!window.confirm(`Disconnect "${g.clientName}"? It loses access immediately and has to be connected again.`)) return
    run(() => unwrap(revokeOAuthClientAction(g.clientId)), 'Failed to disconnect app')
  }

  const active = tokens.filter((t) => !t.revokedAt)
  const revoked = tokens.filter((t) => t.revokedAt)

  return (
    <div className="space-y-6 max-w-4xl">
      <SettingsHeader title="API & agents">
        Tokens for AI agents, the REST API and MCP.{' '}
        <a href="/api/docs" target="_blank" rel="noreferrer" className="text-[#266df0] hover:underline">
          API docs
        </a>
      </SettingsHeader>

      <FormError>{error}</FormError>

      {created && (
        <div className={`${CARD} p-5 space-y-3 border-[#d6e4fd]`}>
          <div>
            <strong className="text-[14px] font-semibold text-[#1c1d1f]">“{created.name}” created</strong>
            <p className="text-[12px] text-slate-600 mt-1">Copy it now. It is shown only once.</p>
          </div>
          <CopyLine text={created.plaintext} />
          <div className="space-y-1">
            <p className="text-[12px] text-slate-600">Connect Claude Code:</p>
            <CopyLine
              text={`claude mcp add --transport http freelancer-crm ${origin}/api/mcp --header "Authorization: Bearer ${created.plaintext}"`}
            />
          </div>
          <button type="button" className="text-[12px] text-slate-600 hover:text-[#1c1d1f]" onClick={() => setCreated(null)}>
            Done, hide it
          </button>
        </div>
      )}

      <form onSubmit={create} className={`${CARD} p-5 flex flex-col sm:flex-row sm:items-end gap-4`}>
        <div className="flex-1 min-w-0">
          <Field label="Name">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder="Claude Code on laptop"
              className={INPUT}
            />
          </Field>
        </div>
        <label className="flex items-center gap-2 h-10 text-[13px] text-[#1c1d1f] select-none">
          <input type="checkbox" checked={canWrite} onChange={(e) => setCanWrite(e.target.checked)} />
          Can make changes
        </label>
        <button type="submit" disabled={!name.trim() || busy} className="primary-button text-[12px] px-4 disabled:opacity-50">
          Create token
        </button>
      </form>

      <div className={`${CARD} divide-y divide-[#e4e7ec]`}>
        {loaded && active.length === 0 && (
          <SettingsRow
            icon={<KeyRound size={16} className="text-slate-600" />}
            title="No tokens yet"
            description="Read-only is the safe default for a new agent."
          />
        )}
        {active.map((t) => (
          <SettingsRow
            key={t.id}
            title={
              <>
                <span className="truncate">{t.name}</span>
                <ScopeBadge scopes={t.scopes} />
              </>
            }
            description={
              <>
                <span className="font-mono">{t.prefix}…</span> · created {formatWhen(t.createdAt)} · last used{' '}
                {formatWhen(t.lastUsedAt)}
              </>
            }
          >
            <button type="button" onClick={() => revoke(t)} disabled={busy} className="select-button">
              Revoke
            </button>
          </SettingsRow>
        ))}
      </div>

      {revoked.length > 0 && (
        <p className="text-[12px] text-slate-600">
          {revoked.length} revoked token{revoked.length === 1 ? '' : 's'}: {revoked.map((t) => t.name).join(', ')}
        </p>
      )}

      <div>
        <h4 className="text-[14px] font-semibold text-[#1c1d1f] tracking-tight">Connected apps</h4>
        <p className="text-[12px] text-slate-600 mt-0.5 mb-3">
          Apps you approved through OAuth, such as a claude.ai custom connector at{' '}
          <code className="font-mono">{origin}/api/mcp</code>.
        </p>
        <div className={`${CARD} divide-y divide-[#e4e7ec]`}>
          {loaded && grants.length === 0 && (
            <SettingsRow icon={<Plug size={16} className="text-slate-600" />} title="No connected apps" />
          )}
          {grants.map((g) => (
            <SettingsRow
              key={g.clientId}
              title={
                <>
                  <span className="truncate">{g.clientName}</span>
                  <ScopeBadge scopes={g.scopes} />
                </>
              }
              description={`connected ${formatWhen(g.connectedAt)} · last used ${formatWhen(g.lastUsedAt)}`}
            >
              <button type="button" onClick={() => disconnect(g)} disabled={busy} className="select-button">
                Disconnect
              </button>
            </SettingsRow>
          ))}
        </div>
      </div>
    </div>
  )
}

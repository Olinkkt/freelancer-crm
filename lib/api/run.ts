import crypto from 'crypto'
import { findIdempotentResponse, writeAuditEntry } from '@/lib/db/api-tokens'
import { getWorkspaceSettings } from '@/lib/db/repository'
import { todayIn } from '@/lib/date-utils'
import { principalTokenId, requireScope, type Principal } from './auth'
import { operationInput, type AuditRecord, type Operation } from './registry'

interface RunOptions {
  principal: Principal
  via: 'rest' | 'mcp'
  idempotencyKey?: string
}

interface RunResult {
  result: unknown
  dryRun: boolean
  /** The response was replayed from an earlier call with the same Idempotency-Key */
  replayed: boolean
}

/** Calls that carry an Idempotency-Key and are running now (one server process, so memory is enough) */
const globalForRuns = globalThis as unknown as { idempotentRuns?: Map<string, Promise<unknown>> }
const running = (globalForRuns.idempotentRuns ??= new Map())

/** Same key: one after another, so a retry that overlaps the first call finds its stored response */
async function oneAtATime<T>(key: string, work: () => Promise<T>): Promise<T> {
  const turn = (running.get(key) ?? Promise.resolve()).then(work, work)
  running.set(key, turn)
  try {
    return await turn
  } finally {
    if (running.get(key) === turn) running.delete(key)
  }
}

/**
 * Runs one operation: scope check, input validation, idempotent replay,
 * dry run, and audit rows for every write. REST and MCP both go through here.
 */
export async function runOperation(op: Operation, rawInput: unknown, opts: RunOptions): Promise<RunResult> {
  requireScope(opts.principal, op.scope)
  const key = op.scope === 'write' ? opts.idempotencyKey?.trim().slice(0, 200) : undefined
  if (!key) return execute(op, rawInput, opts)
  return oneAtATime(JSON.stringify([principalTokenId(opts.principal), key]), () => execute(op, rawInput, opts, key))
}

async function execute(op: Operation, rawInput: unknown, opts: RunOptions, givenKey?: string): Promise<RunResult> {
  const parsed = operationInput(op).parse(rawInput ?? {}) as Record<string, unknown>
  const dryRun = op.scope === 'write' && parsed.dryRun === true
  delete parsed.dryRun

  const tokenId = principalTokenId(opts.principal)
  const key = dryRun ? undefined : givenKey
  const requestHash = crypto.createHash('sha256').update(JSON.stringify(parsed)).digest('hex')
  if (key) {
    const prior = await findIdempotentResponse({ tokenId, key, operation: op.name, requestHash })
    if (prior.found) return { result: prior.response, dryRun: false, replayed: true }
  }

  const records: AuditRecord[] = []
  const result = await op.handler(parsed, {
    principal: opts.principal,
    via: opts.via,
    today: todayIn((await getWorkspaceSettings())?.timeZone),
    dryRun,
    record: (r) => records.push(r),
  })

  if (op.scope === 'write') {
    const rows = records.length ? records : [{ entityType: undefined, entityId: undefined } as Partial<AuditRecord>]
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      await writeAuditEntry({
        tokenId: tokenId ?? undefined,
        via: opts.via,
        operation: op.name,
        entityType: r.entityType,
        entityId: r.entityId,
        before: r.before,
        after: r.after ?? (dryRun ? result : undefined),
        dryRun,
        // Only the first row carries the key and response, so a retry replays once
        idempotencyKey: i === 0 ? key : undefined,
        response: i === 0 && key ? result : undefined,
        requestHash: i === 0 && key ? requestHash : undefined,
      })
    }
  }

  return { result, dryRun, replayed: false }
}

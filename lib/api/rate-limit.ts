import { ApiError } from './errors'

/** Requests per minute per token (or per operator). Single-operator app, so in-memory is enough. */
const LIMIT_PER_MINUTE = Number(process.env.API_RATE_LIMIT_PER_MINUTE) || 120

const globalForRate = globalThis as unknown as { apiBuckets?: Map<string, { tokens: number; updated: number }> }
const buckets = (globalForRate.apiBuckets ??= new Map())

/**
 * Token bucket: refills continuously at `limit` per minute.
 * Returns 0 when the request may go ahead, else the seconds to wait (and consumes nothing).
 */
export function consumeRateLimit(key: string, limit: number, now = Date.now()): number {
  const bucket = buckets.get(key) ?? { tokens: limit, updated: now }
  const refill = ((now - bucket.updated) / 60_000) * limit
  bucket.tokens = Math.min(limit, bucket.tokens + refill)
  bucket.updated = now
  buckets.set(key, bucket)
  if (bucket.tokens < 1) return Math.max(1, Math.ceil(((1 - bucket.tokens) / limit) * 60))
  bucket.tokens -= 1
  return 0
}

export function takeRateLimit(key: string, now = Date.now()): void {
  const retry = consumeRateLimit(key, LIMIT_PER_MINUTE, now)
  if (retry > 0) {
    throw new ApiError('rate_limited', `Rate limit of ${LIMIT_PER_MINUTE} requests per minute reached`, {
      hint: `Retry in ${retry} seconds.`,
    })
  }
}

export function resetRateLimits() {
  buckets.clear()
}

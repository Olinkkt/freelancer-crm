import crypto from 'crypto'

const bytes = (v: string | Buffer) => (typeof v === 'string' ? Buffer.from(v) : v)

/** Constant-time comparison, so response timing doesn't leak a secret */
export function safeEqual(a: string | Buffer, b: string | Buffer): boolean {
  const x = bytes(a)
  const y = bytes(b)
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

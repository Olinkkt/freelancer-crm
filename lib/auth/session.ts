import { actionOrigin } from '@/lib/public-origin'
import crypto from 'crypto'
import { cookies } from 'next/headers'
import { getWorkspaceSettings } from '@/lib/db/repository'
import { safeEqual } from '@/lib/safe-equal'

/**
 * The operator gate. It is on when AUTH_SECRET is set or the workspace has a
 * passcode. A signed cookie is the only session; API clients use tokens
 * (lib/api/auth.ts), never the passcode itself.
 */

const COOKIE_NAME = 'crm_operator_session'
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60 // 30 days
const LEGACY_SHA256_RE = /^[0-9a-f]{64}$/

// -------------------------------------------------------------
// PASSCODES
// -------------------------------------------------------------

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(passcode.trim(), salt, 32).toString('hex')
  return `scrypt:${salt}:${derived}`
}

/** Checks a passcode against a stored hash: scrypt, or an unsalted SHA-256 from early versions */
export function verifyPasscode(passcode: string, storedHash?: string | null): boolean {
  if (!storedHash || typeof passcode !== 'string') return false
  if (storedHash.startsWith('scrypt:')) {
    const [, salt, expected] = storedHash.split(':')
    if (!salt || !expected) return false
    return safeEqual(crypto.scryptSync(passcode.trim(), salt, 32), Buffer.from(expected, 'hex'))
  }
  if (!LEGACY_SHA256_RE.test(storedHash)) return false
  const legacy = crypto.createHash('sha256').update(passcode.trim()).digest('hex')
  return safeEqual(Buffer.from(legacy), Buffer.from(storedHash))
}

/** Early versions stored unsalted SHA-256. loginOperator re-hashes those with scrypt. */
export const isLegacyPasscodeHash = (hash: string) => LEGACY_SHA256_RE.test(hash)

const envSecret = () => (process.env.AUTH_SECRET || '').trim()

export const isAuthRequired = () => envSecret().length > 0

/** Compares a passcode with AUTH_SECRET. False when AUTH_SECRET is not set. */
export function matchesAuthSecret(passcode: string): boolean {
  const secret = envSecret()
  if (!secret || typeof passcode !== 'string') return false
  return safeEqual(Buffer.from(passcode.trim()), Buffer.from(secret))
}

// -------------------------------------------------------------
// SESSION COOKIE
// -------------------------------------------------------------

/**
 * The key sessions are signed with: AUTH_SECRET and the workspace passcode hash,
 * whichever are set, so changing either ends every session. Empty when the
 * workspace is open.
 */
async function signingSecret(): Promise<string> {
  const passcodeHash = (await getWorkspaceSettings())?.passcodeHash
  return [envSecret(), passcodeHash].filter(Boolean).join(':')
}

const sign = (payload: string, secret: string) => crypto.createHmac('sha256', secret).update(payload).digest('hex')

/** `operator:<timestamp>:<hmac>` */
export function createSessionToken(secret = envSecret()): string {
  if (!secret) throw new Error('Cannot sign a session without a secret')
  const payload = `operator:${Date.now()}`
  return `${payload}:${sign(payload, secret)}`
}

export function verifySessionToken(token: string | undefined | null, secret = envSecret()): boolean {
  if (!secret || !token) return false
  const [prefix, timestamp, signature, ...rest] = token.split(':')
  if (prefix !== 'operator' || !timestamp || !signature || rest.length) return false

  const age = Date.now() - Number(timestamp)
  if (!Number.isFinite(age) || age > SESSION_MAX_AGE_SECONDS * 1000 || age < -60_000) return false

  try {
    return safeEqual(Buffer.from(signature, 'hex'), Buffer.from(sign(`${prefix}:${timestamp}`, secret), 'hex'))
  } catch {
    return false
  }
}

/**
 * One cookie from a raw Cookie header, URL-decoded. Next's cookies().set()
 * encodes the value (":" becomes "%3A").
 */
export function readRequestCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k !== name) continue
    const raw = v.join('=')
    try {
      return decodeURIComponent(raw)
    } catch {
      return raw
    }
  }
  return undefined
}

async function sessionCookie(req?: Request): Promise<string | undefined> {
  if (req) return readRequestCookie(req, COOKIE_NAME)
  try {
    return (await cookies()).get(COOKIE_NAME)?.value
  } catch {
    // Outside a request (tests, scripts)
    return undefined
  }
}

/**
 * Whether the operator is signed in: a valid session cookie, or no gate at all.
 * Pass the request in route handlers; server actions read the cookie store.
 */
export async function checkIsAuthenticated(req?: Request): Promise<boolean> {
  const secret = await signingSecret()
  if (!secret) return true
  return verifySessionToken(await sessionCookie(req), secret)
}

/** Signs in the browser. A no-op while the workspace has no gate. */
export async function setOperatorSession(): Promise<void> {
  const secret = await signingSecret()
  if (!secret) return
  try {
    ;(await cookies()).set(COOKIE_NAME, createSessionToken(secret), {
      httpOnly: true,
      // Browsers drop Secure cookies on plain http, e.g. http://192.168.1.10:3000 on the home network
      secure: (await actionOrigin()).startsWith('https://'),
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_SECONDS,
    })
  } catch {
    // Outside a request (tests, scripts)
  }
}

export async function clearOperatorSession(): Promise<void> {
  try {
    ;(await cookies()).delete(COOKIE_NAME)
  } catch {
    // Outside a request (tests, scripts)
  }
}

/** For server actions: throws unless the operator is signed in */
export async function assertAuthenticated(): Promise<void> {
  if (!(await checkIsAuthenticated())) throw new Error('Unauthorized: Please authenticate to access workspace')
}

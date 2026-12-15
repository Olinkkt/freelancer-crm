import { describe, it, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'crypto'
import {
  isAuthRequired,
  createSessionToken,
  verifySessionToken,
  matchesAuthSecret,
  checkIsAuthenticated,
  hashPasscode,
  isLegacyPasscodeHash,
  verifyPasscode,
} from '@/lib/auth/session'

describe('Auth & Session Security', () => {
  const originalSecret = process.env.AUTH_SECRET

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.AUTH_SECRET
    else process.env.AUTH_SECRET = originalSecret
  })

  describe('isAuthRequired()', () => {
    it('returns false when AUTH_SECRET is not defined or empty', () => {
      delete process.env.AUTH_SECRET
      assert.equal(isAuthRequired(), false)

      process.env.AUTH_SECRET = ''
      assert.equal(isAuthRequired(), false)

      process.env.AUTH_SECRET = '   '
      assert.equal(isAuthRequired(), false)
    })

    it('returns true when AUTH_SECRET is set', () => {
      process.env.AUTH_SECRET = 'super-secret-key-123'
      assert.equal(isAuthRequired(), true)
    })
  })

  describe('createSessionToken() & verifySessionToken()', () => {
    it('refuses to sign or verify without a secret', () => {
      delete process.env.AUTH_SECRET
      assert.throws(() => createSessionToken())
      assert.equal(verifySessionToken('operator:1:abc'), false)
    })

    it('creates and verifies a valid HMAC-SHA256 session token', () => {
      process.env.AUTH_SECRET = 'correct-operator-passcode'
      const token = createSessionToken()

      assert.ok(token.startsWith('operator:'))
      assert.equal(verifySessionToken(token), true)
    })

    it('rejects tampered signatures', () => {
      process.env.AUTH_SECRET = 'correct-operator-passcode'
      const token = createSessionToken()
      const parts = token.split(':')
      const tamperedSig = parts[2].slice(0, -2) + (parts[2].endsWith('a') ? 'b' : 'a')
      const tamperedToken = `${parts[0]}:${parts[1]}:${tamperedSig}`

      assert.equal(verifySessionToken(tamperedToken), false)
    })

    it('rejects expired tokens older than 30 days', () => {
      const secret = 'test-secret'
      process.env.AUTH_SECRET = secret
      const thirtyOneDaysAgo = Date.now() - 31 * 24 * 60 * 60 * 1000
      const payload = `operator:${thirtyOneDaysAgo}`
      const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex')
      const expiredToken = `${payload}:${sig}`

      assert.equal(verifySessionToken(expiredToken), false)
    })

    it('rejects tokens from the far future', () => {
      const secret = 'test-secret'
      process.env.AUTH_SECRET = secret
      const futureTime = Date.now() + 120 * 1000 // 2 minutes in future
      const payload = `operator:${futureTime}`
      const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex')
      const futureToken = `${payload}:${sig}`

      assert.equal(verifySessionToken(futureToken), false)
    })

    it('rejects malformed tokens or tokens with wrong prefix', () => {
      process.env.AUTH_SECRET = 'test-secret'
      assert.equal(verifySessionToken(''), false)
      assert.equal(verifySessionToken(null), false)
      assert.equal(verifySessionToken(undefined), false)
      assert.equal(verifySessionToken('random-string'), false)
      assert.equal(verifySessionToken('admin:12345:abc'), false)
    })
  })

  describe('matchesAuthSecret()', () => {
    it('is false when AUTH_SECRET is not configured', () => {
      delete process.env.AUTH_SECRET
      assert.equal(matchesAuthSecret('any-password'), false)
      assert.equal(matchesAuthSecret(''), false)
    })

    it('accepts only the exact secret', () => {
      process.env.AUTH_SECRET = 'secret-pass-2026'
      assert.equal(matchesAuthSecret('secret-pass-2026'), true)
      assert.equal(matchesAuthSecret('wrong-pass'), false)
      assert.equal(matchesAuthSecret('secret-pass-202'), false)
      assert.equal(matchesAuthSecret(''), false)
    })
  })

  describe('hashPasscode() & verifyPasscode()', () => {
    it('generates salted scrypt hash that verifies correctly', () => {
      const hash1 = hashPasscode('my-passcode-2026')
      const hash2 = hashPasscode('my-passcode-2026')

      assert.ok(hash1.startsWith('scrypt:'))
      // Two hashes of same passcode must differ due to unique salts
      assert.notEqual(hash1, hash2)

      assert.equal(verifyPasscode('my-passcode-2026', hash1), true)
      assert.equal(verifyPasscode('my-passcode-2026', hash2), true)
      assert.equal(verifyPasscode('wrong-passcode', hash1), false)
      assert.equal(verifyPasscode('', hash1), false)
      assert.equal(isLegacyPasscodeHash(hash1), false)
    })

    it('still verifies legacy unsalted SHA-256 hashes, and recognises them', () => {
      const legacySha256 = crypto.createHash('sha256').update('legacy-pass').digest('hex')
      assert.equal(verifyPasscode('legacy-pass', legacySha256), true)
      assert.equal(verifyPasscode('wrong', legacySha256), false)
      assert.equal(isLegacyPasscodeHash(legacySha256), true)
    })

    it('rejects stored values that are neither format', () => {
      assert.equal(verifyPasscode('plain', 'plain'), false)
      assert.equal(verifyPasscode('x', null), false)
    })
  })

  describe('checkIsAuthenticated(req)', () => {
    beforeEach(() => {
      process.env.AUTH_SECRET = 'operator-master-key'
    })

    it('accepts the session cookie, also URL-encoded as the browser sends it', async () => {
      const token = createSessionToken()
      for (const value of [token, encodeURIComponent(token)]) {
        const req = new Request('http://localhost:3000/api/backup', {
          headers: { Cookie: `other_cookie=123; crm_operator_session=${value}; visited=true` },
        })
        assert.equal(await checkIsAuthenticated(req), true)
      }
    })

    it('never accepts the passcode, AUTH_SECRET or a session token as a header', async () => {
      const token = createSessionToken()
      for (const headers of <Record<string, string>[]>[
        { Authorization: 'Bearer operator-master-key' },
        { 'x-api-key': 'operator-master-key' },
        { Authorization: `Bearer ${token}` },
      ]) {
        assert.equal(await checkIsAuthenticated(new Request('http://localhost:3000/api/backup', { headers })), false)
      }
    })

    it('rejects a missing or forged cookie', async () => {
      assert.equal(await checkIsAuthenticated(new Request('http://localhost:3000/api/backup')), false)
      const forged = new Request('http://localhost:3000/api/backup', {
        headers: { Cookie: 'crm_operator_session=operator:1:deadbeef' },
      })
      assert.equal(await checkIsAuthenticated(forged), false)
    })
  })
})

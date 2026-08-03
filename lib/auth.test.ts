import { beforeAll, describe, expect, it } from 'vitest'
import {
  createSessionToken,
  hashPassword,
  verifyPassword,
  verifySessionToken,
} from './auth'

// The session HMAC key derives from ACCESS_PASSWORD_HASH unless SESSION_SECRET
// is set; pin it here so token tests do not depend on ambient env.
beforeAll(() => {
  process.env.SESSION_SECRET = 'test-secret-for-hmac'
})

describe('password hashing', () => {
  it('verifies a correct password round-trip', () => {
    const stored = hashPassword('correct horse battery staple')
    expect(verifyPassword('correct horse battery staple', stored)).toBe(true)
  })

  it('rejects an incorrect password', () => {
    const stored = hashPassword('right')
    expect(verifyPassword('wrong', stored)).toBe(false)
  })

  it('rejects a malformed or empty stored hash', () => {
    expect(verifyPassword('x', 'not-a-hash')).toBe(false)
    expect(verifyPassword('x', '')).toBe(false)
    expect(verifyPassword('x', 'scrypt$$')).toBe(false)
  })

  it('uses a fresh salt each time', () => {
    expect(hashPassword('same')).not.toBe(hashPassword('same'))
  })
})

describe('session token', () => {
  it('signs and verifies a token round-trip', () => {
    const token = createSessionToken('user')
    expect(verifySessionToken(token)?.role).toBe('user')
  })

  it('rejects a token with a tampered body', () => {
    const token = createSessionToken('user')
    const dot = token.indexOf('.')
    const tampered = `${token.slice(0, dot)}x${token.slice(dot)}`
    expect(verifySessionToken(tampered)).toBeNull()
  })

  it('rejects a token with a tampered signature', () => {
    const token = createSessionToken('user')
    const tampered = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`
    expect(verifySessionToken(tampered)).toBeNull()
  })

  it('rejects an expired token', () => {
    const token = createSessionToken('user', 1000, 0) // exp = 1000
    expect(verifySessionToken(token, 2000)).toBeNull()
    expect(verifySessionToken(token, 500)?.role).toBe('user')
  })

  it('rejects junk input', () => {
    expect(verifySessionToken('')).toBeNull()
    expect(verifySessionToken(null)).toBeNull()
    expect(verifySessionToken('no-dot')).toBeNull()
    expect(verifySessionToken('.only-sig')).toBeNull()
  })
})

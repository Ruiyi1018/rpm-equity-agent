import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

/**
 * Access-control primitives: a single shared password and an HMAC-signed
 * session cookie.
 *
 * Only node:crypto — no jose, no bcrypt. The cookie is `{ role, exp }`, not a
 * federated JWT, so a JWT library would be dead weight; scrypt needs no native
 * build step. Nothing here imports Next, so it is unit-testable in isolation.
 *
 * Next 16's `proxy` runs on the Node.js runtime, so these functions work both in
 * the proxy (cookie verification) and in route handlers (password check).
 */

/** Cookie name for the session token. */
export const SESSION_COOKIE = 'rpm_session'

/** Session lifetime before re-login is required. */
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

/** Only one role today; the shape leaves room for an admin role later. */
export type SessionRole = 'user'

const SCRYPT_KEYLEN = 32

/**
 * Hashes a password as `scrypt:<saltHex>:<keyHex>`. Used only by the hashing
 * CLI — the running app verifies, it never hashes.
 *
 * The delimiter is `:` and not `$` on purpose: this value lives in an env var,
 * and .env loaders (Next's included) treat `$name` as variable interpolation,
 * which would silently mangle a `$`-delimited hash. `:` needs no escaping in a
 * .env file, the Vercel env UI, or a shell.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16)
  const key = scryptSync(password, salt, SCRYPT_KEYLEN)
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`
}

/** Constant-time check of a password against a stored scrypt hash. */
export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  const salt = Buffer.from(parts[1], 'hex')
  const expected = Buffer.from(parts[2], 'hex')
  if (salt.length === 0 || expected.length === 0) return false

  let actual: Buffer
  try {
    actual = scryptSync(password, salt, expected.length)
  } catch {
    return false
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

/** Whether a password is configured. When false the site is open (see proxy). */
export function isAuthConfigured(): boolean {
  return Boolean(process.env.ACCESS_PASSWORD_HASH)
}

/**
 * HMAC key for session cookies. Defaults to a value derived from the password
 * hash, so no separate secret need be configured: the hash is server-only,
 * stable across instances (unlike a per-process random), and rotating the
 * password rotates every session. `SESSION_SECRET` overrides it.
 */
function sessionSecret(): string {
  const explicit = process.env.SESSION_SECRET
  if (explicit && explicit.length > 0) return explicit
  const hash = process.env.ACCESS_PASSWORD_HASH ?? ''
  return createHmac('sha256', hash).update('rpm-session-v1').digest('hex')
}

/** Signs a `<body>.<sig>` session token. `now` is injectable for tests. */
export function createSessionToken(
  role: SessionRole = 'user',
  ttlMs: number = SESSION_TTL_MS,
  now: number = Date.now(),
): string {
  const body = Buffer.from(JSON.stringify({ role, exp: now + ttlMs })).toString('base64url')
  const sig = createHmac('sha256', sessionSecret()).update(body).digest('base64url')
  return `${body}.${sig}`
}

/** Verifies signature and expiry. Returns the session, or null if invalid. */
export function verifySessionToken(
  token: string | undefined | null,
  now: number = Date.now(),
): { role: SessionRole } | null {
  if (!token) return null
  const dot = token.indexOf('.')
  if (dot <= 0) return null

  const body = token.slice(0, dot)
  const sig = Buffer.from(token.slice(dot + 1))
  const expected = Buffer.from(createHmac('sha256', sessionSecret()).update(body).digest('base64url'))
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null

  let payload: { role?: unknown; exp?: unknown }
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString())
  } catch {
    return null
  }
  if (typeof payload.exp !== 'number' || payload.exp < now) return null
  if (payload.role !== 'user') return null
  return { role: 'user' }
}

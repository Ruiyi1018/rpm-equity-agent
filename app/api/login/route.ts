import { cookies } from 'next/headers'
import { SESSION_COOKIE, SESSION_TTL_MS, createSessionToken, verifyPassword } from '@/lib/auth'

/**
 * Verifies the shared access password and issues a session cookie. The password
 * itself is never stored or logged — only compared against the scrypt hash in
 * ACCESS_PASSWORD_HASH.
 */
export async function POST(request: Request) {
  const hash = process.env.ACCESS_PASSWORD_HASH
  if (!hash) {
    return Response.json({ error: 'authentication is not configured' }, { status: 500 })
  }

  let password = ''
  try {
    const body = (await request.json()) as { password?: unknown }
    if (typeof body.password === 'string') password = body.password
  } catch {
    return Response.json({ error: 'invalid request' }, { status: 400 })
  }

  if (!verifyPassword(password, hash)) {
    return Response.json({ error: 'incorrect password' }, { status: 401 })
  }

  const store = await cookies()
  store.set(SESSION_COOKIE, createSessionToken('user'), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  })
  return Response.json({ ok: true })
}

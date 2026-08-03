import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { SESSION_COOKIE, isAuthConfigured, verifySessionToken } from '@/lib/auth'

/**
 * Access gate.
 *
 * The site runs on the owner's own API key, so an open deployment lets anyone
 * spend their tokens. A single shared password guards every page and API route;
 * this runs before any of them.
 *
 * Next 16 renamed the `middleware` file convention to `proxy` and it runs on the
 * Node.js runtime — so node:crypto (used by verifySessionToken) is available
 * here. There are no Server Actions in this app, so protecting `/api/*` and
 * pages via the matcher covers every mutation.
 */

/** Reachable without a session: the login flow itself. */
const PUBLIC_PATHS = new Set(['/login', '/api/login', '/api/logout'])

let warned = false

export function proxy(request: NextRequest) {
  // Auth is opt-in. With no password configured the site is open — this keeps
  // local development frictionless. The deploy checklist requires setting it.
  if (!isAuthConfigured()) {
    if (!warned) {
      console.warn(
        '[auth] ACCESS_PASSWORD_HASH is not set — the site is OPEN to anyone. ' +
          'Set it (npx tsx scripts/hash-password.mts "<password>") before deploying.',
      )
      warned = true
    }
    return NextResponse.next()
  }

  const { pathname } = request.nextUrl
  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next()

  const session = verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)
  if (session) return NextResponse.next()

  // Unauthenticated: APIs get a machine-readable 401, pages redirect to login.
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'authentication required' }, { status: 401 })
  }

  const loginUrl = new URL('/login', request.url)
  loginUrl.searchParams.set('next', pathname + request.nextUrl.search)
  return NextResponse.redirect(loginUrl)
}

export const config = {
  // Everything except Next's own static assets and the favicon.
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}

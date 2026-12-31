import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { enhanceCookieOptions } from '@/utils/cookie-domain'
import { getOriginalRequestUrl } from '@/utils/forward-auth-url'
import { getSiteUrl } from '@/utils/site-url'
import { isBrowserNavigation } from '@/utils/request-kind'
import { createSharedRefreshFetch } from '@/utils/supabase/shared-refresh-fetch'
import {
  decideForwardAuthAccess,
  logSupagateAuditEvent,
} from '@/lib/supagate/policy'
import { NextResponse, type NextRequest } from 'next/server'

// Module scope: simultaneous requests must share the same renewals.
const sharedRefreshFetch = createSharedRefreshFetch()

/**
 * Traefik forward-auth endpoint.
 *
 * Response contract (see docs/restricted-access-denial-ux.md):
 * - Allowed request           → 200 with X-User-* identity headers.
 * - Unauthenticated navigation → 302 redirect to /login?next=<original url>.
 * - Unauthenticated API request → 401 JSON with reason: sign_in_required.
 * - Supabase rate limited or down → 503 JSON; the session cookies are kept.
 * - Authenticated but denied:
 *     - Browser navigation     → 302 redirect to /access-denied (friendly page).
 *     - API / non-browser      → 403 JSON { authenticated, authorized, reason }.
 *
 * "Browser navigation" is determined by isBrowserNavigation() — Sec-Fetch
 * metadata, Accept, and an explicit `X-Supagate-Client: api` opt-in. The
 * access-denied query string is a hint only; that page re-derives the member,
 * app, and reason server-side and never trusts these params for any decision.
 */
export async function GET(request: NextRequest) {
  const pendingCookies: Array<{ name: string; value: string; options: CookieOptions }> = []
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookies) => { pendingCookies.push(...cookies) },
      },
      global: { fetch: sharedRefreshFetch },
    }
  )
  function respond(response: NextResponse) {
    response.headers.set('Cache-Control', 'private, no-store')
    for (const { name, value, options } of pendingCookies) {
      response.cookies.set(name, value, enhanceCookieOptions(options))
    }
    return response
  }
  const navigation = isBrowserNavigation(request)
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error && (isAuthRetryableFetchError(error) || error.status === 429 || (error.status ?? 0) >= 500)) {
    // supabase-js clears the session on a 429. The session may still be good, so
    // keep the browser's cookies. A completed renewal has values and is sent.
    if (!pendingCookies.some(({ value }) => value)) pendingCookies.length = 0
    return respond(NextResponse.json({ reason: 'auth_unavailable' }, { status: 503 }))
  }

  if (user) {
    const decision = await decideForwardAuthAccess(request, user)

    if (!decision.allowed) {
      await logSupagateAuditEvent({
        eventType: 'access.denied',
        actorUserId: decision.member.user_id,
        appId: decision.app?.id ?? null,
        host: decision.host,
        message: `Denied access: ${decision.reason}.`,
        metadata: {
          reason: decision.reason,
          email: decision.member.email,
        },
      })

      if (navigation) {
        const deniedUrl = new URL('/access-denied', getSiteUrl(request))
        deniedUrl.searchParams.set('reason', decision.reason)
        if (decision.app?.id) {
          deniedUrl.searchParams.set('app', decision.app.id)
        }

        return respond(NextResponse.redirect(deniedUrl, { status: 302 }))
      }

      return respond(NextResponse.json(
        { authenticated: true, authorized: false, reason: decision.reason },
        { status: decision.status }
      ))
    }

    return respond(NextResponse.json(
      { authenticated: true, authorized: true, userId: user.id },
      {
        status: 200,
        headers: {
          'X-User-Id': user.id,
          'X-User-Email': decision.member.email,
          'X-Supagate-Role': decision.member.role,
        },
      }
    ))
  }

  if (!navigation) {
    return respond(NextResponse.json(
      { authenticated: false, authorized: false, reason: 'sign_in_required' },
      { status: 401 }
    ))
  }

  const loginUrl = new URL('/login', getSiteUrl(request))
  loginUrl.searchParams.set('next', getOriginalRequestUrl(request))

  return respond(NextResponse.redirect(loginUrl, { status: 302 }))
}

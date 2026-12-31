/**
 * How long a successful renewal is reused. Requests already on their way with
 * the old cookie arrive after the renewal finishes and should not start another.
 */
const REUSE_MS = 10_000

type RefreshResult = { status: number; headers: Array<[string, string]>; body: string }

/**
 * Wraps fetch so simultaneous renewals of the same Supabase session share one
 * request. A page that loads dozens of files with an expired session would
 * otherwise renew once per file and hit Supabase's rate limit.
 *
 * Results are keyed by the exact refresh token, so a caller only ever receives
 * a session it could have renewed itself. Failures are shared with requests
 * already waiting but never kept. Every other request passes straight through.
 */
export function createSharedRefreshFetch(
  baseFetch: typeof fetch = (input, init) => fetch(input, init),
  reuseMs = REUSE_MS
): typeof fetch {
  const renewals = new Map<string, Promise<RefreshResult>>()

  return async (input, init) => {
    const refreshToken = getRefreshToken(input, init)
    if (!refreshToken) return baseFetch(input, init)

    let renewal = renewals.get(refreshToken)
    if (!renewal) {
      renewal = readResult(baseFetch(input, init))
      renewals.set(refreshToken, renewal)
      const forget = () => { renewals.delete(refreshToken) }
      renewal.then(({ status }) => {
        if (status < 200 || status >= 300) return forget()
        setTimeout(forget, reuseMs).unref?.()
      }, forget)
    }

    const { status, headers, body } = await renewal
    return new Response(body, { status, headers })
  }
}

async function readResult(pending: Promise<Response>): Promise<RefreshResult> {
  const response = await pending
  const body = await response.text()
  const headers = [...response.headers].filter(
    // The body is already decoded, so these no longer describe it.
    ([name]) => name !== 'content-encoding' && name !== 'content-length'
  )
  return { status: response.status, headers, body }
}

function getRefreshToken(
  input: Parameters<typeof fetch>[0],
  init: Parameters<typeof fetch>[1]
): string | null {
  if (init?.method !== 'POST' || typeof init.body !== 'string') return null

  const url = new URL(input instanceof Request ? input.url : input)
  if (!url.pathname.endsWith('/auth/v1/token')) return null
  if (url.searchParams.get('grant_type') !== 'refresh_token') return null

  try {
    const token = JSON.parse(init.body).refresh_token
    return typeof token === 'string' && token ? token : null
  } catch {
    return null
  }
}

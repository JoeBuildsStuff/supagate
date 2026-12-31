import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSharedRefreshFetch } from '../src/utils/supabase/shared-refresh-fetch.ts'

const URL_REFRESH = 'https://x.supabase.co/auth/v1/token?grant_type=refresh_token'
const refresh = (f, token) =>
  f(URL_REFRESH, { method: 'POST', body: JSON.stringify({ refresh_token: token }) })

function fakeSupabase(reply = (token) => Response.json({ renewed: token })) {
  const calls = []
  const f = async (_url, init) => {
    const token = JSON.parse(init.body).refresh_token
    calls.push(token)
    await new Promise((resolve) => setTimeout(resolve, 10))
    return reply(token)
  }
  return { calls, fetch: f }
}

test('simultaneous renewals share one request and never cross users', async () => {
  const supabase = fakeSupabase()
  const shared = createSharedRefreshFetch(supabase.fetch, 50)
  const tokens = Array.from({ length: 100 }, (_, i) => (i % 2 ? 'alice' : 'bob'))
  const results = await Promise.all(
    tokens.map(async (token) => (await refresh(shared, token)).json())
  )
  assert.deepEqual(results.map((r) => r.renewed), tokens)
  assert.deepEqual(supabase.calls.toSorted(), ['alice', 'bob'])
})

test('a late request reuses the renewal, then it is forgotten', async () => {
  const supabase = fakeSupabase()
  const shared = createSharedRefreshFetch(supabase.fetch, 50)
  await refresh(shared, 'alice')
  await refresh(shared, 'alice')
  assert.equal(supabase.calls.length, 1)
  await new Promise((resolve) => setTimeout(resolve, 100))
  await refresh(shared, 'alice')
  assert.equal(supabase.calls.length, 2)
})

test('failures are not kept', async () => {
  let status = 429
  const supabase = fakeSupabase(() => Response.json({}, { status }))
  const shared = createSharedRefreshFetch(supabase.fetch, 50)
  assert.equal((await refresh(shared, 'alice')).status, 429)
  status = 200
  assert.equal((await refresh(shared, 'alice')).status, 200)

  let fail = true
  const flaky = createSharedRefreshFetch(async () => {
    if (fail) throw new TypeError('network')
    return Response.json({})
  }, 50)
  await assert.rejects(refresh(flaky, 'alice'), /network/)
  fail = false
  assert.equal((await refresh(flaky, 'alice')).status, 200)
})

test('other requests are not shared', async () => {
  let calls = 0
  const shared = createSharedRefreshFetch(async () => { calls++; return Response.json({}) })
  await Promise.all([
    shared('https://x.supabase.co/auth/v1/user', { method: 'GET' }),
    shared('https://x.supabase.co/auth/v1/user', { method: 'GET' }),
  ])
  assert.equal(calls, 2)
})

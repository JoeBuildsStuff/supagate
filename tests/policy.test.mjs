import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Substitute only the server boundary. Exercise the actual policy and redirects.
let member
let app
let grant
const user = { id: 'u1', email: 'first@example.org', email_confirmed_at: '2026-06-01' }
const db = {
  from(table) {
    const filters = {}
    return {
      select() { return this },
      eq(column, value) { filters[column] = value; return this },
      maybeSingle() {
        if (table === 'members') return { data: member }
        assert.equal(table, 'apps')
        return { data: app.host === filters.host && app.enabled === filters.enabled ? app : null }
      },
    }
  },
  async rpc(name, args) {
    assert.equal(name, 'can_open')
    assert.deepEqual(args, { p_user: user.id, p_app: app.id })
    return { data: grant }
  },
}
globalThis.testSupagate = db
registerHooks({
  resolve(specifier, context, resolve) {
    const mocks = {
      'server-only': '',
      '@/lib/supagate/admin-client': 'export const supagateSchema = () => globalThis.testSupagate',
    }
    if (Object.hasOwn(mocks, specifier)) {
      return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(mocks[specifier]) }
    }
    if (specifier.startsWith('@/')) {
      return { shortCircuit: true, url: new URL('../src/' + specifier.slice(2) + '.ts', import.meta.url).href }
    }
    return resolve(specifier, context)
  },
})
const { assertCurrentUserIsAdmin, decideForwardAuthAccess, ensureSupagateMember, isActiveAdmin } = await import('../src/lib/supagate/policy.ts')
const { sanitizeRedirectTarget, appendNextParam } = await import('../src/utils/safe-redirect.ts')

function decide(host) {
  return decideForwardAuthAccess({ headers: new Headers(host ? { 'x-forwarded-host': host } : {}) }, user)
}

test.beforeEach(() => {
  member = { user_id: user.id, email: user.email, role: 'member', status: 'active' }
  app = { id: 'app1', host: 'photos.example.org', enabled: true, access_mode: 'restricted' }
  grant = false
})

test('missing, unknown and disabled hosts fail closed', async () => {
  assert.equal((await decide()).reason, 'missing_host')
  assert.equal((await decide('other.example.org')).reason, 'unknown_host')
  app.enabled = false
  grant = true
  assert.equal((await decide(app.host)).reason, 'unknown_host')
})

test('disabled members cannot open universal apps or use grants', async () => {
  member.status = 'disabled'
  grant = true
  assert.equal((await decide(app.host)).reason, 'disabled_member')
  app.access_mode = 'universal'
  assert.equal((await decide(app.host)).reason, 'disabled_member')
})

test('restricted hosts require a current grant, including for admins', async () => {
  member.role = 'admin'
  assert.equal((await decide(app.host)).reason, 'restricted_app')
  grant = true
  assert.equal((await decide('PHOTOS.EXAMPLE.ORG, proxy.local')).allowed, true)
  grant = false
  assert.equal((await decide(app.host)).allowed, false)
})

test('the bootstrap list does not undo an existing demotion', async () => {
  process.env.SUPAGATE_ADMIN_EMAILS = user.email
  assert.equal((await ensureSupagateMember(user)).role, 'member')
})

test('sign-in retry keeps the original app and rejects unsafe destinations', () => {
  process.env.NEXT_PUBLIC_SITE_URL = 'https://auth.example.org'
  const target = 'https://photos.example.org/view?item=one&size=full'
  const retry = new URL(appendNextParam('/login', target), process.env.NEXT_PUBLIC_SITE_URL)
  assert.equal(sanitizeRedirectTarget(retry.searchParams.get('next')), target)
  for (const invalid of ['//elsewhere.test', '/\\elsewhere.test', 'https://elsewhere.test', 'http://photos.example.org', 'https://user@photos.example.org']) {
    assert.equal(sanitizeRedirectTarget(invalid), '/workspace')
  }
})

test('only active admins get admin navigation and server access', async () => {
  for (const role of ['admin', 'member']) {
    for (const status of ['active', 'disabled']) {
      member.role = role
      member.status = status
      const allowed = role === 'admin' && status === 'active'
      assert.equal(isActiveAdmin(member), allowed)
      if (allowed) assert.equal(await assertCurrentUserIsAdmin(user), member)
      else await assert.rejects(assertCurrentUserIsAdmin(user), /active admin/)
    }
  }
})

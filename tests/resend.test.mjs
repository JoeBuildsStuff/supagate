import { test } from 'node:test'
import assert from 'node:assert/strict'
import { requestAnotherEmail } from '../src/utils/resend-email.ts'

const email = 'member@example.org'
const callback = 'https://auth.example.org/auth/callback'

test('resend asks the provider for a new email without creating an account', async () => {
  const result = await requestAnotherEmail({
    async signInWithOtp(payload) {
      assert.deepEqual(payload, { email, options: { shouldCreateUser: false, emailRedirectTo: callback } })
      return { error: null }
    },
  }, email, callback)
  assert.equal(result.sent, true)
  assert.equal(result.cooldown, 60)
})

test('provider rate limits start a cooldown and other errors allow retry', async () => {
  for (const error of [{ status: 429 }, { code: 'over_email_send_rate_limit' }, { status: 500 }]) {
    const result = await requestAnotherEmail({
      signInWithOtp: async () => ({ error }),
    }, email, callback)
    assert.equal(result.sent, false)
    assert.equal(result.cooldown, error.status === 500 ? 0 : 60)
  }
})

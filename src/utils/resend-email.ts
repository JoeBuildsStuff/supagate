import type { SupabaseClient } from '@supabase/supabase-js'

export async function requestAnotherEmail(
  auth: Pick<SupabaseClient['auth'], 'signInWithOtp'>,
  email: string,
  callback: string
) {
  const { error } = await auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: callback },
  })
  if (error) {
    if (error.code === 'over_request_rate_limit' || error.status === 429 || error.code === 'over_email_send_rate_limit') {
      return { sent: false, message: 'Too many attempts. Wait before requesting another email.', cooldown: 60 }
    }
    return { sent: false, message: 'Unable to send the email. Please try again.', cooldown: 0 }
  }
  return { sent: true, message: 'Email sent. Check your inbox for the latest message.', cooldown: 60 }
}

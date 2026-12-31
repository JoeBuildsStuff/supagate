'use server'

import { requestAnotherEmail } from '@/utils/resend-email'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'

import { createClient } from '@/utils/supabase/server'
import { clearSupabaseAuthCookies } from '@/utils/supabase/cookie-clear.server'
import { setPostAuthRedirect } from '@/utils/post-auth-redirect.server'
import {
  appendNextParam,
  buildAuthCallbackUrl,
  sanitizeRedirectTarget,
} from '@/utils/safe-redirect'
import { ensureCurrentSupagateMember } from '@/lib/supagate/policy'

// Update schema to only include email
const authSchema = z.object({
  email: z.string().email(),
})

// Add a schema for email and password
const authWithPasswordSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, { message: "Password is required" }),
})

// Replace login and signup with a single magic link function
export async function signInWithMagicLink(formData: FormData) {
  'use server'
  
  const supabase = await createClient()
  const next = formData.get('next') as string | null

  // Parse and validate the email
  const result = authSchema.safeParse({
    email: formData.get('email'),
  })

  if (!result.success) {
    redirect(appendNextParam('/login?error=validation&message=Invalid email format.', next))
  }

  await setPostAuthRedirect(next)

  const { error } = await supabase.auth.signInWithOtp({
    email: result.data.email,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: buildAuthCallbackUrl(),
    },
  })

  if (error) {
    if (error.code === 'over_email_send_rate_limit' && error.message) {
      redirect(appendNextParam(`/login?error=rate_limit&message=${encodeURIComponent(error.message)}&email=${encodeURIComponent(result.data.email)}`, next))
    }
    redirect(appendNextParam('/error?source=auth', next))
  }

  revalidatePath('/', 'layout')
  redirect(appendNextParam(`/verify-email?email=${encodeURIComponent(result.data.email)}`, next))
}

export async function signInWithGoogle(formData: FormData) {
  'use server'

  const supabase = await createClient()
  const next = formData.get('next') as string | null

  await setPostAuthRedirect(next)
  
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: buildAuthCallbackUrl(),
    }
  })

  if (error) {
    redirect(appendNextParam('/error?source=auth', next))
  }

  if (data.url) {
    redirect(data.url)
  }

  revalidatePath('/', 'layout')
}

export async function signInWithGithub(formData: FormData) {
  'use server'
  
  const supabase = await createClient()
  const next = formData.get('next') as string | null

  await setPostAuthRedirect(next)
  
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'github',
    options: {
      redirectTo: buildAuthCallbackUrl(),
    }
  })

  if (error) {
    redirect(appendNextParam('/error?source=auth', next))
  }

  if (data.url) {
    redirect(data.url)
  }

  revalidatePath('/', 'layout')
}

export async function resendEmail(_previous: { message: string; cooldown: number }, formData: FormData) {
  const parsed = authSchema.safeParse({ email: formData.get('email') })
  if (!parsed.success) return { message: 'Enter a valid email on the sign-in page.', cooldown: 0 }

  const supabase = await createClient()
  const result = await requestAnotherEmail(supabase.auth, parsed.data.email, buildAuthCallbackUrl())
  if (result.sent) await setPostAuthRedirect(String(formData.get('next') ?? ''))
  return { message: result.message, cooldown: result.cooldown }
}

export async function signInWithOTP(formData: FormData) {
  'use server'
  
  const supabase = await createClient()
  const next = formData.get('next') as string | null

  const result = authSchema.safeParse({
    email: formData.get('email'),
  })

  if (!result.success) {
    redirect(appendNextParam('/login?error=validation&message=Invalid email format.', next))
  }

  const { error } = await supabase.auth.signInWithOtp({
    email: result.data.email,
    options: {
      shouldCreateUser: true,
    },
  })

  if (error) {
    if (error.code === 'over_email_send_rate_limit' && error.message) {
      redirect(appendNextParam(`/login?error=rate_limit&message=${encodeURIComponent(error.message)}&email=${encodeURIComponent(result.data.email)}`, next))
    }
    redirect(appendNextParam('/error?source=auth', next))
  }

  await setPostAuthRedirect(next)
  revalidatePath('/', 'layout')
  redirect(appendNextParam(`/verify-otp?email=${encodeURIComponent(result.data.email)}`, next))
}

export async function signInWithPassword(formData: FormData) {
  'use server'

  const supabase = await createClient()

  const result = authWithPasswordSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  })
  const next = formData.get('next') as string | null;

  if (!result.success) {
    // Construct a more user-friendly error message
    const errorMessages = result.error.issues.map(e => e.message).join(', ')
    let redirectUrl = `/login/password?error=validation&message=${encodeURIComponent(errorMessages)}`;
    if (next) {
      redirectUrl += `&next=${encodeURIComponent(next)}`;
    }
    redirect(redirectUrl);
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: result.data.email,
    password: result.data.password,
  })
  if (error) {
    let redirectUrl = `/login/password?error=auth&message=${encodeURIComponent(error.message)}&email=${encodeURIComponent(result.data.email)}`;
    if (next) {
      redirectUrl += `&next=${encodeURIComponent(next)}`;
    }
    redirect(redirectUrl);
  }

  await ensureCurrentSupagateMember(() => supabase.auth.getUser())
  revalidatePath('/', 'layout')
  redirect(sanitizeRedirectTarget(next))
}

export async function signUpWithPassword(formData: FormData) {
  'use server'

  const supabase = await createClient()

  const result = authWithPasswordSchema.safeParse({
    email: formData.get('email'),
    password: formData.get('password'),
  })

  if (!result.success) {
    const errorMessages = result.error.issues.map(e => e.message).join(', ')
    redirect(`/signup/password?error=validation&message=${encodeURIComponent(errorMessages)}`)
  }

  const { error } = await supabase.auth.signUp({
    email: result.data.email,
    password: result.data.password,
    options: {
      emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback`,
    }
  })

  if (error) {
    redirect(`/signup/password?error=auth&message=${encodeURIComponent(error.message)}&email=${encodeURIComponent(result.data.email)}`)
  }

  revalidatePath('/', 'layout')
  // Redirect to a page that informs the user to check their email for verification
  redirect(`/verify-email?email=${result.data.email}&type=signup`)
}

export async function requestPasswordReset(formData: FormData) {
  'use server'

  const supabase = await createClient()

  const result = authSchema.safeParse({
    email: formData.get('email'),
  })

  if (!result.success) {
    redirect(`/login/password/reset?error=validation&message=Invalid email format.&email=${encodeURIComponent(formData.get('email') as string || '')}`)
  }

  const { error } = await supabase.auth.resetPasswordForEmail(result.data.email, {
    redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback?next=/update-password`, // We'll create /update-password page next
  })

  if (error) {
    // It's good practice to not confirm if an email address is registered or not during password reset for security.
    // However, Supabase might return specific errors we can handle, like rate limits.
    if (error.code === 'over_email_send_rate_limit' && error.message) {
      redirect(`/login/password/reset?error=rate_limit&message=${encodeURIComponent(error.message)}&email=${encodeURIComponent(result.data.email)}`)
    }
    // To avoid user enumeration, we might want to show the same success message even if the email doesn't exist.
    // For now, we'll redirect to the verify-email page as if successful.
    // redirect(`/login/password/reset?error=auth&message=${encodeURIComponent(error.message)}&email=${encodeURIComponent(result.data.email)}`)
  }

  // Redirect to a page informing the user to check their email for the password reset link.
  redirect(`/update-password/check-email?email=${encodeURIComponent(result.data.email)}`)
}

const updatePasswordSchema = z.object({
  password: z.string().min(6, { message: "Password must be at least 6 characters long" }),
  confirmPassword: z.string(),
}).refine(data => data.password === data.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"], // path of error
});

export async function updateUserPassword(formData: FormData) {
  'use server'

  const supabase = await createClient()

  const result = updatePasswordSchema.safeParse({
    password: formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  })

  if (!result.success) {
    const errorMessages = result.error.issues.map(e => e.message).join(', ')
    // It's important to redirect back to the update-password page with the error
    redirect(`/update-password?error=validation_error&message=${encodeURIComponent(errorMessages)}`)
  }

  const { error } = await supabase.auth.updateUser({
    password: result.data.password,
  })

  if (error) {
    redirect(`/update-password?error=update_error&message=${encodeURIComponent(error.message)}`)
  }

  // Password updated successfully, redirect to login or home page
  // It might be good to revalidate path if user details are displayed somewhere that might change upon password update, though less common.
  // revalidatePath('/', 'layout') 
  redirect('/login/password?message=Password updated successfully. Please sign in.')
}

export async function signOut() {
  'use server'

  const supabase = await createClient()
  await supabase.auth.signOut({ scope: 'global' })

  await clearSupabaseAuthCookies()
  revalidatePath('/', 'layout')
  redirect('/login')
}

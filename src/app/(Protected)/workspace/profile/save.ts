'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/utils/supabase/server'

export async function savePreferences(_previous: string, form: FormData) {
  const name = String(form.get('name') ?? '').trim()
  if (name.length > 80) return 'Use 80 characters or fewer for your name.'

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return 'Please sign in again to save your settings.'
  const { error } = await supabase.auth.updateUser({
    data: {
      full_name: name,
      show_hosts: form.has('hosts'),
      show_decisions: form.has('decisions'),
    },
  })
  if (error) return 'Could not save your settings. Please try again.'
  revalidatePath('/workspace', 'layout')
  return 'Settings saved.'
}

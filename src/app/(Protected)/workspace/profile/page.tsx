import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { Preferences } from './preferences'

export default async function ProfilePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const meta = user.user_metadata

  return (
    <main className="mx-auto w-full max-w-lg space-y-6 px-4 py-10">
      <Link className="text-sm underline" href="/workspace">My apps</Link>
      <h1 className="text-2xl font-semibold">Settings</h1>
      <div>
        <p className="text-sm text-muted-foreground">Signed in as</p>
        <p className="break-all">{user.email}</p>
      </div>
      <Preferences name={typeof meta.full_name === 'string' ? meta.full_name : ''}
        hosts={meta.show_hosts !== false} decisions={meta.show_decisions !== false} />
    </main>
  )
}

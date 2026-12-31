import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowUpRight, Settings, Shield } from 'lucide-react'

import { createClient } from '@/utils/supabase/server'
import { ensureSupagateMember } from '@/lib/supagate/policy'
import { isSupagateAdminConfigured, supagateSchema } from '@/lib/supagate/admin-client'
import { cancelSupagateAccessRequest } from '@/lib/supagate/access-request-actions'
import type { SupagateApp } from '@/lib/supagate/types'
import { Button } from '@/components/ui/button'

export default async function WorkspacePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  if (!isSupagateAdminConfigured()) redirect('/workspace/profile')
  const member = await ensureSupagateMember(user)
  if (member.status !== 'active') redirect('/access-denied?reason=disabled_member')

  const db = supagateSchema()
  const prefs = user.user_metadata
  const [apps, requests] = await Promise.all([
    db.rpc('workspace_apps', { p_user: member.user_id }),
    db.from('access_requests')
      .select('id, status, apps!inner(name, enabled)')
      .eq('user_id', member.user_id)
      .eq('apps.enabled', true)
      .in('status', prefs.show_decisions === false ? ['pending'] : ['pending', 'approved', 'denied'])
      .order('created_at', { ascending: false }),
  ])
  if (apps.error) throw apps.error
  if (requests.error) throw requests.error
  const rows = (requests.data ?? []) as unknown as {
    id: string
    status: string
    apps: { name: string }
  }[]
  const pending = rows.filter(row => row.status === 'pending')
  const decisions = rows.filter(row => row.status !== 'pending').slice(0, 3)
  const available = apps.data as SupagateApp[]

  return (
    <main className="mx-auto w-full max-w-3xl space-y-9 px-4 py-10">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">My apps</h1>
        <nav className="flex gap-4 text-sm">
          {member.role === 'admin' && <Link className="flex items-center gap-1 hover:underline" href="/workspace/admin"><Shield size={16} /> Admin</Link>}
          <Link className="flex items-center gap-1 hover:underline" href="/workspace/profile"><Settings size={16} /> Settings</Link>
        </nav>
      </header>
      <ul className="divide-y border-y">
        {available.map(app => (
          <li key={app.id}>
            <a href={`https://${app.host}`} className="flex items-center justify-between gap-3 px-2 py-4 hover:bg-muted">
              <div className="min-w-0">
                <span className="font-medium">{app.name}</span>
                {prefs.show_hosts !== false && <p className="break-all text-sm text-muted-foreground">{app.host}</p>}
              </div>
              <ArrowUpRight size={18} aria-hidden />
            </a>
          </li>
        ))}
        {!available.length && <li className="py-5">You have no available apps yet.</li>}
      </ul>
      {pending.length > 0 && <section>
        <h2 className="mb-2 text-lg font-semibold">Pending requests</h2>
        {pending.map(row => (
          <form key={row.id} action={cancelSupagateAccessRequest} className="flex items-center justify-between border-b py-3">
            {row.apps.name}
            <input name="id" type="hidden" value={row.id} />
            <Button variant="outline" size="sm">Cancel request</Button>
          </form>
        ))}
      </section>}
      {decisions.length > 0 && <section>
        <h2 className="mb-2 text-lg font-semibold">Recent decisions</h2>
        {decisions.map(row => (
          <p key={row.id} className="flex justify-between border-b py-3">
            {row.apps.name}<span className="capitalize text-muted-foreground">{row.status}</span>
          </p>
        ))}
      </section>}
    </main>
  )
}

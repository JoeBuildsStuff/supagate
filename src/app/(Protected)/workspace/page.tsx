import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Shield } from 'lucide-react'
import { AppLauncher } from './app-launcher'

import { createClient } from '@/utils/supabase/server'
import { ensureSupagateMember } from '@/lib/supagate/policy'
import { isSupagateAdminConfigured, supagateSchema } from '@/lib/supagate/admin-client'
import { cancelSupagateAccessRequest } from '@/lib/supagate/access-request-actions'
import type { SupagateApp } from '@/lib/supagate/types'
import { Button } from '@/components/ui/button'

export default async function WorkspacePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  if (!isSupagateAdminConfigured()) redirect('/workspace/profile')
  const member = await ensureSupagateMember(user)
  if (member.status !== 'active') redirect('/access-denied?reason=disabled_member')

  const db = supagateSchema()
  const prefs = user.user_metadata
  const [apps, requests] = await Promise.all([
    db.rpc('workspace_apps', { p_user: member.user_id }),
    db
      .from('access_requests')
      .select('id, status, apps!inner(name, enabled)')
      .eq('user_id', member.user_id)
      .eq('apps.enabled', true)
      .in(
        'status',
        prefs.show_decisions === false ? ['pending'] : ['pending', 'approved', 'denied'],
      )
      .order('created_at', { ascending: false }),
  ])
  if (apps.error) throw apps.error
  if (requests.error) throw requests.error
  const rows = (requests.data ?? []) as unknown as {
    id: string
    status: string
    apps: { name: string }
  }[]
  const pending = rows.filter((row) => row.status === 'pending')
  const decisions = rows.filter((row) => row.status !== 'pending').slice(0, 3)
  const available = (apps.data as SupagateApp[]).map(({ id, name, host }) => ({ id, name, host }))

  return (
    <main className="mx-auto w-full max-w-6xl px-2 pt-6 pb-16 sm:px-4 sm:pt-10">
      <h1 className="sr-only">My apps</h1>
      <AppLauncher
        key={member.user_id}
        memberId={member.user_id}
        apps={available}
        showHosts={prefs.show_hosts !== false}
      />
      {pending.length > 0 && (
        <section>
          <h2 className="mt-8 mb-3 text-sm font-medium text-muted-foreground">Pending requests</h2>
          {pending.map((row) => (
            <form
              key={row.id}
              action={cancelSupagateAccessRequest}
              className="flex items-center justify-between gap-4 border-b py-3 text-sm"
            >
              {row.apps.name}
              <input name="id" type="hidden" value={row.id} />
              <Button variant="outline" size="sm">
                Cancel request
              </Button>
            </form>
          ))}
        </section>
      )}
      {decisions.length > 0 && (
        <section>
          <h2 className="mt-8 mb-3 text-sm font-medium text-muted-foreground">Recent decisions</h2>
          {decisions.map((row) => (
            <p key={row.id} className="flex justify-between gap-4 border-b py-3 text-sm">
              {row.apps.name}
              <span className="capitalize text-muted-foreground">{row.status}</span>
            </p>
          ))}
        </section>
      )}
      {member.role === 'admin' && (
        <Link
          className="mt-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
          href="/workspace/admin"
        >
          <Shield size={16} /> Admin
        </Link>
      )}
    </main>
  )
}

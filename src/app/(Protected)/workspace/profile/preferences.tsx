'use client'

import { useActionState, useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { savePreferences } from './save'

export function Preferences({ name, hosts, decisions }: {
  name: string
  hosts: boolean
  decisions: boolean
}) {
  const [message, save, pending] = useActionState(savePreferences, '')
  const { theme, setTheme } = useTheme()
  // Keep edits on failed submissions, even when React resets the form.
  const [displayName, setDisplayName] = useState(name)
  const [showHosts, setShowHosts] = useState(hosts)
  const [showDecisions, setShowDecisions] = useState(decisions)
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  return (
    <div className="space-y-6">
      <form action={save} className="space-y-5">
        <label className="block space-y-2">
          <span>Display name</span>
          <Input name="name" value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={80} />
        </label>
        <label className="flex items-center gap-3">
          <input type="checkbox" name="hosts" checked={showHosts} onChange={e => setShowHosts(e.target.checked)} />
          Show app addresses
        </label>
        <label className="flex items-center gap-3">
          <input type="checkbox" name="decisions" checked={showDecisions} onChange={e => setShowDecisions(e.target.checked)} />
          Show recent access decisions in my workspace
        </label>
        <div className="flex items-center gap-3">
          <Button disabled={pending}>{pending ? 'Saving…' : 'Save settings'}</Button>
          <p role="status" className="text-sm">{pending ? '' : message}</p>
        </div>
      </form>
      <label className="flex items-center justify-between border-t pt-5">
        Theme on this device
        <select className="rounded-md border bg-background p-2" disabled={!mounted}
          value={mounted ? theme : 'system'} onChange={e => setTheme(e.target.value)}>
          <option value="system">System</option>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </select>
      </label>
    </div>
  )
}

'use client'

import { useActionState, useEffect, useState } from 'react'
import { resendEmail } from '@/actions/auth'
import { Button } from '@/components/ui/button'

export function ResendCode({ email, next, link = false }: {
  email: string
  next: string | null
  link?: boolean
}) {
  const [result, action, pending] = useActionState(resendEmail, { message: '', cooldown: 60 })
  const [seconds, setSeconds] = useState(60)

  useEffect(() => {
    setSeconds(result.cooldown)
    if (!result.cooldown) return
    const until = Date.now() + result.cooldown * 1000
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000))
      setSeconds(remaining)
      if (!remaining) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [result])

  return (
    <form action={action} className="space-y-2 text-center">
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="next" value={next ?? ''} />
      <Button type="submit" variant="outline" className="w-full" disabled={pending || seconds > 0}>
        {pending ? 'Sending…' : link ? 'Resend verification link' : 'Resend code'}
        {seconds > 0 && !pending && ` in ${seconds}s`}
      </Button>
      <p role="status" className="text-sm text-muted-foreground">{result.message}</p>
    </form>
  )
}

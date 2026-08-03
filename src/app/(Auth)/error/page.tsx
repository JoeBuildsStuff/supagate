import Link from 'next/link'
import {
  AlertCircle,
  Clock,
  KeyRound,
  Link2Off,
  ShieldAlert,
} from 'lucide-react'

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { appendNextParam } from '@/utils/safe-redirect'

type ErrorSource =
  | 'rate_limit'
  | 'code_exchange'
  | 'otp_verify'
  | 'unknown_callback'
  | 'auth'
  | 'generic'

const KNOWN_SOURCES = new Set<ErrorSource>([
  'rate_limit',
  'code_exchange',
  'otp_verify',
  'unknown_callback',
  'auth',
  'generic',
])

type ErrorCopy = {
  icon: typeof Clock
  title: string
  summary: string
  steps: string[]
  primaryLabel: string
}

function parseSource(value: string | undefined): ErrorSource {
  if (value && KNOWN_SOURCES.has(value as ErrorSource)) {
    return value as ErrorSource
  }
  return 'generic'
}

function getErrorCopy(source: ErrorSource): ErrorCopy {
  switch (source) {
    case 'rate_limit':
      return {
        icon: Clock,
        title: 'Too many sign-in attempts',
        summary:
          'Sign-in was temporarily blocked to protect the account. This usually happens after tapping a magic link or requesting codes several times in a row.',
        steps: [
          'Wait about 10–15 minutes before trying again.',
          'Use only the newest email link or code — older ones may already be expired.',
          'Do not keep refreshing or reopening old emails while waiting.',
        ],
        primaryLabel: 'Back to sign in',
      }
    case 'code_exchange':
      return {
        icon: Link2Off,
        title: 'This sign-in link did not work',
        summary:
          'The email link could not finish signing you in. It may have expired, already been used, or hit a temporary limit.',
        steps: [
          'Request a fresh magic link or OTP from the sign-in page.',
          'Open the newest email only, and wait a moment between attempts.',
          'If you were trying to open an app, start from that app URL again after signing in.',
        ],
        primaryLabel: 'Request a new sign-in link',
      }
    case 'otp_verify':
      return {
        icon: KeyRound,
        title: 'That code could not be verified',
        summary:
          'The one-time code was invalid, expired, or blocked by a temporary rate limit.',
        steps: [
          'Go back to sign in and request a new code.',
          'Enter the newest 6-digit code within a few minutes.',
          'Avoid requesting multiple codes back-to-back.',
        ],
        primaryLabel: 'Try a new code',
      }
    case 'unknown_callback':
      return {
        icon: ShieldAlert,
        title: 'Incomplete sign-in response',
        summary:
          'Supagate received an authentication callback without the expected login details.',
        steps: [
          'Start again from the sign-in page.',
          'If you clicked an email link, use the newest one.',
          'If this keeps happening, ask an admin to check Supabase Auth redirect URLs.',
        ],
        primaryLabel: 'Back to sign in',
      }
    case 'auth':
      return {
        icon: AlertCircle,
        title: 'Sign-in could not be completed',
        summary: 'Something went wrong while starting or finishing authentication.',
        steps: [
          'Try signing in again in a minute.',
          'Prefer a fresh OTP or magic link over retrying an old one.',
        ],
        primaryLabel: 'Back to sign in',
      }
    default:
      return {
        icon: AlertCircle,
        title: 'Something went wrong',
        summary: 'An unexpected authentication error occurred.',
        steps: [
          'Return to sign in and try once more.',
          'If you keep seeing this page, wait a few minutes and use a fresh login email.',
        ],
        primaryLabel: 'Back to sign in',
      }
  }
}

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const source = parseSource(
    typeof params.source === 'string' ? params.source : undefined
  )
  const next = typeof params.next === 'string' ? params.next : null
  const message =
    typeof params.message === 'string'
      ? decodeURIComponent(params.message)
      : null

  const copy = getErrorCopy(source)
  const Icon = copy.icon
  const loginHref = appendNextParam('/login', next)

  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-secondary">
            <Icon className="h-6 w-6 text-foreground" />
          </div>
          <CardTitle className="text-2xl font-bold text-center">
            {copy.title}
          </CardTitle>
          <CardDescription className="text-center text-base">
            {copy.summary}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <Alert variant="default" className="bg-secondary/50 border-none">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle className="text-sm">What to do next</AlertTitle>
            <AlertDescription className="pt-2">
              <ol className="list-decimal space-y-2 pl-4 text-sm">
                {copy.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </AlertDescription>
          </Alert>

          {message && (
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
              Details: {message}
            </p>
          )}
        </CardContent>

        <CardFooter className="flex flex-col gap-3">
          <Button asChild className="w-full">
            <Link href={loginHref}>{copy.primaryLabel}</Link>
          </Button>
          {next && (
            <p className="text-center text-xs text-muted-foreground">
              After you sign in, we&apos;ll send you back to your original destination.
            </p>
          )}
        </CardFooter>
      </Card>
    </div>
  )
}

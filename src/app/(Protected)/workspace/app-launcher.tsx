'use client'

import { useEffect, useRef, useState } from 'react'
import {
  AppWindow,
  AudioLines,
  Briefcase,
  Calculator,
  Camera,
  Cctv,
  Clapperboard,
  Download,
  Eye,
  Flame,
  GitBranch,
  Images,
  KeyRound,
  Landmark,
  Mic,
  Newspaper,
  Route,
  Search,
  Shield,
  Smile,
  Star,
  type LucideIcon,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import type { SupagateApp } from '@/lib/supagate/types'
import { cn } from '@/lib/utils'

type App = Pick<SupagateApp, 'id' | 'name' | 'host'>
type Group = (typeof groups)[number]
type Shortcuts = { favorites: string[]; recent: string[] }
const groups = ['My Apps', 'Server and tools', 'APIs'] as const

// Mirror the home launcher’s icons. Only the server-provided grants supply links.
const catalogue = new Map<string, [LucideIcon, Group?, string?]>([
  ['bankfind', [Landmark]],
  ['favi', [Smile]],
  ['media-explorer', [Images]],
  ['new-job-title', [Briefcase]],
  ['news', [Newspaper]],
  ['rent-price-calculator', [Calculator]],
  ['video-automation', [Camera]],
  ['video-editor', [Clapperboard]],
  ['video-surv', [Cctv]],
  ['web-audio', [Mic]],
  ['changedetection', [Eye, 'Server and tools']],
  ['downloads', [Download, 'Server and tools']],
  ['gitea', [GitBranch, 'Server and tools']],
  ['security', [Shield, 'Server and tools']],
  ['supagate', [KeyRound, 'Server and tools']],
  ['traefik', [Route, 'Server and tools']],
  ['firecrawl', [Flame, 'APIs']],
  ['speaker-voice', [AudioLines, 'APIs', '/docs']],
])

function describe(app: App) {
  const [Icon = AppWindow, group = 'My Apps', path = ''] =
    catalogue.get(app.host.split('.')[0]) ?? []
  return { ...app, Icon, group, href: 'https://' + app.host + path }
}

function readShortcuts(key: string): Shortcuts {
  const ids = (list: unknown) =>
    Array.isArray(list) ? list.filter((id) => typeof id === 'string') : []
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '{}')
    return { favorites: ids(value.favorites), recent: ids(value.recent) }
  } catch {
    return { favorites: [], recent: [] }
  }
}

export function AppLauncher({
  apps,
  memberId,
  showHosts,
}: {
  apps: App[]
  memberId: string
  showHosts: boolean
}) {
  const key = 'supagate.shortcuts.' + memberId
  const [saved, setSaved] = useState<Shortcuts>({ favorites: [], recent: [] })
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const sync = () => setSaved(readShortcuts(key))
    sync()
    function shortcut(event: KeyboardEvent) {
      if (event.key === '/' || ((event.metaKey || event.ctrlKey) && event.key === 'k')) {
        if (event.target instanceof HTMLInputElement && event.key === '/') return
        event.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }
    window.addEventListener('keydown', shortcut)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('keydown', shortcut)
      window.removeEventListener('storage', sync)
    }
  }, [key])

  function save(next: Shortcuts) {
    setSaved(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // Shortcuts still work for this page when browser storage is unavailable.
    }
  }

  function opened(id: string) {
    save({ ...saved, recent: [id, ...saved.recent.filter((item) => item !== id)].slice(0, 12) })
  }

  const cards = apps.map(describe)
  const byId = new Map(cards.map((app) => [app.id, app]))
  const pick = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? [])
  const favorites = pick(saved.favorites)
  const recent = pick(saved.recent.filter((id) => !saved.favorites.includes(id))).slice(0, 4)
  const search = query.trim().toLowerCase()
  const terms = search.split(/\s+/)
  const results = cards.filter((app) => {
    const label = (app.name + ' ' + (showHosts ? app.host : '')).toLowerCase()
    return terms.every((term) => label.includes(term))
  })
  if (search) {
    const startsWith = (app: App) => Number(app.name.toLowerCase().startsWith(search))
    results.sort((a, b) => startsWith(b) - startsWith(a))
  }
  const sections = groups.map((group) => ({
    group,
    items: results.filter((app) => app.group === group),
  }))
  const first = query.trim()
    ? sections.find((section) => section.items.length)?.items[0]
    : undefined

  function shortcuts(title: string, items: typeof cards) {
    return (
      <section className="mt-8">
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">{title}</h2>
        <ul className="flex flex-wrap gap-3">
          {items.map(({ id, Icon, name, href }) => (
            <li key={id} className="min-w-0">
              <a
                href={href}
                onClick={() => opened(id)}
                onAuxClick={(e) => e.button === 1 && opened(id)}
                className="flex h-10 items-center gap-2 rounded-xl bg-card px-3 text-sm font-medium shadow-sm ring-1 ring-foreground/5 transition-colors hover:bg-muted dark:ring-foreground/10"
              >
                <Icon aria-hidden className="size-4 shrink-0" />
                <span className="truncate">{name}</span>
              </a>
            </li>
          ))}
          {!items.length && (
            <li className="w-full rounded-xl border px-3 py-2.5 text-center text-sm text-muted-foreground">
              Select the star on an app to add it here.
            </li>
          )}
        </ul>
      </section>
    )
  }

  if (!apps.length)
    return <p className="py-8 text-center text-muted-foreground">You have no available apps yet.</p>

  return (
    <>
      <form
        role="search"
        className="relative mx-auto max-w-xl"
        onSubmit={(event) => {
          event.preventDefault()
          if (!first) return
          opened(first.id)
          window.location.assign(first.href)
        }}
      >
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          ref={input}
          autoComplete="off"
          placeholder="Find an app"
          aria-label="Find an app"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setQuery('')
          }}
          className="h-11 rounded-lg pl-10"
        />
      </form>

      {!query.trim() && shortcuts('Favorites', favorites)}
      {!query.trim() && recent.length > 0 && shortcuts('Recent', recent)}
      {sections.map(
        ({ group, items }) =>
          items.length > 0 && (
            <section key={group} className="mt-8">
              <h2 className="mb-3 text-sm font-medium text-muted-foreground">{group}</h2>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map(({ id, Icon, name, host, href }) => {
                  const favorite = saved.favorites.includes(id)
                  return (
                    <li
                      key={id}
                      className={cn(
                        'relative flex items-center gap-3 rounded-2xl bg-card p-4 text-sm shadow-sm ring-1 ring-foreground/5 transition-colors hover:bg-muted dark:ring-foreground/10',
                        first?.id === id && 'bg-muted ring-foreground/20 dark:ring-foreground/30',
                      )}
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-foreground/5 dark:bg-foreground/10">
                        <Icon aria-hidden className="size-5" />
                      </span>
                      <a
                        href={href}
                        onClick={() => opened(id)}
                        onAuxClick={(e) => e.button === 1 && opened(id)}
                        className="min-w-0 flex-1 outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring"
                      >
                        <span className="block break-words font-medium">{name}</span>
                        {showHosts && (
                          <span className="mt-1 block truncate text-xs text-muted-foreground">
                            {host}
                          </span>
                        )}
                      </a>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="relative size-8 shrink-0 rounded-lg"
                        aria-label={'Favorite ' + name}
                        aria-pressed={favorite}
                        title={favorite ? 'Remove from favorites' : 'Add to favorites'}
                        onClick={() =>
                          save({
                            ...saved,
                            favorites: favorite
                              ? saved.favorites.filter((item) => item !== id)
                              : [...saved.favorites, id],
                          })
                        }
                      >
                        <Star className={cn('size-4', favorite && 'fill-current')} />
                      </Button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ),
      )}
      {!results.length && (
        <p role="status" className="mt-12 text-center text-sm text-muted-foreground">
          Nothing matches “{query.trim()}”.
        </p>
      )}
    </>
  )
}

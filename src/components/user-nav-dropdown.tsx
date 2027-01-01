'use client'

import Link from 'next/link'
import { Eclipse, LayoutGrid, LogOut, Shield, UserRound } from 'lucide-react'
import { signOut } from '@/actions/auth'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from './ui/button'
import { ModeToggleSwitch } from './mode-toggle-switch'

interface UserNavDropdownProps {
  user: {
    name: string
    email: string | null
    imageUrl: string | null
  }
  isAdmin: boolean
}

export default function UserNavDropdown({ user, isAdmin }: UserNavDropdownProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          className="size-9 overflow-hidden rounded-full p-0"
          variant="outline"
          aria-label="Open user menu"
        >
          {user.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.imageUrl} alt="" className="size-full object-cover" />
          ) : (
            <UserRound aria-hidden className="size-5" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="w-[min(17rem,calc(100vw-2rem))] rounded-xl p-1.5"
        align="end"
        sideOffset={6}
      >
        <div className="px-2 py-2">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/workspace">
            <LayoutGrid aria-hidden />
            My Apps
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/workspace/profile">
            <UserRound aria-hidden />
            Profile
          </Link>
        </DropdownMenuItem>
        {isAdmin && (
          <DropdownMenuItem asChild>
            <Link href="/workspace/admin">
              <Shield aria-hidden />
              Admin
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <div className="flex items-center gap-2 px-2 py-1.5 text-sm">
          <Eclipse aria-hidden className="size-4 text-muted-foreground" />
          <label htmlFor="theme-mode-switch" className="flex-1">
            Theme
          </label>
          <ModeToggleSwitch />
        </div>
        <form action={signOut}>
          <DropdownMenuItem asChild onSelect={(event) => event.preventDefault()}>
            <button type="submit" className="w-full">
              <LogOut aria-hidden />
              Log out
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

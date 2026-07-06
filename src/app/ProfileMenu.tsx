// Profile block (desktop sidebar footer) / profile chip (mobile top bar) with
// a menu offering "Switch user" and "Re-sync" (T035 — the product owner had
// "no way to change the username"; this is the fix, reachable from every
// screen via AppLayout rather than buried in one feature).
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../lib/db'
import { syncUser } from '../lib/sync'
import { useAppStore } from './store'

interface ProfileMenuProps {
  username: string
  rating: number | undefined
  /** 'block' = full desktop sidebar footer; 'chip' = compact mobile top-bar button. */
  variant: 'block' | 'chip'
}

export function ProfileMenu({ username, rating, variant }: ProfileMenuProps) {
  const navigate = useNavigate()
  const setUsername = useAppStore((s) => s.setUsername)
  const [open, setOpen] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleSwitchUser = useCallback(() => {
    setOpen(false)
    setUsername(null)
    navigate('/')
  }, [navigate, setUsername])

  const handleResync = useCallback(() => {
    setOpen(false)
    setSyncing(true)
    void syncUser(db, username)
      .catch(() => {
        // Best-effort: the report screen's own sync-on-mount (T018) is the
        // authoritative sync path with error surfacing; this menu action is
        // a convenience trigger, so a failure here just stops the spinner.
      })
      .finally(() => setSyncing(false))
  }, [username])

  const triggerLabel = variant === 'chip' ? username : undefined

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={
          variant === 'block'
            ? 'flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-800/50 px-3 py-2 text-left transition-colors hover:border-emerald-400'
            : 'flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-800'
        }
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-slate-100">
            {triggerLabel ?? username}
          </span>
          {variant === 'block' && rating !== undefined && (
            <span className="block text-xs text-slate-400">Rapid {rating}</span>
          )}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute bottom-full left-0 z-20 mb-2 w-full min-w-[10rem] overflow-hidden rounded-lg border border-slate-700 bg-slate-800 shadow-lg md:bottom-auto md:top-full md:mb-0 md:mt-2"
        >
          <button
            type="button"
            role="menuitem"
            onClick={handleSwitchUser}
            className="flex min-h-11 w-full items-center px-3 py-2 text-left text-sm text-slate-100 hover:bg-slate-700"
          >
            Switch user
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={handleResync}
            disabled={syncing}
            className="flex min-h-11 w-full items-center px-3 py-2 text-left text-sm text-slate-100 hover:bg-slate-700 disabled:opacity-50"
          >
            {syncing ? 'Re-syncing…' : 'Re-sync'}
          </button>
        </div>
      )}
    </div>
  )
}

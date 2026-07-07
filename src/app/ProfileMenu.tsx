// Profile block (desktop sidebar footer) / profile chip (mobile top bar) with
// a menu offering "Switch user", "Re-sync", "Delete this profile…", and
// "Erase all data…" (T035 added switch/re-sync; T040 adds the two
// destructive actions — owner feedback 2026-07-06 wanted an explicit way to
// clear data and start afresh). ADR-0006 makes profile *switching*
// non-destructive; deletion here is always a separate, explicitly-confirmed
// action, never a side effect of switching.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  db,
  deleteProfileData,
  eraseAllData,
  previewProfileDeletion,
  setSharedDatabase,
  type ProfileDeletionPreview,
} from '../lib/db'
import { syncUser } from '../lib/sync'
import { useAppStore } from './store'

interface ProfileMenuProps {
  username: string
  rating: number | undefined
  /** 'block' = full desktop sidebar footer; 'chip' = compact mobile top-bar button. */
  variant: 'block' | 'chip'
}

type ConfirmDialog = { kind: 'delete-profile'; preview: ProfileDeletionPreview } | { kind: 'erase-all' }

export function ProfileMenu({ username, rating, variant }: ProfileMenuProps) {
  const navigate = useNavigate()
  const setUsername = useAppStore((s) => s.setUsername)
  const [open, setOpen] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [dialog, setDialog] = useState<ConfirmDialog | null>(null)
  const [busy, setBusy] = useState(false)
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

  const handleOpenDeleteProfile = useCallback(() => {
    setOpen(false)
    void (async () => {
      const preview = await previewProfileDeletion(db, username)
      setDialog({ kind: 'delete-profile', preview })
    })()
  }, [username])

  const handleOpenEraseAll = useCallback(() => {
    setOpen(false)
    setDialog({ kind: 'erase-all' })
  }, [])

  const handleCancelDialog = useCallback(() => {
    if (busy) return
    setDialog(null)
  }, [busy])

  const handleConfirmDeleteProfile = useCallback(() => {
    setBusy(true)
    void deleteProfileData(db, username)
      .then(() => {
        setDialog(null)
        setUsername(null)
        navigate('/')
      })
      .finally(() => setBusy(false))
  }, [navigate, setUsername, username])

  const handleConfirmEraseAll = useCallback(() => {
    setBusy(true)
    void eraseAllData(db)
      .then((fresh) => {
        setSharedDatabase(fresh)
        setDialog(null)
        setUsername(null)
        navigate('/')
      })
      .finally(() => setBusy(false))
  }, [navigate, setUsername])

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
          <div className="my-1 border-t border-slate-700" />
          <button
            type="button"
            role="menuitem"
            onClick={handleOpenDeleteProfile}
            className="flex min-h-11 w-full items-center px-3 py-2 text-left text-sm text-rose-300 hover:bg-slate-700"
          >
            Delete this profile…
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={handleOpenEraseAll}
            className="flex min-h-11 w-full items-center px-3 py-2 text-left text-sm text-rose-300 hover:bg-slate-700"
          >
            Erase all data…
          </button>
        </div>
      )}

      {dialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={dialog.kind === 'delete-profile' ? 'Delete this profile' : 'Erase all data'}
          className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 p-4"
        >
          <div className="w-full max-w-sm rounded-lg border border-slate-700 bg-slate-800 p-4 shadow-xl">
            {dialog.kind === 'delete-profile' ? (
              <>
                <h2 className="text-base font-semibold text-slate-100">Delete this profile?</h2>
                <p className="mt-2 text-sm text-slate-300">
                  This permanently deletes <strong>{dialog.preview.username}</strong>&rsquo;s profile,
                  its report, and its drill cards
                  {dialog.preview.exclusiveGameCount > 0
                    ? `, along with ${dialog.preview.exclusiveGameCount} imported game${
                        dialog.preview.exclusiveGameCount === 1 ? '' : 's'
                      } (of ${dialog.preview.gameCount} played) not shared with another local profile`
                    : ` (all ${dialog.preview.gameCount} of its games are shared with another local profile and will be kept)`}
                  .
                </p>
                <p className="mt-2 text-sm text-amber-400">
                  You&rsquo;ll need to re-import and re-analyze this profile from scratch if you want it
                  back — that takes time.
                </p>
              </>
            ) : (
              <>
                <h2 className="text-base font-semibold text-slate-100">Erase all data?</h2>
                <p className="mt-2 text-sm text-slate-300">
                  This permanently deletes every local profile, game, report, and drill card on this
                  device. You&rsquo;ll land back on onboarding with a clean slate.
                </p>
                <p className="mt-2 text-sm text-amber-400">
                  Re-analyzing any profile afterward takes time.
                </p>
              </>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={handleCancelDialog}
                disabled={busy}
                className="min-h-11 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={
                  dialog.kind === 'delete-profile' ? handleConfirmDeleteProfile : handleConfirmEraseAll
                }
                disabled={busy}
                className="min-h-11 rounded-lg bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {busy
                  ? 'Working…'
                  : dialog.kind === 'delete-profile'
                    ? 'Delete profile'
                    : 'Erase everything'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Visible sync control (T041 — owner feedback 2026-07-06: "should have a
// sync button to sync new games"). Rendered in both the desktop sidebar and
// the mobile top bar, sharing one state slice (src/app/store.ts) via
// `useSyncControl` so button-click and mount-triggered syncs never duplicate
// work or show conflicting status.
import { Link } from 'react-router-dom'
import { useSyncControl } from './useSyncControl'

function relativeTimeLabel(timestampMs: number, now: number): string {
  const diffSecs = Math.max(0, Math.round((now - timestampMs) / 1000))
  if (diffSecs < 60) return 'just now'
  const diffMins = Math.round(diffSecs / 60)
  if (diffMins < 60) return `${diffMins} min${diffMins === 1 ? '' : 's'} ago`
  const diffHours = Math.round(diffMins / 60)
  if (diffHours < 24) return `${diffHours} hour${diffHours === 1 ? '' : 's'} ago`
  const diffDays = Math.round(diffHours / 24)
  return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`
}

function SyncIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-4 w-4 shrink-0 ${spinning ? 'animate-spin' : ''}`}
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  )
}

export function SyncControl({
  username,
  variant,
  now = Date.now(),
}: {
  username: string
  /** 'block' = full row with status text (desktop sidebar); 'icon' = compact icon-only button (mobile top bar). */
  variant: 'block' | 'icon'
  now?: number
}) {
  const { syncing, lastSyncAt, newGamesCount, syncError, refresh } = useSyncControl(username)

  const statusLabel = syncing
    ? 'Syncing…'
    : syncError
      ? "Couldn't sync"
      : lastSyncAt !== undefined
        ? `Last synced ${relativeTimeLabel(lastSyncAt, now)}`
        : 'Not yet synced'

  const showNewGames = !syncing && !syncError && newGamesCount !== undefined && newGamesCount > 0

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={() => void refresh()}
        disabled={syncing}
        aria-label={syncing ? 'Syncing games' : 'Sync new games'}
        title={statusLabel}
        className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <SyncIcon spinning={syncing} />
      </button>
    )
  }

  return (
    <div className="rounded-lg border border-slate-800 bg-slate-800/30 p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-slate-400">{statusLabel}</span>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={syncing}
          aria-label={syncing ? 'Syncing games' : 'Sync new games'}
          className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <SyncIcon spinning={syncing} />
        </button>
      </div>

      {syncError && (
        <p role="alert" className="mt-1 text-xs text-rose-400">
          Couldn&rsquo;t sync — check your connection and{' '}
          <button
            type="button"
            onClick={() => void refresh()}
            className="underline hover:text-rose-300"
          >
            try again
          </button>
          .
        </p>
      )}

      {showNewGames && (
        <p className="mt-1 text-xs text-emerald-400">
          {newGamesCount} new game{newGamesCount === 1 ? '' : 's'} —{' '}
          <Link to="/analyze" className="underline hover:text-emerald-300">
            analyzing
          </Link>
        </p>
      )}

      {!syncing && !syncError && newGamesCount === 0 && (
        <p className="mt-1 text-xs text-slate-500">You&rsquo;re up to date</p>
      )}
    </div>
  )
}

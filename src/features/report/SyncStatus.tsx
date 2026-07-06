// Sync status affordance + delta framing (T018): "last synced, N new games"
// plus manual refresh, and plain-language leak-rate deltas ("fast-move
// blunders down 40% over your last 30 games" — docs/PRODUCT.md screen 5).
import type { LeakDelta } from '../../lib/diagnosis/deltas'
import { copyForLeakType } from './copy'
import { DELTA_WINDOW_SIZE, type SyncStatusResult } from './useSyncStatus'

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

function DeltaRow({ delta }: { delta: LeakDelta }) {
  const copy = copyForLeakType(delta.leakType)
  const pct = Math.round(Math.abs(delta.percentChange) * 100)

  if (delta.direction === 'steady') {
    return (
      <li className="flex items-center justify-between gap-2 py-1 text-xs text-slate-400">
        <span>{copy.name}</span>
        <span>steady</span>
      </li>
    )
  }

  const colorClass = delta.direction === 'improved' ? 'text-emerald-400' : 'text-rose-400'
  const verb = delta.direction === 'improved' ? 'down' : 'up'

  return (
    <li className="flex items-center justify-between gap-2 py-1 text-xs">
      <span className="text-slate-300">{copy.name}</span>
      <span className={colorClass}>
        {verb} {pct}% over your last {delta.windowGames} games
      </span>
    </li>
  )
}

export function SyncStatusBar({
  syncStatus,
  now = Date.now(),
}: {
  syncStatus: SyncStatusResult
  now?: number
}) {
  const { lastSyncAt, syncing, newGamesCount, error, deltas, refresh } = syncStatus

  return (
    <div className="mt-4 rounded-lg border border-slate-800 bg-slate-800/30 p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-400">
          {syncing
            ? 'Syncing…'
            : lastSyncAt !== undefined
              ? `Last synced ${relativeTimeLabel(lastSyncAt, now)}`
              : 'Not yet synced'}
          {!syncing && newGamesCount !== undefined && newGamesCount > 0 && (
            <span className="ml-1 text-emerald-400">
              · {newGamesCount} new game{newGamesCount === 1 ? '' : 's'}
            </span>
          )}
        </p>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={syncing}
          className="shrink-0 rounded-md bg-slate-700 px-2 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {syncing ? 'Syncing…' : 'Refresh'}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-xs text-rose-400">
          Couldn&rsquo;t sync — check your connection and try again.
        </p>
      )}

      {deltas.length > 0 && (
        <div className="mt-2 border-t border-slate-800 pt-2">
          <p className="text-xs font-medium text-slate-500">
            Since your last {DELTA_WINDOW_SIZE} games
          </p>
          <ul className="mt-1">
            {deltas.map((delta) => (
              <DeltaRow key={delta.leakType} delta={delta} />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

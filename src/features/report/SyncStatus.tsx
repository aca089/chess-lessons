// Report deltas panel (T018, revised by T041): plain-language leak-rate
// deltas ("fast-move blunders down 40% over your last 30 games" —
// docs/PRODUCT.md screen 5). The sync status line + manual-refresh button
// used to live here too, but T041 moved that to the always-visible app-shell
// `SyncControl` (one source of truth for sync status, no duplicated
// banners) — this component now only surfaces what's unique to the report
// screen: the trailing-window deltas, plus a fallback error line for the
// (rare) case a sync fails while a user is sitting on this screen without
// looking at the shell.
import type { LeakDelta } from '../../lib/diagnosis/deltas'
import { copyForLeakType } from './copy'
import { DELTA_WINDOW_SIZE, type SyncStatusResult } from './useSyncStatus'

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

export function SyncStatusBar({ syncStatus }: { syncStatus: SyncStatusResult }) {
  const { error, deltas } = syncStatus

  if (!error && deltas.length === 0) return null

  return (
    <div className="mt-4 rounded-lg border border-slate-800 bg-slate-800/30 p-3">
      {error && (
        <p role="alert" className="text-xs text-rose-400">
          Couldn&rsquo;t sync — check your connection and try again from the sync button above.
        </p>
      )}

      {deltas.length > 0 && (
        <div className={error ? 'mt-2 border-t border-slate-800 pt-2' : undefined}>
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

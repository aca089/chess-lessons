// Sync status + manual refresh + report deltas for the return-visit loop
// (T018, docs/PRODUCT.md screen 5). Kept out of src/lib on purpose — this is
// UI-lifecycle glue (React state, manual-refresh action) around the pure
// `syncUser` (src/lib/sync.ts) and `computeDeltas` (src/lib/diagnosis/deltas.ts)
// functions, the same pattern `useReport.ts` (T013) already established for
// this screen.
import { useCallback, useEffect, useState } from 'react'
import { computeDeltas, type LeakDelta } from '../../lib/diagnosis/deltas'
import { buildGameLeakInputsForUser } from '../../lib/diagnosis/wire'
import { getProfile, type ChessLeakDatabase } from '../../lib/db'
import { syncUser } from '../../lib/sync'

/** Trailing-window size for report deltas, per the task's own acceptance-criteria number. */
export const DELTA_WINDOW_SIZE = 30

export interface SyncStatusState {
  /** Profile's last sync timestamp (ms epoch), undefined if never synced. */
  lastSyncAt: number | undefined
  /** True while a manual (or automatic on-mount) sync is in flight. */
  syncing: boolean
  /** New games fetched by the most recently completed sync, if any. */
  newGamesCount: number | undefined
  /** Set when the most recent sync attempt failed; cleared on the next successful sync. */
  error: boolean
  deltas: LeakDelta[]
}

export interface SyncStatusResult extends SyncStatusState {
  /** Manually re-triggers a sync (the "manual refresh" affordance in the AC). */
  refresh: () => Promise<void>
}

/**
 * On mount, syncs `username`'s games (fetch-since-lastSyncAt, dedupe, parse,
 * persist — `syncUser`'s contract) so a return visit picks up new games
 * automatically per this task's first acceptance criterion, then loads the
 * trailing-window leak-rate deltas. Exposes `refresh()` for the manual
 * refresh affordance. New games land in `analysisState` limbo (no explicit
 * queue call needed — see `syncUser`'s doc comment); the existing
 * `AnalysisPipeline` (already running from the analyze screen / mount) picks
 * them up newest-first on its own.
 */
export function useSyncStatus(db: ChessLeakDatabase, username: string | null): SyncStatusResult {
  const [state, setState] = useState<SyncStatusState>({
    lastSyncAt: undefined,
    syncing: false,
    newGamesCount: undefined,
    error: false,
    deltas: [],
  })

  const loadDeltas = useCallback(async () => {
    if (!username) return
    const games = await buildGameLeakInputsForUser(db, username)
    const deltas = computeDeltas(games, DELTA_WINDOW_SIZE)
    setState((prev) => ({ ...prev, deltas }))
  }, [db, username])

  const runSync = useCallback(async () => {
    if (!username) return
    setState((prev) => ({ ...prev, syncing: true, error: false }))
    try {
      const result = await syncUser(db, username)
      setState((prev) => ({
        ...prev,
        syncing: false,
        lastSyncAt: result.syncedAt,
        newGamesCount: result.newGamesCount,
        error: false,
      }))
      await loadDeltas()
    } catch {
      setState((prev) => ({ ...prev, syncing: false, error: true }))
    }
  }, [db, username, loadDeltas])

  useEffect(() => {
    if (!username) return
    let disposed = false

    async function init() {
      // Show the previously-persisted lastSyncAt immediately (before this
      // visit's sync completes) so the status line never flashes "not yet
      // synced" for a returning user. Sequenced strictly before runSync()
      // (rather than raced in parallel) so runSync()'s own lastSyncAt write
      // always wins once the sync finishes.
      const profile = await getProfile(db, username as string)
      if (disposed) return
      setState((prev) => ({ ...prev, lastSyncAt: profile?.lastSyncAt }))
      // runSync() calls loadDeltas() itself once the sync succeeds; on
      // failure deltas simply stay whatever they were (empty on first load).
      await runSync()
    }

    void init()

    return () => {
      disposed = true
    }
    // Only re-run on username/db change — runSync/loadDeltas are stable via useCallback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, username])

  return { ...state, refresh: runSync }
}

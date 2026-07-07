// Report-specific glue on top of the shared sync slice (T041, src/app/store.ts):
// loads the trailing-window leak-rate deltas (docs/PRODUCT.md screen 5)
// whenever a sync completes, and re-exposes the shared syncing/lastSyncAt/
// newGamesCount/error state so the report screen renders from the same
// source of truth as the app-shell sync control — no duplicated sync state,
// per this task's own AC ("one source of truth, no duplicated banners").
// Kept out of src/lib on purpose — this is UI-lifecycle glue (React effect)
// around the pure `computeDeltas` (src/lib/diagnosis/deltas.ts) function, the
// same pattern `useReport.ts` (T013) already established for this screen.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChessLeakDatabase } from '../../lib/db'
import { computeDeltas, type LeakDelta } from '../../lib/diagnosis/deltas'
import { buildGameLeakInputsForUser } from '../../lib/diagnosis/wire'
import { useAppStore } from '../../app/store'

/** Trailing-window size for report deltas, per the task's own acceptance-criteria number. */
export const DELTA_WINDOW_SIZE = 30

export interface SyncStatusState {
  /** Shared sync slice's last-known sync timestamp (ms epoch), undefined if never synced. */
  lastSyncAt: number | undefined
  /** True while a manual (or automatic on-mount) sync is in flight, shared across the app. */
  syncing: boolean
  /** New games fetched by the most recently completed sync, if any. */
  newGamesCount: number | undefined
  /** Set when the most recent sync attempt failed; cleared on the next successful sync. */
  error: boolean
  deltas: LeakDelta[]
}

export interface SyncStatusResult extends SyncStatusState {
  /** Manually re-triggers a sync (the "manual refresh" affordance in the AC) via the shared slice. */
  refresh: () => Promise<void>
}

/**
 * Reads the shared sync slice (`useAppStore`) for `username` — the same
 * state the app-shell `SyncControl` mounts/triggers — and loads the
 * trailing-window leak-rate deltas whenever a sync completes (mount- or
 * button-triggered, from any surface). Exposes `refresh()` as a thin wrapper
 * over the shared `runSync` action for this screen's own manual-refresh
 * affordance; the shared in-flight guard means clicking refresh here while
 * the shell's sync control is already syncing is a no-op, not a second
 * concurrent sync.
 */
export function useSyncStatus(dbArg: ChessLeakDatabase, username: string | null): SyncStatusResult {
  const syncing = useAppStore((s) => s.syncing)
  const lastSyncAt = useAppStore((s) => s.lastSyncAt)
  const newGamesCount = useAppStore((s) => s.newGamesCount)
  const error = useAppStore((s) => s.syncError)
  const runSync = useAppStore((s) => s.runSync)

  const [deltas, setDeltas] = useState<LeakDelta[]>([])

  const loadDeltas = useCallback(async () => {
    if (!username) return
    const games = await buildGameLeakInputsForUser(dbArg, username)
    const computed = computeDeltas(games, DELTA_WINDOW_SIZE)
    setDeltas(computed)
  }, [dbArg, username])

  const refresh = useCallback(async () => {
    if (!username) return
    await runSync(dbArg, username)
    await loadDeltas()
  }, [dbArg, username, runSync, loadDeltas])

  // Load deltas once whenever a sync finishes (syncing flips true -> false)
  // for this username, regardless of which surface triggered it (this
  // screen's own mount, the shell's sync control, or a manual refresh here).
  const prevSyncing = useRef(syncing)
  useEffect(() => {
    const justFinished = prevSyncing.current && !syncing
    prevSyncing.current = syncing
    if (justFinished && !error) void loadDeltas()
  }, [syncing, error, loadDeltas])

  // Initial deltas load on mount / username change, using whatever sync
  // state already exists (e.g. the shell already synced this session before
  // this screen mounted) rather than waiting for a fresh sync to finish.
  useEffect(() => {
    void loadDeltas()
    // Only re-run on username/db change — loadDeltas is stable via useCallback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbArg, username])

  return { lastSyncAt, syncing, newGamesCount, error, deltas, refresh }
}

// Thin hook wrapper around the shared sync slice (T041, src/app/store.ts):
// triggers a sync on first mount for the active profile (replacing T018's
// report-local mount-sync effect) and exposes the slice plus a relative
// "last synced" label for the sync control UI. Kept out of src/lib on
// purpose — this is UI-lifecycle glue (mount effect) around the pure
// `runSync` store action, same pattern as the old `useSyncStatus`.
import { useEffect, useRef } from 'react'
import { db } from '../lib/db'
import { useAppStore } from './store'

export interface SyncControlState {
  syncing: boolean
  lastSyncAt: number | undefined
  newGamesCount: number | undefined
  syncError: boolean
  /** Manually re-triggers a sync (the sync button's click handler). */
  refresh: () => Promise<void>
}

/**
 * Mounts the shared sync flow for `username`: seeds `lastSyncAt` from the
 * persisted profile, then runs one sync for this session (guarded by the
 * store's own in-flight check, so this is safe to mount from multiple
 * components — e.g. the app shell and the report screen — at once; only one
 * of them actually starts the fetch). Returns the live slice plus `refresh()`
 * for a manual re-sync.
 */
export function useSyncControl(username: string | null): SyncControlState {
  const syncing = useAppStore((s) => s.syncing)
  const lastSyncAt = useAppStore((s) => s.lastSyncAt)
  const newGamesCount = useAppStore((s) => s.newGamesCount)
  const syncError = useAppStore((s) => s.syncError)
  const runSync = useAppStore((s) => s.runSync)
  const hydrateLastSyncAt = useAppStore((s) => s.hydrateLastSyncAt)

  // Only trigger the once-per-session mount sync from the first component
  // that mounts for a given username this session, so remounting the report
  // screen after the shell already synced doesn't re-fire (the in-flight
  // guard alone only prevents *concurrent* runs, not a second sequential one).
  const mountSyncedFor = useRef<string | null>(null)

  useEffect(() => {
    if (!username) return
    let disposed = false

    async function init() {
      await hydrateLastSyncAt(db, username as string)
      if (disposed) return
      if (mountSyncedFor.current === username) return
      mountSyncedFor.current = username
      await runSync(db, username as string)
    }

    void init()

    return () => {
      disposed = true
    }
    // hydrateLastSyncAt/runSync are stable store actions; only re-run on username change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username])

  return {
    syncing,
    lastSyncAt,
    newGamesCount,
    syncError,
    refresh: async () => {
      if (!username) return
      await runSync(db, username)
    },
  }
}

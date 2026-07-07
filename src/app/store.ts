// Global app state (Zustand). Pure state container — feature slices land here
// as later tasks need them (see docs/ARCHITECTURE.md for the data model that
// backs this via Dexie). This mirrors `meta.activeUsername` in IndexedDB
// (source of truth); it exists so components can react to the active
// profile without re-querying Dexie on every render.
import { create } from 'zustand'
import { getProfile, type ChessLeakDatabase } from '../lib/db'
import { syncUser } from '../lib/sync'

interface UsernameSlice {
  username: string | null
  setUsername: (username: string | null) => void
  /**
   * True once the store's `username` has been checked against
   * `meta.activeUsername` in IndexedDB at least once this session (T035).
   * Route guards (RootRoute/RequireProfile) wait for this before deciding
   * whether "no username" means "no profile" or "haven't checked yet" — a
   * hard refresh on a deep link (e.g. /drills) must not bounce a returning
   * user back to onboarding just because the in-memory store starts null.
   */
  hydrated: boolean
  setHydrated: () => void
}

/**
 * Single shared sync state (T041 — "should have a sync button to sync new
 * games", replacing T018's report-local `useSyncStatus` state and T035's
 * fire-and-forget profile-menu "Re-sync", both of which duplicated state and
 * (in the menu's case) gave no visible feedback). Every surface — the
 * sidebar/top-bar sync control, the report screen, the profile menu — reads
 * and triggers this one slice, so there is exactly one in-flight sync at a
 * time no matter which surface started it.
 */
interface SyncSlice {
  /** True while a sync (mount-triggered or manual) is in flight. */
  syncing: boolean
  /** Most recently known sync timestamp (ms epoch): either a persisted
   *  profile's `lastSyncAt` (seeded via `hydrateLastSyncAt`) or the result of
   *  a sync run this session, whichever is most recent. Undefined until
   *  either is known. */
  lastSyncAt: number | undefined
  /** New games fetched by the most recently completed sync, if any. */
  newGamesCount: number | undefined
  /** Set when the most recent sync attempt failed; cleared on the next successful sync. */
  syncError: boolean
  /**
   * Runs a sync for `username` against `db`, guarded so a sync already in
   * flight is not started twice (button-click and report/mount triggers can
   * both call this safely — the second call is a same-tick no-op). Resolves
   * once the sync settles (success or failure) so callers that want to chain
   * work (e.g. "jump to /analyze" after new games land) can await it.
   */
  runSync: (db: ChessLeakDatabase, username: string) => Promise<void>
  /**
   * Seeds `lastSyncAt` from a persisted profile without marking a sync as
   * run or touching `syncing` — used on mount so the "last synced" status
   * never flashes "not yet synced" for a returning user before this
   * session's first sync completes. A no-op if `lastSyncAt` is already set
   * (e.g. a sync already completed this session).
   */
  hydrateLastSyncAt: (db: ChessLeakDatabase, username: string) => Promise<void>
}

export type AppState = UsernameSlice & SyncSlice

export const useAppStore = create<AppState>((set, get) => ({
  username: null,
  setUsername: (username) => set({ username }),
  hydrated: false,
  setHydrated: () => set({ hydrated: true }),

  syncing: false,
  lastSyncAt: undefined,
  newGamesCount: undefined,
  syncError: false,

  runSync: async (db, username) => {
    if (get().syncing) return // in-flight guard: never run two syncs concurrently
    set({ syncing: true, syncError: false })
    try {
      const result = await syncUser(db, username)
      set({
        syncing: false,
        lastSyncAt: result.syncedAt,
        newGamesCount: result.newGamesCount,
        syncError: false,
      })
    } catch {
      set({ syncing: false, syncError: true })
    }
  },

  hydrateLastSyncAt: async (db, username) => {
    const profile = await getProfile(db, username)
    set((prev) => ({ lastSyncAt: prev.lastSyncAt ?? profile?.lastSyncAt }))
  },
}))

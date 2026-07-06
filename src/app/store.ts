// Global app state (Zustand). Pure state container — feature slices land here
// as later tasks need them (see docs/ARCHITECTURE.md for the data model that
// backs this via Dexie). This mirrors `meta.activeUsername` in IndexedDB
// (source of truth); it exists so components can react to the active
// profile without re-querying Dexie on every render.
import { create } from 'zustand'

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

export type AppState = UsernameSlice

export const useAppStore = create<AppState>((set) => ({
  username: null,
  setUsername: (username) => set({ username }),
  hydrated: false,
  setHydrated: () => set({ hydrated: true }),
}))

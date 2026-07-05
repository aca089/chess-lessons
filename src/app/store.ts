// Global app state (Zustand). Pure state container — feature slices land here
// as later tasks need them (see docs/ARCHITECTURE.md for the data model that
// backs this via Dexie). This mirrors `meta.activeUsername` in IndexedDB
// (source of truth); it exists so components can react to the active
// profile without re-querying Dexie on every render.
import { create } from 'zustand'

interface UsernameSlice {
  username: string | null
  setUsername: (username: string | null) => void
}

export type AppState = UsernameSlice

export const useAppStore = create<AppState>((set) => ({
  username: null,
  setUsername: (username) => set({ username }),
}))

// On first mount, resolves `meta.activeUsername` (IndexedDB, source of truth
// per ADR-0006) into the Zustand store, then marks the store hydrated. Mounted
// once at the AppLayout root so every route — including a hard refresh
// straight into a deep link like /drills — has an authoritative answer before
// RootRoute/RequireProfile decide whether to redirect to onboarding (T035).
// OnboardScreen keeps its own equivalent check for the case where this hook's
// result is "no active profile" and the user is sitting on the entry state.
import { useEffect } from 'react'
import { db, getActiveUsername } from '../lib/db'
import { useAppStore } from './store'

export function useHydrateActiveUsername(): void {
  const hydrated = useAppStore((s) => s.hydrated)
  const setUsername = useAppStore((s) => s.setUsername)
  const setHydrated = useAppStore((s) => s.setHydrated)

  useEffect(() => {
    if (hydrated) return
    let cancelled = false

    async function hydrate() {
      const existing = await getActiveUsername(db)
      if (cancelled) return
      if (existing) setUsername(existing)
      setHydrated()
    }

    void hydrate()

    return () => {
      cancelled = true
    }
    // Runs once per app mount; the store's own setters are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

// Route guard for /analyze, /report, /drills (T035 acceptance criterion:
// "deep links ... with no profile redirect to onboarding"). Reads the same
// Zustand store the rest of the app shell uses; the store is hydrated from
// `meta.activeUsername` (IndexedDB, source of truth) once per app mount by
// useHydrateActiveUsername (run from AppLayout), so a hard-refresh straight
// into e.g. /drills still resolves correctly the moment that check completes.
import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAppStore } from './store'

export function RequireProfile({ children }: { children: ReactNode }) {
  const username = useAppStore((s) => s.username)
  const hydrated = useAppStore((s) => s.hydrated)
  const location = useLocation()

  // Don't redirect before the one-time IndexedDB hydration check (see
  // useHydrateActiveUsername) has run — a hard refresh into a deep link
  // would otherwise bounce a returning user to onboarding for one tick.
  if (!hydrated) {
    return null
  }

  if (!username) {
    return <Navigate to="/" replace state={{ from: location }} />
  }

  return <>{children}</>
}

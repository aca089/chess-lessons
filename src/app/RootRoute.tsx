// Route policy for `/` (T035): onboarding is an entry state, not a nav
// destination — this component decides what "/" resolves to instead of a
// dedicated "Start" screen/tab. Per docs/PRODUCT.md's Navigation model:
//   - no active profile -> render onboarding
//   - active profile, backfill incomplete -> redirect to /analyze
//   - active profile, backfill complete -> redirect to /report
import { Navigate } from 'react-router-dom'
import OnboardScreen from '../features/onboard'
import { db } from '../lib/db'
import { useAppStore } from './store'
import { useActiveProfile } from './useActiveProfile'

export function RootRoute() {
  const hydrated = useAppStore((s) => s.hydrated)
  const { username, backfillComplete, loading } = useActiveProfile(db)

  // Wait for the one-time IndexedDB hydration check (see
  // useHydrateActiveUsername) so a hard refresh at "/" doesn't flash
  // onboarding before redirecting a returning user.
  if (!hydrated) {
    return null
  }

  if (!username) {
    return <OnboardScreen />
  }

  if (loading) {
    return null
  }

  return <Navigate to={backfillComplete ? '/report' : '/analyze'} replace />
}

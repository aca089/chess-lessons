// Reactive view of the active profile: mirrors `meta.activeUsername` /
// `profiles` (IndexedDB, source of truth via ADR-0006) into the shape the app
// shell needs (username, rating, whether the initial backfill is complete).
// Kept in src/app rather than src/lib because it's UI-lifecycle glue (mount
// effect + Zustand read), matching the pattern already used by
// src/features/report/useSyncStatus.ts and useReport.ts.
import { useEffect, useState } from 'react'
import { countGames, getGameIdsByStatus, getProfile, type ChessLeakDatabase } from '../lib/db'
import { useAppStore } from './store'

export interface ActiveProfileState {
  /** Active username, or null if no profile is active (mirrors the store). */
  username: string | null
  rating: number | undefined
  /** True once every imported game has finished analysis (or there are none yet to analyze). */
  backfillComplete: boolean
  loading: boolean
}

/**
 * Tracks the active username (from the Zustand store, which mirrors
 * `meta.activeUsername`) plus its rating and backfill-completeness, so the
 * app shell (sidebar/top-bar profile block, `/` redirect policy) can render
 * without every screen re-deriving this itself.
 */
export function useActiveProfile(db: ChessLeakDatabase): ActiveProfileState {
  const username = useAppStore((s) => s.username)
  const [state, setState] = useState<ActiveProfileState>({
    username,
    rating: undefined,
    backfillComplete: true,
    loading: username !== null,
  })

  useEffect(() => {
    if (!username) {
      setState({ username: null, rating: undefined, backfillComplete: true, loading: false })
      return
    }

    let disposed = false
    setState((prev) => ({ ...prev, username, loading: true }))

    async function load() {
      const [profile, total, doneIds] = await Promise.all([
        getProfile(db, username as string),
        countGames(db),
        getGameIdsByStatus(db, 'done'),
      ])
      if (disposed) return
      setState({
        username,
        rating: profile?.rating,
        backfillComplete: total === 0 || doneIds.length >= total,
        loading: false,
      })
    }

    void load()

    return () => {
      disposed = true
    }
  }, [db, username])

  return state
}

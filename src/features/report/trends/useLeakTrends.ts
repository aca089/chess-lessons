// Loads per-leak trend series for the report screen (T020). Kept out of
// src/lib on purpose — this is UI-lifecycle glue (React state) around the
// pure `computeTrend` (src/lib/diagnosis/trends.ts), the same pattern
// `useReport.ts`/`useSyncStatus.ts` already established for this screen.
import { useEffect, useState } from 'react'
import { buildGameLeakInputsForUser, computeTrend, type GameLeakInput, type LeakType, type TrendBucket } from '../../../lib/diagnosis'
import type { ChessLeakDatabase } from '../../../lib/db'

/** Bucket size (games per trend point) per the task's own acceptance-criteria number. */
export const TREND_BUCKET_SIZE = 10

export interface LeakTrend {
  leakType: LeakType
  buckets: TrendBucket[]
}

export interface LeakTrendsState {
  loading: boolean
  /** One entry per requested `leakType`, in the same order — always present even if `buckets` is empty. */
  trends: LeakTrend[]
}

function trendsFor(games: GameLeakInput[], leakTypes: LeakType[], bucketSize: number): LeakTrend[] {
  return leakTypes.map((leakType) => ({ leakType, buckets: computeTrend(games, leakType, bucketSize) }))
}

/**
 * Loads `username`'s full game history and computes a `computeTrend` series for each of
 * `leakTypes` (typically the report's ranked leak types). Re-runs whenever `leakTypes` changes
 * (e.g. once the report's ranked leaks load) so trends stay in sync with what's actually shown.
 */
export function useLeakTrends(
  db: ChessLeakDatabase,
  username: string | null,
  leakTypes: LeakType[],
  bucketSize: number = TREND_BUCKET_SIZE,
): LeakTrendsState {
  const [state, setState] = useState<LeakTrendsState>({ loading: true, trends: [] })
  const leakTypesKey = leakTypes.join('|')

  useEffect(() => {
    if (!username || leakTypes.length === 0) {
      setState({ loading: false, trends: [] })
      return
    }

    let disposed = false
    async function load() {
      const games = await buildGameLeakInputsForUser(db, username as string)
      if (disposed) return
      setState({ loading: false, trends: trendsFor(games, leakTypes, bucketSize) })
    }
    void load()

    return () => {
      disposed = true
    }
    // leakTypes is captured via leakTypesKey (stable string) to avoid re-running on every
    // render when the caller passes a fresh array literal with the same contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, username, leakTypesKey, bucketSize])

  return state
}

// Hook driving the leak report screen (T013).
// Loads persisted games + the active profile, computes leaks via the wire.ts
// seam (T029's explicit recommendation — do not re-derive GameLeakInput or
// call diagnosis internals directly), and re-polls while analysis is still
// running in the background so the report reflects live data (this task's
// acceptance criterion). Kept out of src/lib on purpose: this is UI-lifecycle
// glue (polling, React state), not pure diagnosis logic.
import { useEffect, useRef, useState } from 'react'
import type { RankedLeaks } from '../../lib/diagnosis/rank'
import { computeLeaksForUser } from '../../lib/diagnosis/wire'
import { generateDrillsForUser } from '../../lib/drills/generate'
import { countGames, getAllGameIds, getGame, getGameIdsByStatus, getProfile, type ChessLeakDatabase } from '../../lib/db'

/** Report unlocks once this many games have a finished (deep) analysis pass (docs/PRODUCT.md screen 2/3). */
export const REPORT_MIN_ANALYZED_GAMES = 25

/** Re-poll interval while analysis is still running, so the report stays live without a manual refresh. */
const POLL_INTERVAL_MS = 5000

export interface ReportDataBasis {
  gamesAnalyzed: number
  totalGames: number
  earliestEndTime?: number
  latestEndTime?: number
  rating?: number
}

export interface ReportState {
  loading: boolean
  /** True once analysis has finished at least `REPORT_MIN_ANALYZED_GAMES` games. */
  hasEnoughData: boolean
  /** True while the background pipeline still has unanalyzed games (drives "still updating" messaging). */
  analysisInProgress: boolean
  leaks: RankedLeaks | undefined
  basis: ReportDataBasis
}

async function loadDataBasis(db: ChessLeakDatabase, username: string): Promise<ReportDataBasis> {
  const gameIds = await getAllGameIds(db)
  let earliestEndTime: number | undefined
  let latestEndTime: number | undefined
  for (const id of gameIds) {
    const record = await getGame(db, id)
    if (!record) continue
    if (earliestEndTime === undefined || record.endTime < earliestEndTime) earliestEndTime = record.endTime
    if (latestEndTime === undefined || record.endTime > latestEndTime) latestEndTime = record.endTime
  }
  const profile = await getProfile(db, username)
  const totalGames = await countGames(db)
  return {
    gamesAnalyzed: 0, // filled in by caller (needs the analysisState count too)
    totalGames,
    ...(earliestEndTime !== undefined ? { earliestEndTime } : {}),
    ...(latestEndTime !== undefined ? { latestEndTime } : {}),
    ...(profile?.rating !== undefined ? { rating: profile.rating } : {}),
  }
}

/**
 * Loads the report for `username`: data basis (games/date range/rating) plus
 * ranked + collecting leaks via `computeLeaksForUser`. Polls every
 * `POLL_INTERVAL_MS` while analysis is still in progress so the report
 * updates live; stops polling once every game is done.
 */
export function useReport(db: ChessLeakDatabase, username: string | null): ReportState {
  const [state, setState] = useState<ReportState>({
    loading: true,
    hasEnoughData: false,
    analysisInProgress: false,
    leaks: undefined,
    basis: { gamesAnalyzed: 0, totalGames: 0 },
  })

  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    if (!username) {
      setState((prev) => ({ ...prev, loading: false }))
      return
    }

    let disposed = false

    async function refresh() {
      const [doneIds, basis] = await Promise.all([
        getGameIdsByStatus(db, 'done'),
        loadDataBasis(db, username as string),
      ])
      if (disposed) return

      const gamesAnalyzed = doneIds.length
      const hasEnoughData = gamesAnalyzed >= REPORT_MIN_ANALYZED_GAMES
      const analysisInProgress = gamesAnalyzed < basis.totalGames

      let leaks: RankedLeaks | undefined
      if (hasEnoughData) {
        leaks = await computeLeaksForUser(db, username as string, basis.rating ?? 0)
        // Drill generation is the natural next step after leak recompute
        // (T015's "generation runs after leak recompute" AC, T030's wiring
        // task) — same seam, run right after leaks so /drills has cards for
        // any user who visits /report. Swallow errors here (see catch below);
        // a drill-generation failure shouldn't blank the report.
        try {
          await generateDrillsForUser(db, username as string)
        } catch {
          // Conservative: drill generation is best-effort here; the drills
          // screen has its own trigger (useDrillSession) as a fallback for
          // users who skip /report entirely.
        }
      }
      if (disposed) return

      setState({
        loading: false,
        hasEnoughData,
        analysisInProgress,
        leaks,
        basis: { ...basis, gamesAnalyzed },
      })

      if (analysisInProgress) {
        timerRef.current = setTimeout(() => void refresh(), POLL_INTERVAL_MS)
      }
    }

    void refresh()

    return () => {
      disposed = true
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [db, username])

  return state
}

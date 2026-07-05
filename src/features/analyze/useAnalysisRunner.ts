// Hook driving the analysis pipeline for the analyze screen (T009).
// Owns the Engine + AnalysisPipeline lifecycle: starts on mount, resumes from
// analysisState (persistence per ARCHITECTURE.md), pauses while the tab is
// hidden (engine misbehaves in the background per T007/T008 worker model),
// and reports progress/ETA/early-signal counts to the UI.
//
// Kept out of src/engine and src/lib on purpose: this is UI-lifecycle glue
// (mount/unmount, visibility, React state), not pure pipeline logic — T008
// already owns and tests the pure pipeline in src/engine/pipeline.ts.
import { useEffect, useRef, useState } from 'react'
import { createEngine, type Engine } from '../../engine'
import { createAnalysisPipeline, type AnalysisPipeline } from '../../engine/pipeline'
import { countGames, getGameIdsByStatus, type ChessLeakDatabase } from '../../lib/db'

/** Games analyzed at or above this count unlock "view early report" (docs/PRODUCT.md screen 2). */
export const EARLY_REPORT_UNLOCK_COUNT = 25

export interface AnalysisRunnerState {
  /** Total games imported and eligible for analysis. */
  totalGames: number
  /** Games whose pipeline has reached 'done'. */
  analyzedGames: number
  /** Games that have at least a shallow pass (early-signal basis). */
  shallowDoneGames: number
  /** Measured average seconds/game across games completed this run; 0 until the first completes. */
  avgSecondsPerGame: number
  /** Estimated seconds remaining, derived only from measured timing — undefined until we have a measurement. */
  etaSeconds: number | undefined
  /** True once every game reaches 'done' (or there were zero games to analyze). */
  complete: boolean
  /** True while the pipeline is paused because the tab is hidden. */
  pausedForVisibility: boolean
  /** Games analyzed is high enough to unlock the early report view. */
  earlyReportUnlocked: boolean
}

/**
 * Starts (or resumes) the analysis pipeline for every stored game and keeps
 * `AnalysisRunnerState` in sync. Pauses the pipeline while `document` is
 * hidden and resumes when it becomes visible again — analysis continuing to
 * churn the CPU in a background tab is the "engine misbehaves" case the task
 * calls out. Persistence is handled entirely by the pipeline/db layer (T008),
 * so unmounting and remounting (tab close + reopen) resumes visibly from
 * `analysisState` without this hook doing anything extra.
 */
export function useAnalysisRunner(db: ChessLeakDatabase): AnalysisRunnerState {
  const [state, setState] = useState<AnalysisRunnerState>({
    totalGames: 0,
    analyzedGames: 0,
    shallowDoneGames: 0,
    avgSecondsPerGame: 0,
    etaSeconds: undefined,
    complete: false,
    pausedForVisibility: false,
    earlyReportUnlocked: false,
  })

  const pipelineRef = useRef<AnalysisPipeline | null>(null)
  const engineRef = useRef<Engine | null>(null)

  useEffect(() => {
    let disposed = false
    const engine = createEngine()
    const pipeline = createAnalysisPipeline(db, engine)
    engineRef.current = engine
    pipelineRef.current = pipeline

    async function refreshCounts() {
      const [total, doneIds, shallowIds] = await Promise.all([
        countGames(db),
        getGameIdsByStatus(db, 'done'),
        getGameIdsByStatus(db, 'shallow-done'),
      ])
      if (disposed) return
      setState((prev) => {
        const analyzedGames = doneIds.length
        const shallowDoneGames = analyzedGames + shallowIds.length
        return {
          ...prev,
          totalGames: total,
          analyzedGames,
          shallowDoneGames,
          earlyReportUnlocked: analyzedGames >= EARLY_REPORT_UNLOCK_COUNT || prev.earlyReportUnlocked,
        }
      })
    }

    function onGameComplete({
      completed,
      total,
      avgSecondsPerGame,
    }: {
      completed: number
      total: number
      avgSecondsPerGame: number
    }) {
      if (disposed) return
      const remaining = Math.max(total - completed, 0)
      setState((prev) => ({
        ...prev,
        totalGames: total,
        analyzedGames: completed,
        shallowDoneGames: Math.max(prev.shallowDoneGames, completed),
        avgSecondsPerGame,
        etaSeconds: avgSecondsPerGame > 0 ? remaining * avgSecondsPerGame : prev.etaSeconds,
        complete: completed >= total,
        earlyReportUnlocked: completed >= EARLY_REPORT_UNLOCK_COUNT || prev.earlyReportUnlocked,
      }))
    }

    function onShallowDone() {
      void refreshCounts()
    }

    function runPipeline() {
      void pipeline
        .analyzeAll({ onShallowDone, onGameComplete })
        .then(() => {
          if (disposed) return
          void refreshCounts()
        })
        .catch(() => {
          // Engine crash mid-run: ARCHITECTURE.md says restart worker and
          // resume from analysisState. Surfacing a retry affordance is
          // future work (out of this task's early-signal scope); the
          // pipeline's own resumability means the next mount picks up where
          // it left off, so we stop silently rather than blanking the screen.
        })
    }

    void refreshCounts()
    runPipeline()

    function handleVisibilityChange() {
      if (document.hidden) {
        pipeline.pause()
        setState((prev) => ({ ...prev, pausedForVisibility: true }))
      } else {
        pipeline.resume()
        setState((prev) => ({ ...prev, pausedForVisibility: false }))
        // resume() only clears the pause flag; a paused run's analyzeAll()
        // call already returned once shouldContinue() went false, so
        // re-invoke it to keep driving the loop.
        runPipeline()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      pipeline.stop()
      engine.dispose()
    }
  }, [db])

  return state
}

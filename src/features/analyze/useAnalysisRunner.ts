// Hook driving the analysis pipeline for the analyze screen (T009, hardened by T034).
// Owns the Engine + AnalysisPipeline lifecycle: starts on mount, resumes from
// analysisState (persistence per ARCHITECTURE.md), pauses while the tab is
// hidden (engine misbehaves in the background per T007/T008 worker model),
// and reports progress/ETA/early-signal counts to the UI.
//
// Kept out of src/engine and src/lib on purpose: this is UI-lifecycle glue
// (mount/unmount, visibility, React state), not pure pipeline logic — T008
// already owns and tests the pure pipeline in src/engine/pipeline.ts.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createEngine, type Engine } from '../../engine'
import { createAnalysisPipeline, type AnalysisPipeline } from '../../engine/pipeline'
import { countGames, getGameIdsByStatus, type ChessLeakDatabase } from '../../lib/db'

/** Games analyzed at or above this count unlock "view early report" (docs/PRODUCT.md screen 2). */
export const EARLY_REPORT_UNLOCK_COUNT = 25

/** A human-readable failure the UI can show with a retry action (T034 AC). */
export type AnalysisErrorKind = 'stalled' | 'engine-crashed'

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
  /**
   * Set when the pipeline has visibly failed: stalled (no eval progress for
   * STALL_WATCHDOG_MS while running) or the engine crashed/failed to init.
   * `undefined` means healthy. Call `retry()` to clear this and resume.
   */
  error: AnalysisErrorKind | undefined
  /** Retries a stalled or crashed pipeline: disposes the old engine/worker and starts fresh, resuming from analysisState. */
  retry: () => void
}

/**
 * Starts (or resumes) the analysis pipeline for every stored game and keeps
 * `AnalysisRunnerState` in sync. Pauses the pipeline while `document` is
 * hidden and resumes when it becomes visible again — analysis continuing to
 * churn the CPU in a background tab is the "engine misbehaves" case the task
 * calls out. Persistence is handled entirely by the pipeline/db layer (T008),
 * so unmounting and remounting (tab close + reopen) resumes visibly from
 * `analysisState` without this hook doing anything extra.
 *
 * T034 hardening: a stall watchdog (engine/pipeline.ts) and engine crash/init
 * failures now surface as a visible `error` state with a `retry()` action,
 * instead of a permanently silent "0 analyzed / Estimating…" or a swallowed
 * `.catch()`. `retry()` fully re-creates the Engine (a fresh Worker) rather
 * than trying to resume the same possibly-wedged one.
 */
export function useAnalysisRunner(db: ChessLeakDatabase): AnalysisRunnerState {
  const [state, setState] = useState<Omit<AnalysisRunnerState, 'retry'>>({
    totalGames: 0,
    analyzedGames: 0,
    shallowDoneGames: 0,
    avgSecondsPerGame: 0,
    etaSeconds: undefined,
    complete: false,
    pausedForVisibility: false,
    earlyReportUnlocked: false,
    error: undefined,
  })

  const pipelineRef = useRef<AnalysisPipeline | null>(null)
  const engineRef = useRef<Engine | null>(null)
  // Bumping this remounts the effect below, tearing down the old engine/pipeline and starting a
  // fresh one — the mechanism behind retry().
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => {
    setState((prev) => ({ ...prev, error: undefined }))
    setAttempt((n) => n + 1)
  }, [])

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

    function onStall() {
      if (disposed) return
      setState((prev) => ({ ...prev, error: 'stalled' }))
    }

    function runPipeline() {
      void pipeline
        .analyzeAll({ onShallowDone, onGameComplete, onStall })
        .then(() => {
          if (disposed) return
          void refreshCounts()
        })
        .catch(() => {
          // Engine crash mid-run (worker terminated, init failed, etc): surface a visible,
          // human-readable error with a retry action instead of silently stopping (T034 AC) —
          // ARCHITECTURE.md's "restart worker, resume from analysisState" recovery path is what
          // retry() below does, but the user must be told it's needed rather than staring at a
          // progress bar that quietly stopped moving.
          if (disposed) return
          setState((prev) => (prev.error ? prev : { ...prev, error: 'engine-crashed' }))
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
  }, [db, attempt])

  return { ...state, retry }
}

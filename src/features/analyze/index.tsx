// Analysis progress screen (T009).
// UX per docs/PRODUCT.md screen 2: progress bar + ETA, early signals as
// evidence accumulates, an early-exit "view early report" link at 25 games,
// and visible persistence (leaving and returning resumes from where the
// pipeline left off — analysisState in IndexedDB is the source of truth, see
// docs/ARCHITECTURE.md).
//
// Early signals: T012 (leak aggregation) has not landed yet, so this screen
// degrades to a games-analyzed count only, per this task's Context note. Once
// T010/T012 land, swap the "collecting evidence" card below for real leak
// signals without touching the progress/ETA/unlock logic in useAnalysisRunner.
import { Link } from 'react-router-dom'
import { Screen } from '../../app/Screen'
import { db } from '../../lib/db'
import { EARLY_REPORT_UNLOCK_COUNT, useAnalysisRunner } from './useAnalysisRunner'

function formatEta(etaSeconds: number | undefined): string {
  if (etaSeconds === undefined) return 'Estimating…'
  if (etaSeconds < 60) return '< 1 min remaining'
  const minutes = Math.round(etaSeconds / 60)
  return `~${minutes} min remaining`
}

function errorMessage(kind: 'stalled' | 'engine-crashed'): string {
  if (kind === 'stalled') {
    return "Analysis hasn't made progress in a while and may be stuck."
  }
  return 'The chess engine crashed or failed to start.'
}

export default function AnalyzeScreen() {
  const {
    totalGames,
    analyzedGames,
    shallowDoneGames,
    etaSeconds,
    complete,
    pausedForVisibility,
    earlyReportUnlocked,
    error,
    retry,
  } = useAnalysisRunner(db)

  const percent = totalGames > 0 ? Math.min(100, Math.round((analyzedGames / totalGames) * 100)) : 0

  return (
    <Screen title="Analyze">
      <h1 className="text-xl font-semibold">Analyzing your games</h1>
      <p className="mt-2 text-slate-400">
        Running Stockfish on every game right in your browser. This can take a few minutes — you can
        close this tab and come back any time; progress is saved as it happens.
      </p>

      <div className="mt-6">
        <div
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-3 w-full overflow-hidden rounded-full bg-slate-800"
        >
          <div
            className="h-full rounded-full bg-emerald-500 transition-[width]"
            style={{ width: `${percent}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-sm text-slate-400">
          <span>
            {totalGames === 0
              ? 'Waiting for games to import…'
              : `${analyzedGames} of ${totalGames} games analyzed`}
          </span>
          <span>{complete ? 'Done' : error ? 'Stopped' : formatEta(etaSeconds)}</span>
        </div>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-red-800 bg-red-950/50 p-4" role="alert">
          <p className="text-sm text-red-300">{errorMessage(error)}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-3 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-500"
          >
            Retry
          </button>
        </div>
      )}

      {!error && pausedForVisibility && (
        <p className="mt-3 text-sm text-amber-400" role="status">
          Paused while this tab is in the background. It will resume automatically when you come
          back.
        </p>
      )}

      <div className="mt-6 rounded-lg border border-slate-800 bg-slate-800/50 p-4">
        <h2 className="text-sm font-semibold text-slate-200">Early signals</h2>
        {shallowDoneGames === 0 ? (
          <p className="mt-1 text-sm text-slate-400">Collecting evidence…</p>
        ) : (
          <p className="mt-1 text-sm text-slate-400">
            {shallowDoneGames} game{shallowDoneGames === 1 ? '' : 's'} scanned so far. Leak signals
            will appear here once enough evidence has accumulated.
          </p>
        )}
      </div>

      <div className="mt-6">
        {earlyReportUnlocked ? (
          <Link
            to="/report"
            className="inline-block rounded-lg bg-emerald-500 px-4 py-2 font-medium text-slate-900 transition-colors hover:bg-emerald-400"
          >
            View early report
          </Link>
        ) : (
          <p className="text-sm text-slate-500">
            The report unlocks after {EARLY_REPORT_UNLOCK_COUNT} games are analyzed (
            {Math.max(EARLY_REPORT_UNLOCK_COUNT - analyzedGames, 0)} to go) — analysis keeps running
            in the background.
          </p>
        )}
      </div>
    </Screen>
  )
}

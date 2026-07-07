// Leak report screen (T013; reporting floor/no-cap revision T037).
// UX per docs/PRODUCT.md screen 3 and the "Confidence, not silence" product
// principle: every reported leak (at or above the 2-sample reporting floor)
// renders as a ranked card with plain-language name, specific evidence count,
// estimated Elo cost, and confidence — no top-3 cutoff. The first
// `TOP_EMPHASIS_COUNT` cards keep extra visual weight so the "oh no, that is
// exactly what I do moment" still lands at the top of a longer list.
// Below-full-confidence leaks (below `minSample` but at/above the floor) show
// an "early signal" badge with their exact sample count rather than being
// hidden. Every claim is auditable: the header states the data basis
// (games/date range/rating) and each card shows its own evidence line.
// Only single-sample detections collapse into "collecting evidence" per the
// taxonomy's reporting-floor spec. Evidence position rendering is T014's
// scope (tap-through only stubs the route here). Trends over time (T020)
// render below the ranked cards via `TrendsSection`, scoped to the top 3
// leaks only (a chart-density choice, independent of the report's own cap).
import { Link } from 'react-router-dom'
import { Screen } from '../../app/Screen'
import { useAppStore } from '../../app/store'
import { db } from '../../lib/db'
import type { Leak } from '../../lib/diagnosis/rank'
import { copyForLeakType } from './copy'
import { dateRangeLabel, earlySignalLabel, evidenceLine } from './evidenceLine'
import { SyncStatusBar } from './SyncStatus'
import { TrendsSection } from './trends/TrendsSection'
import { useLeakTrends } from './trends/useLeakTrends'
import { REPORT_MIN_ANALYZED_GAMES, useReport } from './useReport'
import { useSyncStatus } from './useSyncStatus'

const CONFIDENCE_LABEL: Record<Leak['confidenceTier'], string> = {
  high: 'High confidence',
  medium: 'Medium confidence',
  low: 'Low confidence',
}

const CONFIDENCE_BADGE_CLASS: Record<Leak['confidenceTier'], string> = {
  high: 'bg-emerald-500/20 text-emerald-300',
  medium: 'bg-amber-500/20 text-amber-300',
  low: 'bg-slate-500/20 text-slate-300',
}

function EloBadge({ eloCost }: { eloCost: number }) {
  return (
    <span className="inline-flex items-center rounded-full bg-rose-500/20 px-2 py-0.5 text-xs font-semibold text-rose-300">
      ≈{Math.round(eloCost)} Elo
    </span>
  )
}

function ConfidenceBadge({ tier }: { tier: Leak['confidenceTier'] }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${CONFIDENCE_BADGE_CLASS[tier]}`}>
      {CONFIDENCE_LABEL[tier]}
    </span>
  )
}

/** Cards at the top of the ranked list (rank 1-3) keep extra visual emphasis (T037 AC). */
const TOP_EMPHASIS_COUNT = 3

function EarlySignalBadge({ leak }: { leak: Leak }) {
  if (!leak.earlySignal) return null
  return (
    <span className="inline-flex items-center rounded-full bg-sky-500/20 px-2 py-0.5 text-xs font-semibold text-sky-300">
      {earlySignalLabel(leak)}
    </span>
  )
}

function LeakCard({ leak, rank }: { leak: Leak; rank: number }) {
  const copy = copyForLeakType(leak.leakType)
  const emphasized = rank <= TOP_EMPHASIS_COUNT
  return (
    <Link
      to={`/report/${encodeURIComponent(leak.leakType)}`}
      className={`block rounded-lg border p-4 transition-colors hover:border-emerald-500/50 ${
        emphasized
          ? 'border-slate-700 bg-slate-800/70 shadow-md shadow-black/20'
          : 'border-slate-800 bg-slate-800/50'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            #{rank}
          </span>
          <h3 className="mt-0.5 text-base font-semibold text-slate-100">{copy.name}</h3>
        </div>
        <EloBadge eloCost={leak.eloCost} />
      </div>
      <p className="mt-2 text-sm text-slate-400">{copy.description}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500">{evidenceLine(leak)}</span>
        <ConfidenceBadge tier={leak.confidenceTier} />
        <EarlySignalBadge leak={leak} />
      </div>
    </Link>
  )
}

function CollectingRow({ leak }: { leak: Leak }) {
  const copy = copyForLeakType(leak.leakType)
  return (
    <li className="flex items-center justify-between gap-3 border-b border-slate-800 py-2 last:border-b-0">
      <div>
        <p className="text-sm font-medium text-slate-200">{copy.name}</p>
        <p className="text-xs text-slate-500">{evidenceLine(leak)}</p>
      </div>
    </li>
  )
}

function CollectingEvidenceSection({ leaks }: { leaks: Leak[] }) {
  if (leaks.length === 0) return null
  return (
    <details className="mt-6 rounded-lg border border-slate-800 bg-slate-800/30 p-4">
      <summary className="cursor-pointer text-sm font-semibold text-slate-300">
        Collecting evidence ({leaks.length})
      </summary>
      <p className="mt-2 text-xs text-slate-500">
        Only a single occurrence so far — keep playing and analyzing to surface these in the ranked report.
      </p>
      <ul className="mt-3">
        {leaks.map((leak) => (
          <CollectingRow key={leak.leakType} leak={leak} />
        ))}
      </ul>
    </details>
  )
}

function ReportHeader({
  gamesAnalyzed,
  totalGames,
  earliestEndTime,
  latestEndTime,
  rating,
  analysisInProgress,
}: {
  gamesAnalyzed: number
  totalGames: number
  earliestEndTime?: number
  latestEndTime?: number
  rating?: number
  analysisInProgress: boolean
}) {
  const rangeLabel =
    earliestEndTime !== undefined && latestEndTime !== undefined
      ? dateRangeLabel(earliestEndTime, latestEndTime)
      : undefined

  return (
    <div className="mt-1">
      <h1 className="text-xl font-semibold">Your leak report</h1>
      <p className="mt-1 text-sm text-slate-400">
        {gamesAnalyzed} game{gamesAnalyzed === 1 ? '' : 's'} analyzed
        {rangeLabel ? ` · ${rangeLabel}` : ''}
        {rating !== undefined ? ` · ${rating} rating` : ''}
      </p>
      {analysisInProgress && (
        <p className="mt-1 text-xs text-emerald-400" role="status">
          Still analyzing {totalGames - gamesAnalyzed} more game{totalGames - gamesAnalyzed === 1 ? '' : 's'}{' '}
          in the background — this report updates automatically.
        </p>
      )}
    </div>
  )
}

export default function ReportScreen() {
  const username = useAppStore((s) => s.username)
  const { loading, hasEnoughData, analysisInProgress, leaks, basis } = useReport(db, username)
  const syncStatus = useSyncStatus(db, username)
  const top3LeakTypes = (leaks?.ranked ?? []).slice(0, 3).map((l) => l.leakType)
  const { trends } = useLeakTrends(db, username, top3LeakTypes)

  if (loading) {
    return (
      <Screen title="Report">
        <p className="mt-6 text-slate-400">Loading…</p>
      </Screen>
    )
  }

  if (!username) {
    return (
      <Screen title="Report">
        <h1 className="text-xl font-semibold">Your leak report</h1>
        <p className="mt-2 text-slate-400">
          No active profile yet. Head to Start and enter a Chess.com username to begin.
        </p>
      </Screen>
    )
  }

  if (!hasEnoughData) {
    return (
      <Screen title="Report">
        <h1 className="text-xl font-semibold">Your leak report</h1>
        <p className="mt-2 text-slate-400">
          {basis.gamesAnalyzed} of {REPORT_MIN_ANALYZED_GAMES} games analyzed. The report unlocks once{' '}
          {REPORT_MIN_ANALYZED_GAMES} games are analyzed — analysis keeps running in the background.
        </p>
        <Link
          to="/analyze"
          className="mt-4 inline-block rounded-lg bg-emerald-500 px-4 py-2 font-medium text-slate-900 transition-colors hover:bg-emerald-400"
        >
          View analysis progress
        </Link>
        <SyncStatusBar syncStatus={syncStatus} />
      </Screen>
    )
  }

  const ranked = leaks?.ranked ?? []
  const collecting = leaks?.collecting ?? []

  return (
    <Screen title="Report">
      <ReportHeader
        gamesAnalyzed={basis.gamesAnalyzed}
        totalGames={basis.totalGames}
        earliestEndTime={basis.earliestEndTime}
        latestEndTime={basis.latestEndTime}
        rating={basis.rating}
        analysisInProgress={analysisInProgress}
      />

      <SyncStatusBar syncStatus={syncStatus} />

      {ranked.length === 0 ? (
        <p className="mt-6 text-sm text-slate-400">
          No leaks have crossed the reporting threshold yet — check "collecting evidence" below.
        </p>
      ) : (
        <div className="mt-6 space-y-3">
          {ranked.map((leak, i) => (
            <LeakCard key={leak.leakType} leak={leak} rank={i + 1} />
          ))}
        </div>
      )}

      <CollectingEvidenceSection leaks={collecting} />

      <TrendsSection trends={trends} />
    </Screen>
  )
}

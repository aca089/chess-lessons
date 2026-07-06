// Leak trends over time (T020, docs/PRODUCT.md's "measure inputs, not Elo"
// principle): for each reported leak, shows whether its rate is actually
// closing across rolling 10-game buckets of the player's full history.
// Suppressed per-leak until >= MIN_TREND_BUCKETS buckets of data exist
// ("keep playing — trends unlock at 30 games", this task's own AC number:
// MIN_TREND_BUCKETS * TREND_BUCKET_SIZE = 3 * 10 = 30).
import { MIN_TREND_BUCKETS, trendDirection } from '../../../lib/diagnosis'
import { copyForLeakType } from '../copy'
import { Sparkline } from './Sparkline'
import { TREND_BUCKET_SIZE, type LeakTrend } from './useLeakTrends'

const DIRECTION_LABEL: Record<'improving' | 'steady' | 'worsening', string> = {
  improving: 'Improving',
  steady: 'Steady',
  worsening: 'Worsening',
}

/** Text-only direction badge — color is a bonus cue, never the only signal (accessibility AC). */
const DIRECTION_CLASS: Record<'improving' | 'steady' | 'worsening', string> = {
  improving: 'text-emerald-400',
  steady: 'text-slate-400',
  worsening: 'text-rose-400',
}

function formatRate(rate: number): string {
  return rate.toFixed(1)
}

function TrendRow({ trend }: { trend: LeakTrend }) {
  const { leakType, buckets } = trend
  if (buckets.length < MIN_TREND_BUCKETS) return null

  const direction = trendDirection(buckets)
  if (!direction) return null

  const copy = copyForLeakType(leakType)
  const latest = buckets[buckets.length - 1]

  return (
    <li className="flex items-center justify-between gap-3 border-b border-slate-800 py-2 last:border-b-0">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-slate-200">{copy.name}</p>
        <p className={`text-xs font-semibold ${DIRECTION_CLASS[direction]}`}>
          {DIRECTION_LABEL[direction]}
          {latest ? ` · ${formatRate(latest.rate)} per game (last ${TREND_BUCKET_SIZE} games)` : ''}
        </p>
      </div>
      <div className="flex shrink-0 items-center text-slate-400">
        <Sparkline buckets={buckets} />
      </div>
    </li>
  )
}

export function TrendsSection({ trends }: { trends: LeakTrend[] }) {
  const unlockedTrends = trends.filter((t) => t.buckets.length >= MIN_TREND_BUCKETS)

  if (trends.length === 0) return null

  if (unlockedTrends.length === 0) {
    return (
      <div className="mt-6 rounded-lg border border-slate-800 bg-slate-800/30 p-4">
        <h2 className="text-sm font-semibold text-slate-300">Trends</h2>
        <p className="mt-1 text-xs text-slate-500">
          Keep playing — trends unlock at {MIN_TREND_BUCKETS * TREND_BUCKET_SIZE} games.
        </p>
      </div>
    )
  }

  return (
    <div className="mt-6 rounded-lg border border-slate-800 bg-slate-800/30 p-4">
      <h2 className="text-sm font-semibold text-slate-300">Trends</h2>
      <p className="mt-1 text-xs text-slate-500">
        Rate per {TREND_BUCKET_SIZE} games, oldest to most recent.
      </p>
      <ul className="mt-2">
        {trends.map((trend) => (
          <TrendRow key={trend.leakType} trend={trend} />
        ))}
      </ul>
    </div>
  )
}

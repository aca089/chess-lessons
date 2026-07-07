// Leak trends over time (T020): per-leak rate across rolling buckets of the
// player's full game history, so a user can see whether a leak is actually
// closing rather than just its most-recent-vs-previous delta (T018's
// `computeDeltas`). No React/DB imports here (see AGENTS.md conventions);
// pure over the same `GameLeakInput[]` shape leak aggregation and deltas
// already consume (src/lib/diagnosis/leaks.ts's `detectLeaks`).
//
// Rate basis: same "events per game" (leaks 1-4) vs "games-affected per
// game" (leaks 5-8) split `deltas.ts` uses, since it's the same taxonomy
// min-sample unit per leak type — duplicated here rather than imported from
// `deltas.ts` (a private helper there, and this module owns its own bucket
// math independently per the task's `## Files` scope). Buckets are
// non-overlapping trailing windows of `bucketSize` games (default 10, this
// task's own number, not a new taxonomy threshold), oldest-first, built from
// the *newest* `bucketSize * N` games so a partial remainder at the oldest
// end is dropped rather than reported as a short/misleading bucket.

import { baseLeakNumber, detectLeaks, type GameLeakInput, type LeakCandidate, type LeakType } from './leaks'

/** One bucket's leak rate, in chronological (oldest-first) order. */
export interface TrendBucket {
  /** `endTime` (ms epoch) of the oldest game in this bucket — labels the bucket on a timeline. */
  bucketStartDate: number
  /** Rate (events or games-affected, per game) within this bucket only. */
  rate: number
}

/** Below this fraction change (first bucket vs last bucket), a trend is reported as "steady". */
const STEADY_THRESHOLD = 0.05

/** Minimum number of buckets before a trend is meaningful enough to show (this task's own AC number). */
export const MIN_TREND_BUCKETS = 3

/** Same events-vs-games-affected sample-unit rule `leaks.ts`/`deltas.ts` use (`>= 5` on the base leak number). */
function sampleUnitIsGames(leakType: LeakType): boolean {
  return baseLeakNumber(leakType) >= 5
}

function rateFor(candidate: LeakCandidate, gamesInBucket: number): number {
  if (gamesInBucket <= 0) return 0
  const numerator = sampleUnitIsGames(candidate.leakType) ? candidate.gamesAffected : candidate.events.length
  return numerator / gamesInBucket
}

/**
 * `computeTrend(games, leakType, bucketSize=10) -> TrendBucket[]` per the task's acceptance
 * criteria. `games` need not be pre-sorted — this sorts newest-first internally, takes as many
 * complete trailing buckets of `bucketSize` games as the history supports (dropping any leftover
 * older remainder), then returns them oldest-first for charting/reading order. Each bucket's rate
 * only reflects that bucket's own games (no independent min-sample gate per bucket — that would
 * make thin early history invisible; `MIN_TREND_BUCKETS` / `trendDirection` below gate the overall
 * series on "enough buckets exist", the same "evidence or silence" spirit as `computeDeltas`
 * applied at the series level instead of per-point).
 *
 * NOTE (T037): `MIN_TREND_BUCKETS` and the per-bucket rate math are intentionally unrelated to
 * `REPORTING_FLOOR` (the report's new 2-sample floor, `rank.ts`/`leaks.ts`) — a trend claims a
 * leak is *changing over time*, which needs a longer, stabler baseline than a claim the leak
 * merely exists. Do not lower these thresholds to match the reporting floor.
 */
export function computeTrend(games: GameLeakInput[], leakType: LeakType, bucketSize = 10): TrendBucket[] {
  if (bucketSize <= 0) return []
  const newestFirst = [...games].sort((a, b) => b.endTime - a.endTime)
  const bucketCount = Math.floor(newestFirst.length / bucketSize)
  if (bucketCount === 0) return []

  const buckets: TrendBucket[] = []
  for (let i = 0; i < bucketCount; i++) {
    const bucketGames = newestFirst.slice(i * bucketSize, (i + 1) * bucketSize)
    const candidates = detectLeaks(bucketGames)
    const candidate = candidates.find((c) => c.leakType === leakType)
    const rate = candidate ? rateFor(candidate, bucketGames.length) : 0
    // Oldest game's endTime in this bucket (bucketGames is newest-first, so the last entry is oldest).
    const oldestGame = bucketGames[bucketGames.length - 1]
    buckets.push({ bucketStartDate: oldestGame ? oldestGame.endTime : 0, rate })
  }

  // Buckets were built newest-first; return oldest-first (chronological reading/charting order).
  return buckets.reverse()
}

export type TrendDirection = 'improving' | 'steady' | 'worsening'

/**
 * Direction annotation for a trend series: compares the oldest bucket's rate to the newest
 * bucket's rate (the same "compare two endpoints" shape `computeDeltas` uses between its two
 * windows, generalized to the first/last of a longer series). `undefined` when there aren't
 * enough buckets yet (`MIN_TREND_BUCKETS`) — callers should suppress the trend entirely rather
 * than render a direction for a too-short series.
 */
export function trendDirection(buckets: TrendBucket[]): TrendDirection | undefined {
  if (buckets.length < MIN_TREND_BUCKETS) return undefined
  const first = buckets[0]
  const last = buckets[buckets.length - 1]
  if (!first || !last) return undefined
  if (first.rate <= 0) return last.rate <= 0 ? 'steady' : 'worsening'

  const percentChange = (first.rate - last.rate) / first.rate
  if (Math.abs(percentChange) < STEADY_THRESHOLD) return 'steady'
  return percentChange > 0 ? 'improving' : 'worsening'
}

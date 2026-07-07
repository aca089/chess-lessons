// Report deltas: per-leak rate change between two trailing windows of games
// (T018, docs/PRODUCT.md screen 5 — "fast-move blunders down 40% over your
// last 30 games"). No React/DB imports here (see AGENTS.md conventions);
// pure over the same `GameLeakInput[]` shape leak aggregation already
// consumes (src/lib/diagnosis/leaks.ts's `detectLeaks`), so this module
// never re-derives event extraction or motif classification itself.
//
// Rate basis: leaks 1-4 gate on raw event count (docs/reference/diagnosis-taxonomy.md),
// so their "rate" here is events per game in the window — consistent with the
// leak's own min-sample unit. Leaks 5-8 gate on games/game-pairs, so their
// rate is games-affected per game in the window. Windows are trailing
// *game* counts (`windowSize`, default 30 per the task's own AC number, not a
// new taxonomy threshold), most-recent-first: `games` must already be sorted
// oldest-first (the same order `buildGameLeakInputsForUser` produces), and
// this module reverses it internally.

import { baseLeakNumber, detectLeaks, type GameLeakInput, type LeakCandidate } from './leaks'

/** Per-leak-type rate change between the two most recent trailing windows of games. */
export interface LeakDelta {
  leakType: LeakCandidate['leakType']
  /** Rate (events or games affected, per game) in the older of the two windows. */
  previousRate: number
  /** Rate in the most recent window. */
  currentRate: number
  /** `(previousRate - currentRate) / previousRate`, i.e. positive = improved (rate went down). */
  percentChange: number
  direction: 'improved' | 'worsened' | 'steady'
  /** Games in each window — always `windowSize` unless the player has fewer games than that. */
  windowGames: number
}

/** Below this fraction change (either direction), a delta is reported as "steady" rather than noise. */
const STEADY_THRESHOLD = 0.05

/**
 * Whether a leak type's rate should be measured in games-affected (leaks 5-8,
 * which gate on games/game-pairs per the taxonomy) or raw event count (leaks
 * 1-4, which gate on events) — mirrors `leaks.ts`'s private `sampleUnitIsGames`
 * exactly (same `>= 5` boundary on the base leak number) since that helper
 * isn't exported and this module is out of `leaks.ts`'s own task scope.
 */
function sampleUnitIsGames(leakType: LeakCandidate['leakType']): boolean {
  return baseLeakNumber(leakType) >= 5
}

function rateFor(candidate: LeakCandidate, gamesInWindow: number): number {
  if (gamesInWindow <= 0) return 0
  const numerator = sampleUnitIsGames(candidate.leakType) ? candidate.gamesAffected : candidate.events.length
  return numerator / gamesInWindow
}

function directionFor(percentChange: number): LeakDelta['direction'] {
  if (Math.abs(percentChange) < STEADY_THRESHOLD) return 'steady'
  return percentChange > 0 ? 'improved' : 'worsened'
}

/**
 * `computeDeltas(games, windowSize=30) -> LeakDelta[]` per the task's acceptance criteria.
 * `games` must be sorted oldest-first (ascending `endTime`), matching
 * `buildGameLeakInputsForUser`'s contract. Compares the most recent
 * `windowSize` games (current window) against the `windowSize` games before
 * that (previous window); a leak type is only reported when *both* windows
 * independently meet that leak's own taxonomy min-sample gate (`minSample`
 * from `detectLeaks`'s candidates) — "evidence or silence" (docs/PRODUCT.md)
 * applies to deltas exactly as it does to the report itself. Leak types
 * present in only one window (e.g. a brand-new opening family) are skipped
 * rather than reported with a fabricated 0 baseline.
 *
 * NOTE (T037): this gate stays at `minSample` (the taxonomy's "full confidence at" column) even
 * though the report itself now surfaces leaks at the lower 2-sample `REPORTING_FLOOR`
 * (`rank.ts`/`leaks.ts`). This divergence is deliberate and spec-mandated — the taxonomy's
 * "Reporting floor" paragraph and "Confidence" section both say a claim that a leak *changed*
 * needs more data than a claim it *exists*. Do not "unify" this with `REPORTING_FLOOR`.
 */
export function computeDeltas(games: GameLeakInput[], windowSize = 30): LeakDelta[] {
  const newestFirst = [...games].sort((a, b) => b.endTime - a.endTime)

  const currentWindowGames = newestFirst.slice(0, windowSize)
  const previousWindowGames = newestFirst.slice(windowSize, windowSize * 2)

  if (currentWindowGames.length === 0 || previousWindowGames.length === 0) return []

  const currentCandidates = detectLeaks(currentWindowGames)
  const previousCandidates = detectLeaks(previousWindowGames)

  const previousByType = new Map(previousCandidates.map((c) => [c.leakType, c]))

  const deltas: LeakDelta[] = []
  for (const current of currentCandidates) {
    const previous = previousByType.get(current.leakType)
    if (!previous) continue

    const meetsGate = current.sampleSize >= current.minSample && previous.sampleSize >= previous.minSample
    if (!meetsGate) continue

    const currentRate = rateFor(current, currentWindowGames.length)
    const previousRate = rateFor(previous, previousWindowGames.length)

    const percentChange = previousRate > 0 ? (previousRate - currentRate) / previousRate : 0

    deltas.push({
      leakType: current.leakType,
      previousRate,
      currentRate,
      percentChange,
      direction: directionFor(percentChange),
      windowGames: currentWindowGames.length,
    })
  }

  return deltas
}

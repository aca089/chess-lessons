// Leak ranking: Elo-cost, band-weight, confidence tiers, and the ranked/collecting split.
// No React/DB-write-inside-logic imports here (persistence is wired by `computeLeaksAndPersist`
// below, which is the one function allowed to touch the db module — see AGENTS.md's
// "lib/engine have no React imports" boundary; Dexie itself is a data-layer import, not React,
// and clearDerived()+write must happen atomically per the task's acceptance criteria).
//
// Formula, band weights, and confidence tiers are the contract in
// docs/reference/diagnosis-taxonomy.md's "Ranking: estimated Elo cost" and "Confidence"
// sections — do not change thresholds here without a proposed ADR.

import type { ChessLeakDatabase } from '../db/schema'
import type { LeakRecord } from '../db/types'
import { clearDerived, putLeaks } from '../db/leaks'
import {
  REPORTING_FLOOR,
  baseLeakNumber,
  detectLeaks,
  sampleUnitIsGames,
  type GameLeakInput,
  type LeakCandidate,
} from './leaks'

export type ConfidenceTier = 'low' | 'medium' | 'high'

/** A fully ranked/scored leak, ready for the report UI (T013) or the "collecting" list. */
export interface Leak {
  leakType: LeakCandidate['leakType']
  events: LeakCandidate['events']
  gamesAffected: number
  eloCost: number
  /** `eloCost * bandWeight` — the sort key for the ranked top-N. */
  weightedEloCost: number
  confidence: number
  confidenceTier: ConfidenceTier
  earliestEndTime: number
  latestEndTime: number
  /** True once `sampleSize >= minSample` — below this, the leak is "collecting evidence" only. */
  meetsMinSample: boolean
  /** The count that gates against `minSample`/the reporting floor (events for leaks 1-4, games for leaks 5-8). */
  sampleSize: number
  /**
   * True once `sampleSize >= REPORTING_FLOOR` (2) — the gate for appearing in the ranked report at
   * all (docs/reference/diagnosis-taxonomy.md's "Reporting floor"). Below this, the leak is
   * "collecting evidence" only (single-sample detections).
   */
  meetsReportingFloor: boolean
  /**
   * True when the leak is reported but below its `minSample` full-confidence minimum — the report
   * shows this leak with an "early signal" label and its exact sample count rather than staying
   * silent (owner revision 2026-07-06).
   */
  earlySignal: boolean
  /** What `sampleSize` counts — "events" for leaks 1-4, "games" for leaks 5-8 (taxonomy's sample unit). */
  sampleUnit: 'events' | 'games'
}

/** Elo-cost ranking bands (player rating) and their per-leak-number weight multipliers (taxonomy spec). */
interface Band {
  label: string
  min: number
  max: number
  weights: Partial<Record<number, number>>
}

const BANDS: Band[] = [
  { label: 'under-1000', min: -Infinity, max: 999, weights: { 3: 1.5, 1: 1.5, 6: 0.5, 7: 0.5 } },
  { label: '1000-1400', min: 1000, max: 1399, weights: { 3: 1.2, 4: 1.2, 1: 1.2 } },
  { label: '1400-1800', min: 1400, max: 1799, weights: {} },
  { label: 'over-1800', min: 1800, max: Infinity, weights: { 6: 1.2, 7: 1.2, 5: 1.2 } },
]

/** Finds the band for a player rating, defaulting to the 1400-1800 (all x1.0) band for safety. */
function bandFor(rating: number): Band {
  return BANDS.find((b) => rating >= b.min && rating <= b.max) ?? (BANDS[2] as Band)
}

/** Band weight multiplier for a leak type at a given player rating (default 1.0, taxonomy spec). */
export function bandWeight(leakType: LeakCandidate['leakType'], rating: number): number {
  const band = bandFor(rating)
  return band.weights[baseLeakNumber(leakType)] ?? 1.0
}

/**
 * Estimated Elo cost of a leak: `pointsLostPerGame = capped-score-loss / 100 / totalGames`,
 * `eloCost = -400 * log10(1 / (0.5 + pointsLostPerGame) - 1)` (taxonomy formula).
 */
export function eloCost(candidate: LeakCandidate): number {
  if (candidate.totalGames <= 0) return 0
  const pointsLostPerGame = candidate.pointsLost / 100 / candidate.totalGames
  const denom = 1 / (0.5 + pointsLostPerGame) - 1
  // Guard the log domain: pointsLostPerGame >= 0 always keeps denom in (0, 1], so this only
  // trips on malformed input (e.g. negative pointsLost from a bug upstream) — conservative 0.
  if (denom <= 0) return 0
  return -400 * Math.log10(denom)
}

/** `confidence = min(1, sampleSize / (2 * minSample))` (taxonomy formula). */
export function confidence(candidate: LeakCandidate): number {
  if (candidate.minSample <= 0) return 1
  return Math.min(1, candidate.sampleSize / (2 * candidate.minSample))
}

/** Confidence tier: low <0.5, medium <0.8, high >=0.8 (taxonomy spec). */
export function confidenceTier(conf: number): ConfidenceTier {
  if (conf >= 0.8) return 'high'
  if (conf >= 0.5) return 'medium'
  return 'low'
}

/** Scores one raw candidate into a fully ranked `Leak`. */
export function scoreLeak(candidate: LeakCandidate, playerRating: number): Leak {
  const cost = eloCost(candidate)
  const weight = bandWeight(candidate.leakType, playerRating)
  const conf = confidence(candidate)
  return {
    leakType: candidate.leakType,
    events: candidate.events,
    gamesAffected: candidate.gamesAffected,
    eloCost: cost,
    weightedEloCost: cost * weight,
    confidence: conf,
    confidenceTier: confidenceTier(conf),
    earliestEndTime: candidate.earliestEndTime,
    latestEndTime: candidate.latestEndTime,
    meetsMinSample: candidate.sampleSize >= candidate.minSample,
    sampleSize: candidate.sampleSize,
    meetsReportingFloor: candidate.sampleSize >= REPORTING_FLOOR,
    earlySignal: candidate.sampleSize >= REPORTING_FLOOR && candidate.sampleSize < candidate.minSample,
    sampleUnit: sampleUnitIsGames(baseLeakNumber(candidate.leakType)) ? 'games' : 'events',
  }
}

/** Ranked leaks (reporting floor met, sorted by weighted Elo cost descending) plus the collecting list. */
export interface RankedLeaks {
  ranked: Leak[]
  collecting: Leak[]
}

/**
 * `computeLeaks(gameRecords, playerRating) -> Leak[]` per the task's acceptance criteria — pure,
 * no DB access. Any leak at or above the reporting floor (2 of its sample unit) is `ranked`,
 * sorted by weighted Elo cost descending, with no top-3 cutoff — below its `minSample`
 * full-confidence minimum it carries `earlySignal: true` instead of being hidden. Only
 * single-sample detections (below the floor) land in `collecting` (owner revision 2026-07-06,
 * docs/reference/diagnosis-taxonomy.md's "Reporting floor").
 */
export function computeLeaks(gameRecords: GameLeakInput[], playerRating: number): RankedLeaks {
  const candidates = detectLeaks(gameRecords)
  const scored = candidates.map((c) => scoreLeak(c, playerRating))
  const ranked = scored
    .filter((l) => l.meetsReportingFloor)
    .sort((a, b) => b.weightedEloCost - a.weightedEloCost)
  const collecting = scored.filter((l) => !l.meetsReportingFloor)
  return { ranked, collecting }
}

function toLeakRecord(leak: Leak, computedAt: number): Omit<LeakRecord, 'id' | 'username'> {
  return {
    leakType: leak.leakType,
    events: leak.events,
    gamesAffected: leak.gamesAffected,
    eloCost: leak.weightedEloCost,
    confidence: leak.confidence,
    computedAt,
  }
}

/**
 * Full pipeline: compute leaks, then persist via `clearDerived()` + write (always a full
 * recompute, never a patch — per the task's acceptance criteria and the ARCHITECTURE.md
 * invariant that `leaks` is cheap derived data, recomputable from scratch at any time).
 * Persists both ranked and collecting leaks so the "collecting evidence" UI (T013) has data too.
 */
export async function computeLeaksAndPersist(
  db: ChessLeakDatabase,
  username: string,
  gameRecords: GameLeakInput[],
  playerRating: number,
  now: number = Date.now(),
): Promise<RankedLeaks> {
  const result = computeLeaks(gameRecords, playerRating)
  await clearDerived(db, username)
  const allLeaks = [...result.ranked, ...result.collecting]
  await putLeaks(db, username, allLeaks.map((l) => toLeakRecord(l, now)))
  return result
}

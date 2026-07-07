// SM-2-style spaced-repetition scheduler for drill cards.
// No React imports in this module (see AGENTS.md conventions).
//
// Contract is tasks/T017-spaced-repetition.md's acceptance criteria, applied
// to the `srs: SrsState` field docs/ARCHITECTURE.md defines on `DrillCard`.
// Pure functions only: no DB access here, matching the pattern established
// by src/lib/drills/generate.ts (the DB-touching seam lives one layer up,
// wired by whichever UI hook calls these — T016's result hook per this
// task's AC).

import type { DrillCard, SrsState } from '../db/types'

/** Quality grade a drill attempt is scored at, per the task's three buckets. */
export type SrsGrade = 'failed' | 'with-hints' | 'clean'

/** Initial ease factor for a freshly generated card (task's stated default). */
export const INITIAL_EASE = 2.5

/** Floor ease can decay to on repeated failures (task's stated floor). */
export const MIN_EASE = 1.3

/** Amount ease drops on a failed attempt. */
export const EASE_PENALTY_ON_FAIL = 0.15

/** Interval (days) a failed card is scheduled at. */
export const FAILED_INTERVAL_DAYS = 1

/** Multiplier applied to interval on a "solved with hints" attempt. */
export const HINTS_INTERVAL_MULTIPLIER = 1.2

/** Interval (days) assigned to a card's first-ever clean solve. */
export const INITIAL_CLEAN_INTERVAL_DAYS = 2

/** A card graduates to `retired` once it has at least this many reps... */
export const RETIRE_MIN_REPS = 5

/** ...and its interval exceeds this many days. */
export const RETIRE_MIN_INTERVAL_DAYS = 60

/** Default cap on the number of cards `getDailyQueue` returns. */
export const DEFAULT_QUEUE_CAP = 6

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Advances one card's `srs` state after a drill attempt, per the task's
 * SM-2-style rule table:
 * - failed (grade 0): interval resets to 1 day, ease drops by 0.15 (floored
 *   at 1.3) — a hard reset so the card comes back tomorrow regardless of its
 *   prior interval.
 * - with-hints (grade 1): interval multiplies by 1.2 — a mild bump, since
 *   the user needed help but did eventually get there.
 * - clean (grade 2): interval multiplies by the (post-update) ease, unless
 *   this is the card's first-ever clean solve (reps === 0 going in), which
 *   the task pins to a fixed initial interval of 2 days rather than
 *   `0 * ease`.
 *
 * `reps` counts total attempts (of any grade) so `getDailyQueue`'s retire
 * check (reps >= 5) reflects total exposure, not just clean solves — the
 * conservative reading of "reps" absent a more specific definition in the
 * task (an SM-2 card that keeps failing has certainly still been reviewed 5
 * times).
 *
 * `now` is injectable for deterministic tests simulating weeks of reviews.
 */
export function updateSrs(card: DrillCard, grade: SrsGrade, now: number = Date.now()): SrsState {
  const prev = card.srs
  const reps = prev.reps + 1

  if (grade === 'failed') {
    const ease = Math.max(MIN_EASE, prev.ease - EASE_PENALTY_ON_FAIL)
    const interval = FAILED_INTERVAL_DAYS
    return { interval, ease, dueAt: now + interval * DAY_MS, reps }
  }

  if (grade === 'with-hints') {
    const ease = prev.ease
    // A card with no prior interval (never solved) still needs a concrete
    // bump; treat a zero/negative prior interval as the same 1-day floor a
    // fresh or just-failed card would use, then apply the multiplier.
    const baseInterval = prev.interval > 0 ? prev.interval : FAILED_INTERVAL_DAYS
    const interval = baseInterval * HINTS_INTERVAL_MULTIPLIER
    return { interval, ease, dueAt: now + interval * DAY_MS, reps }
  }

  // clean
  const ease = prev.ease
  const isFirstCleanSolve = prev.reps === 0
  const interval = isFirstCleanSolve ? INITIAL_CLEAN_INTERVAL_DAYS : prev.interval * ease
  return { interval, ease, dueAt: now + interval * DAY_MS, reps }
}

/** Whether a card has graduated out of active review, per the task's rule. */
export function isRetired(srs: SrsState): boolean {
  return srs.retired === true || (srs.reps >= RETIRE_MIN_REPS && srs.interval > RETIRE_MIN_INTERVAL_DAYS)
}

/**
 * Applies `updateSrs`, then folds in the retirement check so a card that
 * just crossed the reps/interval threshold is marked `retired` from this
 * point forward (kept in the table for stats, excluded from future queues).
 * This is the function a result hook (T016) should call after grading an
 * attempt, rather than `updateSrs` directly, so retirement is never missed.
 */
export function recordAttempt(card: DrillCard, grade: SrsGrade, now: number = Date.now()): SrsState {
  const srs = updateSrs(card, grade, now)
  return isRetired(srs) ? { ...srs, retired: true } : srs
}

/**
 * The daily review queue: every non-retired card due at or before `now`,
 * newest-mistake-first (by `playedAt` descending, per the task's ordering
 * rule), capped at `cap`. Retired cards are filtered out entirely — the
 * caller is expected to have a separate "stats" view for those, per the
 * task's "kept for stats" clause.
 */
export function getDailyQueue(cards: DrillCard[], now: number = Date.now(), cap: number = DEFAULT_QUEUE_CAP): DrillCard[] {
  return cards
    .filter((card) => !isRetired(card.srs) && card.srs.dueAt <= now)
    .sort((a, b) => b.playedAt - a.playedAt)
    .slice(0, cap)
}

/**
 * The single queue-policy entry point (T039): due game-sourced cards first (existing SRS order,
 * via `getDailyQueue` above, unchanged), then library cards topping up to `cap` when there
 * aren't enough due game-sourced cards — so the queue is never empty even for a brand-new
 * profile. `pickLibraryTopUp` is injected by the caller (`src/lib/drills/library/queue.ts`'s
 * DB-touching wiring) since ranking library candidates by "the player's current reported leaks"
 * needs the `leaks` table, which this pure module doesn't touch; this function only owns the
 * *mixing* policy (due-first, then top-up, capped) so there is exactly one place — this one —
 * that decides queue order and size, per this task's `## Files` note ("coordinate: single
 * `getDailyQueue` from T031").
 */
export function getMixedDailyQueue(
  gameSourcedCards: DrillCard[],
  pickLibraryTopUp: (remainingSlots: number) => DrillCard[],
  now: number = Date.now(),
  cap: number = DEFAULT_QUEUE_CAP,
): DrillCard[] {
  const due = getDailyQueue(gameSourcedCards, now, cap)
  const remaining = cap - due.length
  if (remaining <= 0) return due
  return [...due, ...pickLibraryTopUp(remaining)]
}

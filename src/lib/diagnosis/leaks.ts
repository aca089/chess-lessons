// Leak detection: turns per-game error events into raw leak candidates for
// all 8 taxonomy leak types. No React/DB imports (see AGENTS.md).
//
// Detection rules and min-sample gates are the contract in
// docs/reference/diagnosis-taxonomy.md's "Leak types (v1)" table — do not
// change thresholds here without a proposed ADR. Aggregation only: this
// module takes events already produced by T010 (events.ts) and T011
// (motifs/classify.ts) and groups them; it never touches raw evals or the DB.

import { Chess } from 'chess.js'
import type { ErrorEvent, GameErrorRecord } from './events'
import { classifyMotif, type Motif } from './motifs'
import { PIECE_VALUES, allPieces, applyLine, opponent, type PieceType } from './motifs/board'
import type { MaterialSignature } from './phase'

/** One evidenced occurrence backing a leak — kept minimal, always auditable via gameId+ply. */
export interface LeakEvidence {
  gameId: string
  ply: number
  [key: string]: unknown
}

/** The 8 taxonomy leak types (v1), plus one row per motif for leak #4 and per grouping key for #6/#7. */
export type LeakType =
  | 'fast-move-blunders'
  | 'time-pressure-errors'
  | 'hanging-pieces'
  | `missed-tactics:${Motif}`
  | 'conversion-failure'
  | `opening-leak:${string}`
  | `endgame-leak:${MaterialSignature}`
  | 'tilt'

/** Base taxonomy leak number (1-8) a `LeakType` belongs to — drives Elo-cost weighting/band-weights. */
export function baseLeakNumber(leakType: LeakType): number {
  if (leakType === 'fast-move-blunders') return 1
  if (leakType === 'time-pressure-errors') return 2
  if (leakType === 'hanging-pieces') return 3
  if (leakType.startsWith('missed-tactics:')) return 4
  if (leakType === 'conversion-failure') return 5
  if (leakType.startsWith('opening-leak:')) return 6
  if (leakType.startsWith('endgame-leak:')) return 7
  return 8
}

/**
 * Whether a leak type's min-sample gate (docs/reference/diagnosis-taxonomy.md) counts events
 * or games affected. Leaks 5, 6, 7 gate on games; leak 8 gates on game-pairs (also `gamesAffected`
 * here, one row per tilted game); leaks 1-4 gate on raw event count.
 *
 * Exported (as of T037) so callers outside this module (e.g. `rank.ts`'s early-signal label) can
 * ask "events or games?" without re-deriving/duplicating the `>= 5` boundary — `deltas.ts` and
 * `trends.ts` still keep their own historical copies (see implementation-notes.md's T018 deviation
 * entry); this export doesn't retroactively change those.
 */
export function sampleUnitIsGames(baseNum: number): boolean {
  return baseNum >= 5
}

/** Min sample (events for #1-4, games/game-pairs for #5-8) per taxonomy table. */
export const MIN_SAMPLE: Record<number, number> = {
  1: 5,
  2: 5,
  3: 5,
  4: 4,
  5: 4,
  6: 5,
  7: 4,
  8: 8,
}

/**
 * Reporting floor (owner revision 2026-07-06, docs/reference/diagnosis-taxonomy.md's "Reporting
 * floor" paragraph): 2 of a leak's sample unit is enough for the leak to appear in the ranked
 * report at all (labeled "early signal" below `MIN_SAMPLE`). This is a *separate*, lower gate
 * than `MIN_SAMPLE` (the "full confidence at" column) — do not conflate the two. Only a
 * single-sample detection (sampleSize < 2) is suppressed into "collecting evidence".
 *
 * Deliberately NOT applied to `deltas.ts`/`trends.ts`: those modules keep gating on each leak's
 * own `MIN_SAMPLE` (full-confidence minimum) per the taxonomy's explicit note that a claim a leak
 * *changed* needs more data than a claim it *exists* — do not unify these two gates.
 */
export const REPORTING_FLOOR = 2

/** A raw leak candidate before ranking/confidence — the aggregation output this module produces. */
export interface LeakCandidate {
  leakType: LeakType
  events: LeakEvidence[]
  gamesAffected: number
  /** Sum of capped win-probability-point losses attributable to this leak (rank.ts turns this into Elo cost). */
  pointsLost: number
  /** Total games in the player's analyzed set — the ranking denominator (taxonomy's `totalGames`). */
  totalGames: number
  /** The taxonomy min-sample count for this leak's base type. */
  minSample: number
  /** The count that gates against `minSample` — events for leaks 1-4, games for leaks 5-8. */
  sampleSize: number
  earliestEndTime: number
  latestEndTime: number
}

/** Per-game context leak detection needs beyond the error events themselves. */
export interface GameLeakInput {
  gameId: string
  endTime: number
  /** ECO code (full, e.g. "C50"); undefined if the game had none. */
  eco?: string
  /** Base time in seconds for the player's clock (taxonomy's "% of base time" checks). */
  baseSecs: number
  /** True if this game's `result` is a timeout loss (taxonomy leak #2's "losses on time" clause). */
  lostOnTime: boolean
  /** The player's own winP just before losing on time (only meaningful when `lostOnTime`). */
  winPBeforeTimeout?: number
  /**
   * Player's own winP just after the opening window (ply ~20), for leak #6's "avg winP at ply
   * 20" signal — supplied by the caller, which has access to raw per-ply evals (this module
   * only sees already-extracted events, per T010's "caller wires it" contract).
   */
  winPAtPly20?: number
  /**
   * Player's own winP at the moment the endgame phase began (first endgame-phase ply, before any
   * mistake), for leak #7's "endgame entered with winP >= 60" gate — same caller-supplied
   * pattern as `winPAtPly20`, since raw per-ply evals live outside this module's scope.
   */
  winPAtEndgameEntry?: number
  /**
   * Material signature (R-ending/pawn-ending/minor-piece/Q-ending) of the position at endgame
   * entry, for leak #7's per-signature grouping — the game-level rule ("endgame entered with winP
   * >= 60 but game not won") does not require an endgame-phase mistake/blunder event to exist, so
   * this cannot be read off an `ErrorEvent`; the caller computes it from the same endgame-entry FEN
   * used to derive `winPAtEndgameEntry` (`phase.ts`'s `materialSignature`). Games missing this
   * signal are conservatively excluded from leak #7 rather than guessed at (same pattern as
   * `winPAtEndgameEntry` itself).
   */
  endgameEntryMaterialSignature?: MaterialSignature
  /**
   * Player's own winP at the moment `reachedWinning` (events.ts) first became true — i.e. the winP
   * reading of the second of the two consecutive qualifying moves, per leak #5's "sustained 2+
   * moves" gate. Only meaningful when `errors.reachedWinning` is true; used by ADR-0007 to score
   * what was actually given up after reaching a winning position. Caller-supplied, same pattern as
   * `winPAtPly20`/`winPAtEndgameEntry`.
   */
  winPAtPeakSustained?: number
  errors: GameErrorRecord
}

const FAST_MOVE_SECS = 10
const FAST_MOVE_CLOCK_FRACTION = 0.25
const TIME_PRESSURE_CLOCK_FRACTION = 0.1
const OPENING_LEAK_WINP_THRESHOLD = 40
const OPENING_LEAK_SCORE_THRESHOLD = 0.3
const OPENING_LEAK_MIN_GAMES = 5
const ENDGAME_LEAK_WINP_THRESHOLD = 60
const TILT_BASELINE_MULTIPLIER = 1.5

/**
 * Taxonomy leak #4's tactic gate: "engine best line wins >=2 pts or mates."
 * Below this, a mistake/blunder is a positional error, not a missed tactic —
 * it must never enter `missed-tactics:*` motif classification (M1 review B3).
 */
const MISSED_TACTIC_MIN_MATERIAL_SWING = 2

/**
 * Taxonomy leak #3's material gate: "best reply wins a piece (>=3 pts)".
 */
const HANGING_PIECE_MIN_VALUE = 3

/**
 * Net material swing (in standard points) that the mover gains by playing
 * the best line from `fenBefore`, computed by applying the line and diffing
 * the mover's material-minus-opponent's-material before vs. after. This is
 * the "material" reading of the taxonomy's "wins >=2 pts" gate (the
 * alternative — reading the deep eval's cp swing — conflates positional
 * compensation with material and would let purely positional lines through;
 * material diffing is the conservative, auditable choice documented here per
 * the task context). Returns 0 if the line is empty or fails to apply.
 */
export function materialSwing(fenBefore: string, bestLine: string[]): number {
  if (bestLine.length === 0) return 0
  let before: Chess
  try {
    before = new Chess(fenBefore)
  } catch {
    return 0
  }
  const moverColor = before.turn()
  const applied = applyLine(fenBefore, bestLine)
  if (applied.positions.length === 0) return 0
  const finalPosition = applied.positions[applied.positions.length - 1] as Chess

  const netMaterial = (position: Chess): number => {
    const pieces = allPieces(position)
    const mine = pieces.filter((p) => p.color === moverColor)
    const theirs = pieces.filter((p) => p.color === opponent(moverColor))
    const sum = (list: typeof pieces) =>
      list.reduce((total, p) => total + PIECE_VALUES[p.type as PieceType], 0)
    return sum(mine) - sum(theirs)
  }

  return netMaterial(finalPosition) - netMaterial(before)
}

/** Taxonomy leak #4's gate: the best line mates, or nets the mover >=2 pts of material. */
function passesTacticGate(event: ErrorEvent): boolean {
  if (event.bestLine.length === 0) return false
  const applied = applyLine(event.fenBefore, event.bestLine)
  if (applied.endsInMate) return true
  return materialSwing(event.fenBefore, event.bestLine) >= MISSED_TACTIC_MIN_MATERIAL_SWING
}

/**
 * Taxonomy leak #3's actual detection rule: "blunder where best reply wins a
 * piece (>=3 pts) with a single capture of an undefended/underdefended
 * piece." Checked directly on the position + best line rather than proxied
 * through the motif classifier's fallback bucket (M1 review Major M1):
 *
 * 1. The key move (best line's first move) must be a capture.
 * 2. The captured piece's own value must be >=3 pts (a minor piece or more) —
 *    "wins a piece", not a pawn.
 * 3. The victim must be undefended (no recapture at all available to the
 *    victim's side at `fenBefore`) or underdefended (some recapture exists,
 *    but even after the cheapest such recapture the mover still nets >=3 pts
 *    — i.e. the defender is too weak/absent to make the trade even).
 *
 * This intentionally does not require the rest of the best line to be a
 * "single move" — engines report full continuations (e.g. a forced
 * recapture sequence) even for a plain hanging piece — only that the *win*
 * is realized by one capture, not a multi-move maneuver (fork, discovered
 * attack, etc.) that only nets material several moves later.
 */
export function isHangingPieceCapture(fenBefore: string, bestLine: string[]): boolean {
  if (bestLine.length === 0) return false
  let before: Chess
  try {
    before = new Chess(fenBefore)
  } catch {
    return false
  }
  const moverColor = before.turn()
  const victimColor = opponent(moverColor)

  let applier: Chess
  let keyMove
  try {
    applier = new Chess(fenBefore)
    keyMove = applier.move(bestLine[0] as string)
  } catch {
    return false
  }
  if (!keyMove.captured) return false // rule #1: must be a capture

  const victimValue = PIECE_VALUES[keyMove.captured as PieceType]
  if (victimValue < HANGING_PIECE_MIN_VALUE) return false // rule #2: >=3 pts

  // Rule #3: undefended or underdefended, checked at fenBefore (before the
  // capture happens) — "does the victim's side have any recapture on this
  // square?"
  const defenders = before.attackers(keyMove.to, victimColor)
  if (defenders.length === 0) return true // undefended: outright win, no recapture at all

  // Underdefended: a recapture exists, but after it the mover still nets
  // >=3 pts overall — captured victim (value V) minus the mover's own piece
  // (value A) lost to the cheapest recapture. A defender can only make the
  // trade even/favorable if it's at least as valuable as the mover's
  // attacking piece; the taxonomy's "underdefended" reading is that even the
  // best available recapture still leaves the mover >=3 pts ahead.
  const attackerValue = PIECE_VALUES[keyMove.piece as PieceType]
  return victimValue - attackerValue >= HANGING_PIECE_MIN_VALUE
}

type Hit = { game: GameLeakInput; event: ErrorEvent }

/** Capped per-event score loss, per the ranking formula's `min(drop, 100 - opposing winP floor)`. */
function cappedPointsLost(event: ErrorEvent): number {
  // "Opposing winP floor" = 0 in the absence of a lower bound signal beyond the drop itself;
  // the cap only matters when a drop would push the score below what's mathematically possible.
  return Math.min(event.drop, 100)
}

/** Chess.com per-player result strings that count as a draw for the winP-forfeited mapping. */
const DRAW_RESULTS = new Set([
  'stalemate',
  'agreed',
  'repetition',
  'insufficient',
  'timevsinsufficient',
  '50move',
])

/**
 * Maps a chess.com per-player result string to a win probability (ADR-0007): win -> 100, any draw
 * enum -> 50, anything else (loss enums: checkmated/timeout/resigned/abandoned/lose, etc.) -> 0.
 * This is the "what the game's own final result actually cashed out at" side of the winP-forfeited
 * formulas below — distinct from `winP(cp)` (ADR-0004), which converts engine centipawn scores.
 */
export function resultToWinP(result: string): number {
  if (result === 'win') return 100
  if (DRAW_RESULTS.has(result)) return 50
  return 0
}

/** A placeholder event for game-level leaks (5, 6, 7, 8) that have no single offending ply. */
function gameLevelEvent(gameId: string, ply: number, drop: number, phase: ErrorEvent['phase']): ErrorEvent {
  return {
    gameId,
    ply,
    fenBefore: '',
    userMove: '',
    bestLine: [],
    drop,
    grade: 'blunder',
    phase,
    clockBefore: 0,
    timeSpent: 0,
  }
}

/** Leak #1: blunder played in <10s with clockBefore > 25% of base time (not yet in time pressure). */
function detectFastMoveBlunders(games: GameLeakInput[]): LeakCandidate {
  const hits: Hit[] = []
  for (const game of games) {
    for (const event of game.errors.events) {
      if (event.grade !== 'blunder') continue
      if (event.timeSpent >= FAST_MOVE_SECS) continue
      if (event.clockBefore <= game.baseSecs * FAST_MOVE_CLOCK_FRACTION) continue
      hits.push({ game, event })
    }
  }
  return buildCandidate('fast-move-blunders', hits, games.length)
}

/** Leak #2: mistake+ with clockBefore < 10% of base time, plus timeouts from winP >= 50 positions. */
function detectTimePressureErrors(games: GameLeakInput[]): LeakCandidate {
  const hits: Hit[] = []
  for (const game of games) {
    for (const event of game.errors.events) {
      if (event.clockBefore < game.baseSecs * TIME_PRESSURE_CLOCK_FRACTION) {
        hits.push({ game, event })
      }
    }
    if (game.lostOnTime && (game.winPBeforeTimeout ?? 0) >= 50) {
      const lastPly =
        game.errors.events.length > 0 ? Math.max(...game.errors.events.map((e) => e.ply)) : 0
      // Per ADR-0007 (corrected): the timeout loss cashes out at winP 0, so the win probability
      // forfeited is `winPBeforeTimeout - 0 = winPBeforeTimeout` — not `100 - winPBeforeTimeout`,
      // which inverted the charge (see T028 / M1 re-review finding N1).
      hits.push({
        game,
        event: gameLevelEvent(game.gameId, lastPly, game.winPBeforeTimeout ?? 0, 'middlegame'),
      })
    }
  }
  return buildCandidate('time-pressure-errors', hits, games.length)
}

/**
 * Leak #3: blunder where the best reply wins a piece (>=3 pts) via a single
 * capture of an undefended/underdefended piece, checked directly against the
 * spec (`isHangingPieceCapture`) rather than proxied through the motif
 * classifier's fallback bucket (M1 review Major M1).
 *
 * Disjointness with leak #4 (spec-faithful reading, per this task's context:
 * a hanging-piece blunder is leak #3, *not also* a `missed-tactics:*` motif
 * row): this check runs first and any event it claims is excluded from
 * `detectMissedTactics` below, so no event id can appear in both leaks. This
 * also matches the classifier's own fallback semantics — a plain hung piece
 * is exactly the "material-capture" case leak #4 would otherwise bucket it
 * into, so removing it from #4's pool double-counts nothing.
 */
function detectHangingPieces(games: GameLeakInput[]): LeakCandidate {
  const hits: Hit[] = []
  for (const game of games) {
    for (const event of game.errors.events) {
      if (event.grade !== 'blunder') continue
      if (!isHangingPieceCapture(event.fenBefore, event.bestLine)) continue
      hits.push({ game, event })
    }
  }
  return buildCandidate('hanging-pieces', hits, games.length)
}

/** True if this event was claimed by leak #3 (hanging pieces) — used to keep leak #3/#4 disjoint. */
function isHangingPieceEvent(event: ErrorEvent): boolean {
  return event.grade === 'blunder' && isHangingPieceCapture(event.fenBefore, event.bestLine)
}

/**
 * Leak #4: missed tactics, one candidate per motif (min sample is per-motif per the taxonomy).
 * Gated per the taxonomy: only events whose best line mates or nets >=2 pts of material are
 * eligible for motif classification (M1 review B3) — purely positional drops never appear here.
 * Also excludes any event already claimed by leak #3 (hanging pieces) so an event counts toward
 * at most one of the two leaks (M1 review Major M1 / this task).
 */
function detectMissedTactics(games: GameLeakInput[]): LeakCandidate[] {
  const byMotif = new Map<Motif, Hit[]>()
  for (const game of games) {
    for (const event of game.errors.events) {
      if (event.bestLine.length === 0) continue
      if (!passesTacticGate(event)) continue
      if (isHangingPieceEvent(event)) continue
      const motif = classifyMotif(event.fenBefore, event.bestLine)
      const list = byMotif.get(motif) ?? []
      list.push({ game, event })
      byMotif.set(motif, list)
    }
  }
  const candidates: LeakCandidate[] = []
  for (const [motif, hits] of byMotif) {
    candidates.push(buildCandidate(`missed-tactics:${motif}`, hits, games.length))
  }
  return candidates
}

/**
 * Leak #5: game reached winP >= 85 sustained but result wasn't a win. Cost (ADR-0007) is the win
 * probability actually forfeited: `winPAtPeakSustained - resultToWinP(result)`, clamped >= 0 —
 * "what was actually given up after reaching a winning position." Games without a
 * `winPAtPeakSustained` signal conservatively score 0 (still flagged/counted, just no points
 * attributed) rather than guessing.
 */
function detectConversionFailure(games: GameLeakInput[]): LeakCandidate {
  const hits: Hit[] = []
  for (const game of games) {
    if (!game.errors.reachedWinning) continue
    if (game.errors.result === 'win') continue
    // No single ply is "the" failure event; anchor evidence on the game's last event
    // (or ply 0 if the game had none) so the leak is still auditable via gameId.
    const anchorPly =
      game.errors.events.length > 0 ? Math.max(...game.errors.events.map((e) => e.ply)) : 0
    const forfeited =
      game.winPAtPeakSustained !== undefined
        ? Math.max(0, game.winPAtPeakSustained - resultToWinP(game.errors.result))
        : 0
    hits.push({ game, event: gameLevelEvent(game.gameId, anchorPly, forfeited, 'middlegame') })
  }
  return buildCandidate('conversion-failure', hits, games.length)
}

/**
 * Leak #6: ECO family (first 3 chars) with >=5 games AND (avg winP at ply 20 <= 40 OR score <=
 * 30%). Cost (ADR-0007) is per-game: `max(0, 50 - winPAtPly20)` — how far behind an even position
 * the opening left the player in that game, floored at 0 so games with a fine (or missing)
 * winP-at-20 signal simply contribute 0 rather than negative "insurance" points (a family can
 * still trigger via the score-only clause with some/all games scoring 0 here).
 */
function detectOpeningLeaks(games: GameLeakInput[]): LeakCandidate[] {
  const byFamily = new Map<string, GameLeakInput[]>()
  for (const game of games) {
    if (!game.eco) continue
    const family = game.eco.slice(0, 3)
    const list = byFamily.get(family) ?? []
    list.push(game)
    byFamily.set(family, list)
  }

  const candidates: LeakCandidate[] = []
  for (const [family, familyGames] of byFamily) {
    if (familyGames.length < OPENING_LEAK_MIN_GAMES) continue

    const winPs = familyGames.map((g) => g.winPAtPly20).filter((w): w is number => w !== undefined)
    const avgWinPAt20 = winPs.length > 0 ? winPs.reduce((a, b) => a + b, 0) / winPs.length : undefined
    const wins = familyGames.filter((g) => g.errors.result === 'win').length
    const score = wins / familyGames.length

    const triggered =
      (avgWinPAt20 !== undefined && avgWinPAt20 <= OPENING_LEAK_WINP_THRESHOLD) ||
      score <= OPENING_LEAK_SCORE_THRESHOLD
    if (!triggered) continue

    const hits = familyGames.map((g) => {
      const forfeited = g.winPAtPly20 !== undefined ? Math.max(0, 50 - g.winPAtPly20) : 0
      return { game: g, event: gameLevelEvent(g.gameId, 20, forfeited, 'opening') }
    })
    candidates.push(buildCandidate(`opening-leak:${family}`, hits, games.length))
  }
  return candidates
}

/**
 * Leak #7: endgame entered with winP >= 60 but game not won, grouped by material signature. Per
 * the taxonomy this is a purely game-level rule ("endgame entered with winP >= 60 but game not
 * won") — it does not require an endgame-phase *error* event to have occurred; a game can fail to
 * convert an endgame advantage without ever recording a mistake/blunder-grade drop (e.g. a slow
 * accumulation of small losses, or simply failing to find the win). This follows that rule
 * directly: detection and grouping both key off the caller-supplied endgame-entry signals
 * (`winPAtEndgameEntry`, `endgameEntryMaterialSignature`), not off `errors.events`. Cost (ADR-0007)
 * is the win probability actually forfeited: `winPAtEndgameEntry - resultToWinP(result)`, clamped
 * >= 0 — the same "forfeited advantage" shape as leak #5, anchored at endgame entry instead of the
 * sustained-winning ply.
 */
function detectEndgameLeaks(games: GameLeakInput[]): LeakCandidate[] {
  const bySignature = new Map<MaterialSignature, Hit[]>()
  for (const game of games) {
    if (game.errors.result === 'win') continue

    // "Entered with winP >= 60": the player's own winP right as the endgame phase began, before
    // any mistake ate into it (caller-supplied; see `winPAtEndgameEntry`'s doc comment). Games
    // without that signal are conservatively excluded rather than guessed at.
    if (game.winPAtEndgameEntry === undefined) continue
    if (game.winPAtEndgameEntry < ENDGAME_LEAK_WINP_THRESHOLD) continue
    // No signature to group under (also caller-supplied) — conservatively excluded.
    if (game.endgameEntryMaterialSignature === undefined) continue

    const forfeited = Math.max(0, game.winPAtEndgameEntry - resultToWinP(game.errors.result))
    // No single ply is "the" leak-#7 event (game-level rule); anchor evidence on the game's last
    // event (or ply 0 if none) so the leak stays auditable via gameId, same pattern as leak #5.
    const anchorPly =
      game.errors.events.length > 0 ? Math.max(...game.errors.events.map((e) => e.ply)) : 0

    const sig = game.endgameEntryMaterialSignature
    const list = bySignature.get(sig) ?? []
    list.push({ game, event: gameLevelEvent(game.gameId, anchorPly, forfeited, 'endgame') })
    bySignature.set(sig, list)
  }

  const candidates: LeakCandidate[] = []
  for (const [signature, hits] of bySignature) {
    candidates.push(buildCandidate(`endgame-leak:${signature}`, hits, games.length))
  }
  return candidates
}

/** Leak #8: games started <10min after a loss have avg winP-drop/move >= 1.5x baseline. */
function detectTilt(games: GameLeakInput[], baselineDropPerMove: number): LeakCandidate {
  const hits: Hit[] = []
  if (baselineDropPerMove > 0) {
    for (const game of games) {
      if (!game.errors.startedWithinMinutesOfPreviousLoss) continue
      if (game.errors.acplEquivalent < baselineDropPerMove * TILT_BASELINE_MULTIPLIER) continue
      hits.push({ game, event: gameLevelEvent(game.gameId, 0, game.errors.acplEquivalent, 'opening') })
    }
  }
  // Taxonomy min sample for tilt is "8 game pairs" — each hit here is one such pair
  // (the tilted game plus the preceding loss that triggered the window).
  return buildCandidate('tilt', hits, games.length)
}

function buildCandidate(leakType: LeakType, hits: Hit[], totalGames: number): LeakCandidate {
  const baseNum = baseLeakNumber(leakType)
  const minSample = MIN_SAMPLE[baseNum] ?? 5
  const gamesAffected = new Set(hits.map((h) => h.game.gameId)).size
  const pointsLost = hits.reduce((sum, h) => sum + cappedPointsLost(h.event), 0)
  const endTimes = hits.map((h) => h.game.endTime)
  const range =
    endTimes.length > 0
      ? { earliestEndTime: Math.min(...endTimes), latestEndTime: Math.max(...endTimes) }
      : { earliestEndTime: 0, latestEndTime: 0 }

  return {
    leakType,
    events: hits.map((h) => ({ gameId: h.event.gameId, ply: h.event.ply })),
    gamesAffected,
    pointsLost,
    totalGames,
    minSample,
    sampleSize: sampleUnitIsGames(baseNum) ? gamesAffected : hits.length,
    ...range,
  }
}

/**
 * Computes the player's baseline avg winP-drop-per-move across all games not
 * flagged as tilt-window games (taxonomy leak #8's "player's baseline").
 */
export function computeBaselineDropPerMove(games: GameLeakInput[]): number {
  const nonTilt = games.filter((g) => !g.errors.startedWithinMinutesOfPreviousLoss)
  if (nonTilt.length === 0) return 0
  return nonTilt.reduce((sum, g) => sum + g.errors.acplEquivalent, 0) / nonTilt.length
}

/** Detects every taxonomy leak type (v1) from the player's full analyzed game set. */
export function detectLeaks(games: GameLeakInput[]): LeakCandidate[] {
  const baseline = computeBaselineDropPerMove(games)
  return [
    detectFastMoveBlunders(games),
    detectTimePressureErrors(games),
    detectHangingPieces(games),
    ...detectMissedTactics(games),
    detectConversionFailure(games),
    ...detectOpeningLeaks(games),
    ...detectEndgameLeaks(games),
    detectTilt(games, baseline),
  ]
}

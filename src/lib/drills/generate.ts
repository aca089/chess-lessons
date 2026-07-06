// Drill generation: turns suitable error events into `DrillCard[]`.
// No React imports in this module (see AGENTS.md conventions).
//
// Suitability filter, card fields, and dedupe rule are the contract in
// tasks/T015-drill-generation.md and docs/ARCHITECTURE.md's `drillCards`
// shape. Pure functions only: no DB access here (the caller wires
// persistence, same "caller wires it" pattern as src/lib/diagnosis/events.ts).

import { Chess } from 'chess.js'
import type { ErrorEvent } from '../diagnosis/events'
import type { ChessLeakDatabase } from '../db/schema'
import type { DrillCard, MoveEval } from '../db/types'
import { applyLine, buildGameLeakInputsForUser, materialSwing } from '../diagnosis'
import { getDrillCards, getGame, getMoveEvalsForGame, putDrillCards } from '../db'

/**
 * `ErrorEvent` (src/lib/diagnosis/events.ts) carries everything drill
 * suitability needs (fenBefore, bestLine, drop, grade) but not the
 * game-level provenance fields a drill card must display (opponent name,
 * when the game was played) — those live on the persisted `GameRecord`, one
 * level above what `events.ts`'s pure `(Game, MoveEval[]) -> ErrorEvent[]`
 * contract exposes. Rather than widening `ErrorEvent` itself (out of this
 * task's `## Files` scope, and `events.ts` has no use for provenance data),
 * the wiring layer that calls `generateDrills` is expected to attach these
 * two fields per event, mirroring how `src/lib/diagnosis/wire.ts` already
 * enriches events.ts output with extra caller-supplied context before it
 * reaches leak aggregation. Logged as a deviation (see implementation-notes.md).
 */
export interface DrillSourceEvent extends ErrorEvent {
  /** The username of the player's opponent in this game (provenance line). */
  opponent: string
  /** Unix seconds the game was played (provenance line's date). */
  playedAt: number
}

/** Minimum winP-point gap between the best move and the drop actually taken (suitability filter). */
export const MIN_WINP_GAP = 15

/** Taxonomy leak #4's material-swing gate, reused here as the "wins material" plausibility check. */
export const MIN_MATERIAL_SWING = 2

/** Max number of the *user's own* moves in a drill's solution line (task's cap). */
export const MAX_USER_MOVES = 3

/** Every reason an event can be rejected from drill generation, for the "rejected counted by reason" AC. */
export type RejectionReason =
  | 'not-deep-pass'
  | 'no-best-line'
  | 'winp-gap-too-small'
  | 'not-plausibly-findable'
  | 'solution-too-long'
  | 'unparseable-position'
  | 'underpromotion'

export interface GenerateDrillsResult {
  cards: DrillCard[]
  /** Count of rejected events, keyed by the single reason each was rejected for. */
  rejected: Record<RejectionReason, number>
}

function emptyRejectionCounts(): Record<RejectionReason, number> {
  return {
    'not-deep-pass': 0,
    'no-best-line': 0,
    'winp-gap-too-small': 0,
    'not-plausibly-findable': 0,
    'solution-too-long': 0,
    'unparseable-position': 0,
    underpromotion: 0,
  }
}

/**
 * True if any move in the line is an underpromotion (SAN `=N`/`=R`/`=B`,
 * anything but `=Q`). M2 review minor 6: the drill UI's move input
 * auto-queens on promotion, so a solution line whose *correct* answer is an
 * underpromotion could never be entered by the user — reject it outright
 * (conservative: skip-and-count, not a silent line edit) rather than trim or
 * substitute the promotion piece, which would make the card's solution no
 * longer match what the engine actually found.
 */
function containsUnderpromotion(bestLine: string[]): boolean {
  return bestLine.some((san) => /=[NRB]/.test(san))
}

/** Finds the deep-pass eval recorded for this event's (gameId, ply), if any. */
function findDeepEval(event: DrillSourceEvent, evals: MoveEval[]): MoveEval | undefined {
  return evals.find((e) => e.gameId === event.gameId && e.ply === event.ply && e.pass === 'deep')
}

/**
 * "A solution line the user can plausibly find": the key move (best line's
 * first move) wins material (>=2 pts, the same gate leak #4 uses for "wins
 * pts of material" per taxonomy wording), mates, or "saves the game" — read
 * here as recovering from a losing position (mover's winP before the miss
 * was <50, i.e. behind) since a drill whose only virtue is defending a lost
 * position back to level is still worth drilling ("saves the game", not
 * "wins the game"). A quiet positional squeeze (no material swing, no mate,
 * not a rescue) fails this check per the task's explicit exclusion.
 */
function isPlausiblyFindable(event: DrillSourceEvent): boolean {
  if (event.bestLine.length === 0) return false
  const applied = applyLine(event.fenBefore, event.bestLine)
  if (applied.endsInMate) return true
  if (materialSwing(event.fenBefore, event.bestLine) >= MIN_MATERIAL_SWING) return true

  // "Saves the game": the position was already losing for the mover before
  // the miss (winP < 50) — a rescue attempt is plausibly findable even
  // without a material swing (e.g. a forced perpetual or fortress move).
  return wasLosingBeforeMiss()
}

/**
 * Whether the mover was already behind (winP < 50, their own perspective) in
 * the position before the missed move — the "saves the game" plausibility
 * clause would need this, but no caller-supplied pre-miss winP is threaded
 * through `ErrorEvent` today (events.ts intentionally keeps its record
 * minimal per T010, and `drop` alone measures the swing, not the starting
 * point). Conservatively always false (never guessed at) until that signal
 * exists — only the material/mate clauses above currently admit events. See
 * implementation-notes.md deviation entry for T015.
 */
function wasLosingBeforeMiss(): boolean {
  return false
}

/** Side to move at a FEN ('w' | 'b'), or undefined if the FEN fails to parse. */
function sideToMoveOf(fen: string): 'w' | 'b' | undefined {
  try {
    return new Chess(fen).turn()
  } catch {
    return undefined
  }
}

/**
 * Caps the solution line at `MAX_USER_MOVES` of the *drilling user's own*
 * moves. The best line alternates mover/opponent starting with the mover
 * (the user, at the position they missed the tactic in) — so "3 user moves"
 * is up to the 5th ply (user, opp, user, opp, user); a 6th+ ply belongs to a
 * 4th user move and is truncated. Truncating mid-line to an odd count could
 * strand the line one move before its point (e.g. before delivering mate),
 * so lines that don't naturally end within the cap are rejected outright
 * (`solution-too-long`) rather than silently shortened into something
 * incomplete — the conservative choice per AGENTS.md's deviation rule.
 */
function withinSolutionLengthCap(bestLine: string[]): boolean {
  const userMoveCount = Math.ceil(bestLine.length / 2)
  return userMoveCount <= MAX_USER_MOVES
}

/**
 * Suitability filter (task context, verbatim): deep-pass confirmation, a
 * clearly best solution (winP gap >= MIN_WINP_GAP between the move played
 * and the best move — proxied by the event's own `drop`, the only winP-gap
 * signal available without a multi-PV/second-best-move engine query; see
 * implementation-notes.md deviation), a plausibly-findable solution, and a
 * solution line capped at MAX_USER_MOVES user moves.
 */
function classifyEvent(
  event: DrillSourceEvent,
  evals: MoveEval[],
): { ok: true } | { ok: false; reason: RejectionReason } {
  const deepEval = findDeepEval(event, evals)
  if (!deepEval) return { ok: false, reason: 'not-deep-pass' }
  if (event.bestLine.length === 0) return { ok: false, reason: 'no-best-line' }
  if (containsUnderpromotion(event.bestLine)) return { ok: false, reason: 'underpromotion' }
  if (event.drop < MIN_WINP_GAP) return { ok: false, reason: 'winp-gap-too-small' }
  if (!isPlausiblyFindable(event)) return { ok: false, reason: 'not-plausibly-findable' }
  if (!withinSolutionLengthCap(event.bestLine)) return { ok: false, reason: 'solution-too-long' }
  return { ok: true }
}

function toDrillCard(event: DrillSourceEvent, username: string, now: number): DrillCard | undefined {
  const sideToMove = sideToMoveOf(event.fenBefore)
  if (!sideToMove) return undefined

  return {
    id: `${event.gameId}:${event.ply}`,
    username,
    fen: event.fenBefore,
    sideToMove,
    solutionLine: event.bestLine,
    userMove: event.userMove,
    gameId: event.gameId,
    playedAt: event.playedAt,
    srs: { interval: 0, ease: 2.5, dueAt: now, reps: 0 },
  }
}

/**
 * Generates drill cards from suitable error events. Dedupe is by (gameId,
 * ply): if multiple events somehow share a key (shouldn't happen from a
 * single extraction pass, but regeneration across repeated calls must be
 * idempotent per the task's AC), the last one wins — matching `id` collision
 * semantics of the underlying `drillCards` table (`put`, not `add`).
 * `opponent` isn't stored on `DrillCard` (see docs/ARCHITECTURE.md's schema)
 * so it's accepted here only to satisfy the "opponent name" field the task's
 * AC lists as a card field the *UI* must be able to show (T016 derives it
 * from `gameId` via the `games` table, same pattern as the report screen) —
 * validated by callers but not written to the persisted card.
 */
export function generateDrills(
  events: DrillSourceEvent[],
  evals: MoveEval[],
  username: string,
  now: number = Date.now(),
): GenerateDrillsResult {
  const rejected = emptyRejectionCounts()
  const byKey = new Map<string, DrillCard>()

  for (const event of events) {
    const verdict = classifyEvent(event, evals)
    if (!verdict.ok) {
      rejected[verdict.reason]++
      continue
    }
    const card = toDrillCard(event, username, now)
    if (!card) {
      rejected['unparseable-position']++
      continue
    }
    byKey.set(card.id, card)
  }

  return { cards: Array.from(byKey.values()), rejected }
}

/**
 * The DB-touching seam analogous to `src/lib/diagnosis/wire.ts`'s
 * `computeLeaksForUser`: loads every persisted game + its evals for
 * `username` via `buildGameLeakInputsForUser` (the same per-game error
 * events leak aggregation already consumes), joins each event with its
 * game's opponent username and `endTime` (the `DrillSourceEvent` fields
 * `generateDrills` needs but `ErrorEvent` alone doesn't carry — see this
 * module's `DrillSourceEvent` doc comment), runs `generateDrills`, and
 * persists the resulting cards via `putDrillCards`. `putDrillCards` is a
 * plain `bulkPut` (whole-row overwrite), so regenerating from scratch would
 * otherwise reset a card's `srs` (interval/ease/dueAt/reps) back to the
 * freshly-generated default every time this runs — clobbering real review
 * history on every poll tick or revisit for cards that already exist (task's
 * AC: "regeneration must not reset dueAt/interval/reps on cards that already
 * exist"). Guarded here by loading the user's existing cards first and
 * splicing each newly generated card's `id`-matched `srs` back onto it before
 * persisting — the new card's own fields (fen/solutionLine/userMove/etc.) can
 * still change if the underlying analysis was reprocessed, but its SRS
 * progress never rewinds. Intended to run after leak recompute for newly
 * analyzed games, per the task's AC — callers (report screen, drill screen)
 * invoke this the same way T013 invokes `computeLeaksForUser`.
 */
export async function generateDrillsForUser(
  db: ChessLeakDatabase,
  username: string,
  now: number = Date.now(),
): Promise<GenerateDrillsResult> {
  const gameInputs = await buildGameLeakInputsForUser(db, username)

  const sourceEvents: DrillSourceEvent[] = []
  const evals: MoveEval[] = []
  for (const input of gameInputs) {
    if (input.errors.events.length === 0) continue
    const record = await getGame(db, input.gameId)
    if (!record) continue
    const isWhite = record.white.username.toLowerCase() === username.toLowerCase()
    const opponent = isWhite ? record.black.username : record.white.username

    for (const event of input.errors.events) {
      sourceEvents.push({ ...event, opponent, playedAt: input.endTime })
    }
    evals.push(...(await getMoveEvalsForGame(db, input.gameId)))
  }

  const result = generateDrills(sourceEvents, evals, username, now)

  const existingCards = await getDrillCards(db, username)
  const existingById = new Map(existingCards.map((c) => [c.id, c]))
  const cardsToPersist = result.cards.map((card) => {
    const existing = existingById.get(card.id)
    return existing ? { ...card, srs: existing.srs } : card
  })

  await putDrillCards(db, cardsToPersist)
  return { ...result, cards: cardsToPersist }
}

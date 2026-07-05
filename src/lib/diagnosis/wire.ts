// Pipeline -> diagnosis wiring: the single seam that turns persisted games +
// evals (src/lib/db) into fully-populated `GameLeakInput[]` and calls
// `computeLeaksAndPersist`. No React imports (see AGENTS.md conventions).
//
// This module exists because no non-test code previously called
// `buildGameErrorRecord`/`computeLeaks`/`computeLeaksAndPersist` (M1 re-review
// finding N2, docs/reviews/M1-re-review-2026-07-05.md) — every ADR-0007 signal
// field on `GameLeakInput` was optional and computed nowhere in `src/`. T013
// (report screen) should consume `computeLeaksForUser` below rather than
// wiring diagnosis itself.

import type { ChessLeakDatabase } from '../db/schema'
import type { GameRecord, MoveEval } from '../db/types'
import { getAllGameIds, getGame, getMoveEvalsForGame } from '../db'
import { computeLeaksAndPersist, type RankedLeaks } from './rank'
import type { GameLeakInput } from './leaks'
import {
  CONVERSION_SUSTAIN_MOVES,
  CONVERSION_WINP_THRESHOLD,
  START_FEN,
  buildGameErrorRecord,
  isLossResult,
  resultFor,
} from './events'
import { winPFromEval, type PositionEval } from './winprob'
import { materialSignature, tagPhase, type MaterialSignature } from './phase'
import { parseTimeControl } from '../pgn/clock'
import type { ChesscomPlayerResult, Game, GameMove, PlayerInfo } from '../pgn/types'

/** The taxonomy's opening window ply for leak #6's "winP at ply 20" signal. */
const PLY20 = 20

/**
 * Rebuilds a `pgn.Game`-shaped move list (with `ply`, `clockSecs`,
 * `timeSpentSecs`) from a persisted `GameRecord`'s moves (which only carry
 * `san`/`fenAfter`/optional `clockSecs` — `toGameRecord` in src/lib/import.ts
 * intentionally drops `timeSpentSecs`, since the DB shape is player-agnostic
 * and doesn't need it stored). This re-derives it with the exact same
 * per-side-independent formula `pgn/index.ts` uses (T021 / M1 review B1):
 * each side's think time depends only on that side's own previous clock, not
 * the opponent's.
 */
function toEventGameMoves(record: GameRecord, incrementSecs: number, baseSecs: number): GameMove[] {
  let prevWhiteClockSecs = baseSecs
  let prevBlackClockSecs = baseSecs
  const moves: GameMove[] = []
  for (let i = 0; i < record.moves.length; i++) {
    const m = record.moves[i]
    if (!m) continue
    const isWhiteMove = i % 2 === 0
    const prevOwnClockSecs = isWhiteMove ? prevWhiteClockSecs : prevBlackClockSecs
    const clockSecs = m.clockSecs ?? prevOwnClockSecs
    const spent = prevOwnClockSecs - clockSecs + incrementSecs
    const timeSpentSecs = Math.max(0, Math.round(spent * 10) / 10)
    moves.push({ ply: i + 1, san: m.san, fenAfter: m.fenAfter, clockSecs, timeSpentSecs })
    if (isWhiteMove) prevWhiteClockSecs = clockSecs
    else prevBlackClockSecs = clockSecs
  }
  return moves
}

/**
 * The pgn parser's result enum (T004) is a strict subset of the Chess.com API's full result
 * enum (`GameRecord.white/black.result` is typed as plain `string`, since the DB is
 * player-agnostic storage, not parser output). Values outside the parser's enum are
 * exceedingly rare on rated Rapid games; fall back to `'lose'` (in both enums) rather than
 * widening either owned module's types — same conservative choice src/lib/import.ts's
 * `toParserResult` makes for the same reason.
 */
const KNOWN_RESULTS: ChesscomPlayerResult[] = [
  'win', 'checkmated', 'agreed', 'repetition', 'timeout', 'resigned', 'stalemate', 'lose',
  'insufficient', 'abandoned', 'kingofthehill', 'threecheck', 'timevsinsufficient',
  'bughousepartnerlose',
]

function toParserResult(result: string): ChesscomPlayerResult {
  return (KNOWN_RESULTS as string[]).includes(result) ? (result as ChesscomPlayerResult) : 'lose'
}

function toPlayerInfo(player: GameRecord['white']): PlayerInfo {
  return { username: player.username, rating: player.rating, result: toParserResult(player.result) }
}

/** Adapts a persisted `GameRecord` (DB shape) into the `pgn.Game` shape `events.ts` consumes. */
function toEventGame(record: GameRecord): Game {
  const { baseSecs, incrementSecs } = parseTimeControl(record.timeControl)
  return {
    id: record.id,
    white: toPlayerInfo(record.white),
    black: toPlayerInfo(record.black),
    eco: record.eco,
    ecoUrl: undefined,
    timeControl: { baseSecs, incrementSecs },
    endTime: record.endTime,
    termination: record.termination,
    moves: toEventGameMoves(record, incrementSecs, baseSecs),
  }
}

function toPositionEval(evaluation: Pick<MoveEval, 'cp' | 'mate'>): PositionEval {
  return {
    ...(evaluation.cp !== undefined ? { cp: evaluation.cp } : {}),
    ...(evaluation.mate !== undefined ? { mate: evaluation.mate } : {}),
  }
}

/** Picks the eval to use for a ply: deep overwrites shallow (ARCHITECTURE.md). */
function bestEvalForPly(evalsByPly: Map<number, MoveEval[]>, ply: number): MoveEval | undefined {
  const candidates = evalsByPly.get(ply)
  if (!candidates || candidates.length === 0) return undefined
  const deep = candidates.find((e) => e.pass === 'deep')
  return deep ?? candidates[0]
}

/** fenBefore for ply N (1-based) is fenAfter of ply N-1, or the start position for ply 1. */
function fenBeforePly(moves: GameMove[], ply: number): string {
  if (ply <= 1) return START_FEN
  const prevMove = moves[ply - 2]
  return prevMove ? prevMove.fenAfter : START_FEN
}

function sideToMoveIsWhite(ply: number): boolean {
  return ply % 2 === 1
}

/**
 * Converts the eval stored at `ply` (recorded from the perspective of
 * whoever is to move in the position fenBeforePly(ply) represents) into the
 * given player's own winP: unchanged if the player is the side to move at
 * that ply, flipped (100 - x) otherwise. This is what lets "winP at ply N"
 * signals read any ply's eval — not just plies where it happens to be the
 * player's own move — matching the taxonomy's per-position (not per-mover)
 * phrasing ("avg winP at ply 20", "endgame entered with winP >= 60").
 */
function winPForPlayerAtPly(
  evaluation: MoveEval,
  ply: number,
  isWhite: boolean,
): number {
  const moverIsWhite = sideToMoveIsWhite(ply)
  const winPForMover = winPFromEval(toPositionEval(evaluation))
  return moverIsWhite === isWhite ? winPForMover : 100 - winPForMover
}

/**
 * Player's own winP just after the opening window (leak #6's "winP at ply
 * 20"): the eval at ply 20 (or the nearest available ply from 20 up to the
 * game's final position) converted to the player's own perspective via
 * `winPForPlayerAtPly`. Undefined (conservative exclusion, matching
 * `winPAtEndgameEntry` below) if the game never reaches ply 20 or no eval
 * exists anywhere from ply 20 onward — never guessed at.
 */
function computeWinPAtPly20(
  game: Game,
  isWhite: boolean,
  evalsByPly: Map<number, MoveEval[]>,
): number | undefined {
  if (game.moves.length < PLY20) return undefined
  // Evals run 1..moves.length+1 (the extra post-final-move slot per T029's
  // pipeline fix) — search that full range starting at ply 20.
  for (let ply = PLY20; ply <= game.moves.length + 1; ply++) {
    const evaluation = bestEvalForPly(evalsByPly, ply)
    if (!evaluation) continue
    return winPForPlayerAtPly(evaluation, ply, isWhite)
  }
  return undefined
}

/**
 * Endgame-entry signal for leak #7: the player's own winP + material
 * signature at the first ply whose *position* (fenBeforePly) is tagged
 * endgame — i.e. the position as the endgame begins, before any move (let
 * alone mistake) is played in it — converted to the player's own perspective.
 * Undefined (conservative exclusion, per `GameLeakInput.winPAtEndgameEntry`'s
 * doc comment) if the game never reaches the endgame phase or the eval for
 * that entry ply is missing.
 */
function computeEndgameEntry(
  game: Game,
  isWhite: boolean,
  evalsByPly: Map<number, MoveEval[]>,
): { winP: number; signature: MaterialSignature } | undefined {
  for (let ply = 1; ply <= game.moves.length + 1; ply++) {
    const fenBefore = fenBeforePly(game.moves, ply)
    if (tagPhase(ply, fenBefore) !== 'endgame') continue

    const evaluation = bestEvalForPly(evalsByPly, ply)
    if (!evaluation) return undefined
    return { winP: winPForPlayerAtPly(evaluation, ply, isWhite), signature: materialSignature(fenBefore) }
  }
  return undefined
}

/**
 * Sustained-winning signal for leak #5: the player's own winP at the moment
 * `reachedWinning` first became true, i.e. the second of the two consecutive
 * qualifying moves (`CONVERSION_SUSTAIN_MOVES`) where the player's own winP
 * was >= `CONVERSION_WINP_THRESHOLD`. Undefined (conservative exclusion) if
 * the player never reached that streak or an eval is missing along the way —
 * mirrors `reachedWinning`'s own walk in events.ts exactly so the two always
 * agree on *whether* it happened; this only adds *what winP it happened at*.
 */
function computeWinPAtPeakSustained(
  game: Game,
  isWhite: boolean,
  isBlack: boolean,
  evalsByPly: Map<number, MoveEval[]>,
): number | undefined {
  let consecutive = 0
  let lastWinP: number | undefined
  for (let ply = 1; ply <= game.moves.length; ply++) {
    const moverIsWhite = sideToMoveIsWhite(ply)
    const isPlayersMove = moverIsWhite ? isWhite : isBlack
    if (!isPlayersMove) continue

    const evaluation = bestEvalForPly(evalsByPly, ply)
    if (!evaluation) {
      consecutive = 0
      continue
    }
    const winPForMover = winPFromEval(toPositionEval(evaluation))
    if (winPForMover >= CONVERSION_WINP_THRESHOLD) {
      consecutive++
      lastWinP = winPForMover
      if (consecutive >= CONVERSION_SUSTAIN_MOVES) return lastWinP
    } else {
      consecutive = 0
    }
  }
  return undefined
}

/**
 * Timeout signal for leak #2's "losses on time from winP >= 50" clause:
 * `lostOnTime` is true when the player's own chess.com result is `'timeout'`;
 * `winPBeforeTimeout` is the player's own winP (via `winPForPlayerAtPly`) at
 * the last evaluated position in the game — the position right before the
 * flag fell, since a timeout loss ends the game with no later position to
 * evaluate. Undefined winP (conservative — `leaks.ts` treats a missing signal
 * as winP 0, i.e. the timeout-bonus clause simply never fires) if no eval
 * exists anywhere in the game.
 */
function computeTimeoutSignal(
  game: Game,
  result: string,
  isWhite: boolean,
  evalsByPly: Map<number, MoveEval[]>,
): { lostOnTime: boolean; winPBeforeTimeout?: number } {
  const lostOnTime = result === 'timeout'
  if (!lostOnTime) return { lostOnTime }

  let winPBeforeTimeout: number | undefined
  for (let ply = 1; ply <= game.moves.length + 1; ply++) {
    const evaluation = bestEvalForPly(evalsByPly, ply)
    if (!evaluation) continue
    winPBeforeTimeout = winPForPlayerAtPly(evaluation, ply, isWhite)
  }
  return { lostOnTime, ...(winPBeforeTimeout !== undefined ? { winPBeforeTimeout } : {}) }
}

/**
 * Builds one game's complete `GameLeakInput`, deriving every ADR-0007 signal
 * field this module can from the game's own persisted moves + evals. Exported
 * for unit testing signal derivation directly against fixture games.
 */
export function buildGameLeakInput(
  record: GameRecord,
  username: string,
  evals: MoveEval[],
  previousLoss?: { endTime: number },
): GameLeakInput {
  const game = toEventGame(record)
  const isWhite = game.white.username.toLowerCase() === username.toLowerCase()
  const isBlack = game.black.username.toLowerCase() === username.toLowerCase()

  const evalsByPly = new Map<number, MoveEval[]>()
  for (const e of evals) {
    const list = evalsByPly.get(e.ply) ?? []
    list.push(e)
    evalsByPly.set(e.ply, list)
  }

  const errors = buildGameErrorRecord(game, username, evals, previousLoss)
  const result = resultFor(game, username)
  const { lostOnTime, winPBeforeTimeout } = computeTimeoutSignal(game, result, isWhite, evalsByPly)
  const winPAtPly20 = computeWinPAtPly20(game, isWhite, evalsByPly)
  const endgameEntry = computeEndgameEntry(game, isWhite, evalsByPly)
  const winPAtPeakSustained = errors.reachedWinning
    ? computeWinPAtPeakSustained(game, isWhite, isBlack, evalsByPly)
    : undefined

  return {
    gameId: game.id,
    endTime: game.endTime,
    eco: game.eco,
    baseSecs: game.timeControl.baseSecs,
    lostOnTime,
    ...(winPBeforeTimeout !== undefined ? { winPBeforeTimeout } : {}),
    ...(winPAtPly20 !== undefined ? { winPAtPly20 } : {}),
    ...(endgameEntry !== undefined
      ? { winPAtEndgameEntry: endgameEntry.winP, endgameEntryMaterialSignature: endgameEntry.signature }
      : {}),
    ...(winPAtPeakSustained !== undefined ? { winPAtPeakSustained } : {}),
    errors,
  }
}

/**
 * Loads every persisted game + its evals for `username` and builds the full
 * `GameLeakInput[]` the diagnosis pipeline needs, in ascending end-time order
 * (oldest first) so `previousLoss` tilt context (leak #8) can be threaded
 * forward game-by-game — the same "caller supplies the time-ordered history"
 * contract `buildGameErrorRecord` documents.
 *
 * Games this player didn't play (neither white nor black matches `username`)
 * or with zero evals are skipped — they cannot contribute error events and
 * would otherwise show up as an all-signals-undefined, all-zero-cost row.
 */
export async function buildGameLeakInputsForUser(
  db: ChessLeakDatabase,
  username: string,
): Promise<GameLeakInput[]> {
  const gameIds = await getAllGameIds(db)
  const records: GameRecord[] = []
  for (const id of gameIds) {
    const record = await getGame(db, id)
    if (!record) continue
    const isWhite = record.white.username.toLowerCase() === username.toLowerCase()
    const isBlack = record.black.username.toLowerCase() === username.toLowerCase()
    if (!isWhite && !isBlack) continue
    records.push(record)
  }
  records.sort((a, b) => a.endTime - b.endTime)

  const inputs: GameLeakInput[] = []
  let previousLoss: { endTime: number } | undefined
  for (const record of records) {
    const evals = await getMoveEvalsForGame(db, record.id)
    if (evals.length === 0) continue
    const input = buildGameLeakInput(record, username, evals, previousLoss)
    inputs.push(input)
    if (isLossResult(input.errors.result)) {
      previousLoss = { endTime: record.endTime }
    }
  }
  return inputs
}

/**
 * The single seam T013 (report screen) consumes: loads persisted games/evals
 * for `username`, builds `GameLeakInput[]`, and calls `computeLeaksAndPersist`
 * (full recompute + persist per ARCHITECTURE.md's "leaks are cheap derived
 * data" invariant). `playerRating` is caller-supplied (e.g. the profile's
 * stored rating) since it's not derivable from games/evals alone.
 */
export async function computeLeaksForUser(
  db: ChessLeakDatabase,
  username: string,
  playerRating: number,
  now: number = Date.now(),
): Promise<RankedLeaks> {
  const gameRecords = await buildGameLeakInputsForUser(db, username)
  return computeLeaksAndPersist(db, username, gameRecords, playerRating, now)
}

// Loads the evidence positions/games behind one leak type for the detail
// screen (T014). DB-touching glue (like ../useReport.ts) — not pure lib code,
// since it reads persisted games/evals directly, but no React imports here.
//
// Two shapes of evidence, matching the taxonomy's leak types:
//  - Move-level leaks (#1-4: fast-move blunders, time-pressure, hanging
//    pieces, missed tactics) have a real fenBefore/userMove/bestLine per
//    event — `MoveEvidence` below.
//  - Game-level leaks (#5-8: conversion failure, opening leak, endgame leak,
//    tilt) have no single offending ply; `leaks.ts`'s `gameLevelEvent` helper
//    stamps their events with an empty `fenBefore` as the marker. For these,
//    `GameEvidence` presents a per-game summary instead (this task's
//    "handles leaks whose evidence is games rather than moves" criterion).
import { Chess } from 'chess.js'
import type { ChessLeakDatabase } from '../../../lib/db/schema'
import { getGame, getMoveEvalsForGame } from '../../../lib/db'
import type { GameRecord } from '../../../lib/db/types'
import type { Leak } from '../../../lib/diagnosis/rank'
import { winPDrop, type PositionEval } from '../../../lib/diagnosis/winprob'

export interface MoveEvidence {
  kind: 'move'
  gameId: string
  ply: number
  fenBefore: string
  userMove: string
  bestMove?: string
  bestLine: string[]
  winPDrop: number
  opponent: string
  endTime: number
  gameUrl: string
  /** The player's own color in this game — orients the evidence board toward their perspective. */
  playerColor: 'w' | 'b'
}

export interface GameEvidence {
  kind: 'game'
  gameId: string
  opponent: string
  endTime: number
  gameUrl: string
  result: string
}

export type EvidenceRow = MoveEvidence | GameEvidence

function opponentUsername(record: GameRecord, username: string): string {
  const isWhite = record.white.username.toLowerCase() === username.toLowerCase()
  return isWhite ? record.black.username : record.white.username
}

function resultFor(record: GameRecord, username: string): string {
  const isWhite = record.white.username.toLowerCase() === username.toLowerCase()
  return isWhite ? record.white.result : record.black.result
}

/** fenBefore for ply N (1-based) from a persisted game's move list. */
function fenBeforePly(record: GameRecord, ply: number): string | undefined {
  if (ply <= 1) return 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  return record.moves[ply - 2]?.fenAfter
}

function sanAtPly(record: GameRecord, ply: number): string | undefined {
  return record.moves[ply - 1]?.san
}

/** Best move's SAN, if the best line has one — first move of the engine's suggested continuation. */
function bestMoveSan(bestLine: string[]): string | undefined {
  return bestLine[0]
}

/**
 * Reconstructs the winP drop for one move-level event by re-reading the
 * persisted evals for that ply (leak aggregation only stores gameId+ply, not
 * the drop itself, so the detail screen re-derives it the same way T010 does).
 */
async function computeEventWinPDrop(
  db: ChessLeakDatabase,
  gameId: string,
  ply: number,
): Promise<number | undefined> {
  const evals = await getMoveEvalsForGame(db, gameId)
  const byPly = new Map<number, typeof evals>()
  for (const e of evals) {
    const list = byPly.get(e.ply) ?? []
    list.push(e)
    byPly.set(e.ply, list)
  }
  const pick = (p: number) => {
    const candidates = byPly.get(p)
    if (!candidates || candidates.length === 0) return undefined
    return candidates.find((e) => e.pass === 'deep') ?? candidates[0]
  }
  const before = pick(ply)
  const after = pick(ply + 1)
  if (!before || !after) return undefined
  const toEval = (e: { cp?: number; mate?: number }): PositionEval => ({
    ...(e.cp !== undefined ? { cp: e.cp } : {}),
    ...(e.mate !== undefined ? { mate: e.mate } : {}),
  })
  return winPDrop(toEval(before), toEval(after))
}

/**
 * Best line for the event's ply, read directly off the stored eval (the
 * `Leak.events` entries only carry gameId+ply, not the engine line itself).
 */
async function bestLineForPly(db: ChessLeakDatabase, gameId: string, ply: number): Promise<string[]> {
  const evals = await getMoveEvalsForGame(db, gameId)
  const candidates = evals.filter((e) => e.ply === ply)
  const best = candidates.find((e) => e.pass === 'deep') ?? candidates[0]
  return best?.bestLine ?? []
}

/**
 * Defensive guard for move-level leaks: true if `ply` doesn't correspond to a
 * real recorded move in this game. Move-level leaks (#1-4) should only ever
 * carry plies for moves the player actually played, but this stays
 * conservative (skip rather than render a blank board) in case of any
 * mismatch between leak aggregation's event plies and the persisted move list.
 */
function isGameLevelPly(record: GameRecord, ply: number): boolean {
  return ply < 1 || fenBeforePly(record, ply) === undefined || sanAtPly(record, ply) === undefined
}

/** Whether a `LeakType` is one of the game-level leaks (5-8) per its base number. */
export function isGameLevelLeakType(leakType: string): boolean {
  return (
    leakType === 'conversion-failure' ||
    leakType.startsWith('opening-leak:') ||
    leakType.startsWith('endgame-leak:') ||
    leakType === 'tilt'
  )
}

/**
 * Loads evidence rows for one leak, newest first, per this task's acceptance
 * criteria. `username` is needed to label "opponent" and read per-side result.
 */
export async function loadEvidenceForLeak(
  db: ChessLeakDatabase,
  username: string,
  leak: Leak,
): Promise<EvidenceRow[]> {
  const gameLevel = isGameLevelLeakType(leak.leakType)
  const rows: EvidenceRow[] = []
  // Cache game records per gameId to avoid refetching for leaks with multiple
  // events in the same game.
  const gameCache = new Map<string, GameRecord | undefined>()
  const getGameCached = async (gameId: string) => {
    if (!gameCache.has(gameId)) gameCache.set(gameId, await getGame(db, gameId))
    return gameCache.get(gameId)
  }

  if (gameLevel) {
    // One row per distinct game (events may include game-level placeholder plies).
    const seen = new Set<string>()
    for (const event of leak.events) {
      if (seen.has(event.gameId)) continue
      seen.add(event.gameId)
      const record = await getGameCached(event.gameId)
      if (!record) continue
      rows.push({
        kind: 'game',
        gameId: record.id,
        opponent: opponentUsername(record, username),
        endTime: record.endTime,
        gameUrl: record.url,
        result: resultFor(record, username),
      })
    }
  } else {
    for (const event of leak.events) {
      const record = await getGameCached(event.gameId)
      if (!record) continue
      if (isGameLevelPly(record, event.ply)) continue // conservative skip, shouldn't happen for move-level leaks

      const fenBefore = fenBeforePly(record, event.ply)
      const userMove = sanAtPly(record, event.ply)
      if (fenBefore === undefined || userMove === undefined) continue

      const bestLine = await bestLineForPly(db, event.gameId, event.ply)
      const drop = await computeEventWinPDrop(db, event.gameId, event.ply)

      rows.push({
        kind: 'move',
        gameId: record.id,
        ply: event.ply,
        fenBefore,
        userMove,
        bestMove: bestMoveSan(bestLine),
        bestLine,
        winPDrop: drop ?? 0,
        opponent: opponentUsername(record, username),
        endTime: record.endTime,
        gameUrl: record.url,
        playerColor: playerColor(record, username),
      })
    }
  }

  rows.sort((a, b) => b.endTime - a.endTime)
  return rows
}

/** Converts a move's SAN + the position it was played from into board from/to squares, for highlighting. */
export function moveSquares(fen: string, san: string): { from: string; to: string } | undefined {
  try {
    const chess = new Chess(fen)
    const move = chess.move(san)
    return { from: move.from, to: move.to }
  } catch {
    return undefined
  }
}

/** Which color `username` played in this game — used to orient the evidence board toward them. */
export function playerColor(record: GameRecord, username: string): 'w' | 'b' {
  return record.white.username.toLowerCase() === username.toLowerCase() ? 'w' : 'b'
}

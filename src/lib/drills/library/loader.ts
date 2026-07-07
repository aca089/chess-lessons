// Converts curated library positions into drill cards. Pure functions only — no React/DB imports
// (see AGENTS.md); the DB-touching caller lives in queue.ts's `getDailyQueueForUser`.

import { Chess } from 'chess.js'
import type { DrillCard } from '../../db/types'
import { INITIAL_EASE } from '../srs'
import type { LibraryPosition } from './positions'

/** The persisted card id for a library position — namespaced so it never collides with a game-sourced `${gameId}:${ply}` id. */
export function libraryCardId(positionId: string): string {
  return `library:${positionId}`
}

/** Side to move at a FEN, or undefined if the FEN fails to parse. */
function sideToMoveOf(fen: string): 'w' | 'b' | undefined {
  try {
    return new Chess(fen).turn()
  } catch {
    return undefined
  }
}

/**
 * Builds a fresh (never-attempted) drill card from a library position for `username`, due
 * immediately (`dueAt = now`) so it's eligible for today's queue the first time it's picked.
 * Returns `undefined` if the position's FEN fails to parse (shouldn't happen for a library
 * position — the integrity suite checks this — but conservative rather than throwing).
 */
export function toLibraryCard(position: LibraryPosition, username: string, now: number): DrillCard | undefined {
  const sideToMove = sideToMoveOf(position.fen)
  if (!sideToMove) return undefined

  return {
    id: libraryCardId(position.id),
    username,
    fen: position.fen,
    sideToMove,
    solutionLine: position.solutionLine,
    userMove: '',
    gameId: '',
    playedAt: now,
    srs: { interval: 0, ease: INITIAL_EASE, dueAt: now, reps: 0 },
    source: 'library',
    theme: position.theme,
  }
}

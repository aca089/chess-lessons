// Accessors for the player-agnostic `moveEvals` table.
// No React imports in this module (see AGENTS.md conventions).

import type { ChessLeakDatabase } from './schema'
import type { MoveEval } from './types'

/**
 * Put one eval, respecting the "deep overwrites shallow" rule from
 * ARCHITECTURE.md: a 'shallow' write never clobbers an existing 'deep' row for
 * the same (gameId, ply).
 */
export async function putMoveEval(
  db: ChessLeakDatabase,
  evalRow: MoveEval,
): Promise<void> {
  if (evalRow.pass === 'shallow') {
    const existing = await db.moveEvals.get([evalRow.gameId, evalRow.ply])
    if (existing && existing.pass === 'deep') return
  }
  await db.moveEvals.put(evalRow)
}

export async function putMoveEvals(
  db: ChessLeakDatabase,
  evalRows: MoveEval[],
): Promise<void> {
  for (const row of evalRows) {
    await putMoveEval(db, row)
  }
}

export async function getMoveEvalsForGame(
  db: ChessLeakDatabase,
  gameId: string,
): Promise<MoveEval[]> {
  return db.moveEvals.where('gameId').equals(gameId).sortBy('ply')
}

export async function getMoveEval(
  db: ChessLeakDatabase,
  gameId: string,
  ply: number,
): Promise<MoveEval | undefined> {
  return db.moveEvals.get([gameId, ply])
}

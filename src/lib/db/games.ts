// Accessors for the player-agnostic `games` table.
// No React imports in this module (see AGENTS.md conventions).

import type { ChessLeakDatabase } from './schema'
import type { GameRecord } from './types'

/**
 * Bulk-upsert games, deduping by uuid (`id`). `games` is immutable once written
 * per ARCHITECTURE.md, but re-importing the same game (e.g. incremental sync
 * refetching the current month) must be idempotent rather than erroring.
 */
export async function upsertGames(
  db: ChessLeakDatabase,
  games: GameRecord[],
): Promise<void> {
  if (games.length === 0) return
  const deduped = new Map<string, GameRecord>()
  for (const game of games) {
    deduped.set(game.id, game)
  }
  await db.games.bulkPut([...deduped.values()])
}

export async function getGame(
  db: ChessLeakDatabase,
  id: string,
): Promise<GameRecord | undefined> {
  return db.games.get(id)
}

export async function getAllGameIds(db: ChessLeakDatabase): Promise<string[]> {
  return db.games.toCollection().primaryKeys()
}

export async function countGames(db: ChessLeakDatabase): Promise<number> {
  return db.games.count()
}

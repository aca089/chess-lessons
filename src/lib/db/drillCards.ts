// Accessors for the player-scoped `drillCards` table.
// No React imports in this module (see AGENTS.md conventions).

import type { ChessLeakDatabase } from './schema'
import type { DrillCard } from './types'

export async function putDrillCard(
  db: ChessLeakDatabase,
  card: DrillCard,
): Promise<void> {
  await db.drillCards.put(card)
}

export async function putDrillCards(
  db: ChessLeakDatabase,
  cards: DrillCard[],
): Promise<void> {
  await db.drillCards.bulkPut(cards)
}

export async function getDrillCards(
  db: ChessLeakDatabase,
  username: string,
): Promise<DrillCard[]> {
  return db.drillCards.where('username').equals(username).toArray()
}

/** Cards due at or before `now`, for one profile, ordered soonest-due first. */
export async function getDueDrillCards(
  db: ChessLeakDatabase,
  username: string,
  now: number = Date.now(),
): Promise<DrillCard[]> {
  const cards = await db.drillCards
    .where('srs.dueAt')
    .belowOrEqual(now)
    .toArray()
  return cards
    .filter((card) => card.username === username)
    .sort((a, b) => a.srs.dueAt - b.srs.dueAt)
}

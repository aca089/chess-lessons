// Accessors for the player-scoped `leaks` table.
// No React imports in this module (see AGENTS.md conventions).
//
// `leaks` is derived data (ARCHITECTURE.md invariant): always recomputable from
// `games` + `moveEvals`. Every accessor here filters by `username` so profiles
// never see each other's diagnosis output.

import type { ChessLeakDatabase } from './schema'
import type { LeakRecord } from './types'

function leakId(username: string, leakType: string): string {
  return `${username}:${leakType}`
}

export async function putLeaks(
  db: ChessLeakDatabase,
  username: string,
  leaks: Omit<LeakRecord, 'id' | 'username'>[],
): Promise<void> {
  const rows: LeakRecord[] = leaks.map((leak) => ({
    ...leak,
    username,
    id: leakId(username, leak.leakType),
  }))
  await db.leaks.bulkPut(rows)
}

export async function getLeaks(
  db: ChessLeakDatabase,
  username: string,
): Promise<LeakRecord[]> {
  return db.leaks.where('username').equals(username).toArray()
}

/**
 * Wipe only derived data for one profile. Per ARCHITECTURE.md, this must never
 * touch `games` or `moveEvals` — the expensive, player-agnostic source of truth.
 */
export async function clearDerived(
  db: ChessLeakDatabase,
  username: string,
): Promise<void> {
  await db.leaks.where('username').equals(username).delete()
}

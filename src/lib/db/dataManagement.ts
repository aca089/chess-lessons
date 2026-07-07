// Explicit, destructive data-management operations (T040): deleting a single
// profile, or erasing the whole local database. ADR-0006 makes profile
// *switching* strictly non-destructive, so both operations here must only run
// when the user explicitly asks for them — never as a side effect of anything
// else. Everything deleted is recomputable from the public Chess.com API
// (ADR-0001), so data loss here is safe by design; the cost is re-analysis
// time, which callers should warn about before invoking these.
// No React imports in this module (see AGENTS.md conventions).

import type { ChessLeakDatabase } from './schema'
import { createDatabase } from './schema'

const META_ID = 'singleton' as const

function usernamesMatch(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

/**
 * How many local profiles reference a given game (by playing in it, as
 * either color). `games`/`moveEvals`/`analysisState` are player-agnostic
 * (ARCHITECTURE.md) and may be shared across profiles who played each other,
 * so a game can only be deleted once no remaining profile references it.
 */
async function countReferencingProfiles(
  db: ChessLeakDatabase,
  gameWhiteUsername: string,
  gameBlackUsername: string,
  excludingUsername: string,
): Promise<number> {
  const profiles = await db.profiles.toArray()
  return profiles.filter(
    (p) =>
      !usernamesMatch(p.username, excludingUsername) &&
      (usernamesMatch(p.username, gameWhiteUsername) || usernamesMatch(p.username, gameBlackUsername)),
  ).length
}

/**
 * Summary of what {@link deleteProfileData} would remove, for confirmation UI.
 * Computed without mutating anything.
 */
export interface ProfileDeletionPreview {
  username: string
  /** Number of games this profile played, regardless of whether another profile shares them. */
  gameCount: number
  /** Of those, how many are exclusively this profile's (will actually be deleted). */
  exclusiveGameCount: number
}

/** Find every game row where `username` played as either color. */
async function gamesForUsername(db: ChessLeakDatabase, username: string) {
  const all = await db.games.toArray()
  return all.filter(
    (g) => usernamesMatch(g.white.username, username) || usernamesMatch(g.black.username, username),
  )
}

export async function previewProfileDeletion(
  db: ChessLeakDatabase,
  username: string,
): Promise<ProfileDeletionPreview> {
  const games = await gamesForUsername(db, username)
  let exclusiveGameCount = 0
  for (const game of games) {
    const refs = await countReferencingProfiles(db, game.white.username, game.black.username, username)
    if (refs === 0) exclusiveGameCount += 1
  }
  return { username, gameCount: games.length, exclusiveGameCount }
}

/**
 * Removes one profile: its `profiles` row, its `leaks` and `drillCards`, and
 * any `games`/`moveEvals`/`analysisState` not referenced by another local
 * profile's imported set. Clears `meta.activeUsername` if it pointed at this
 * profile. Never touches another profile's data (ADR-0006's non-destructive
 * switching guarantee extends to deletion of an unrelated profile).
 */
export async function deleteProfileData(db: ChessLeakDatabase, username: string): Promise<void> {
  const games = await gamesForUsername(db, username)

  const gameIdsToDelete: string[] = []
  for (const game of games) {
    const refs = await countReferencingProfiles(db, game.white.username, game.black.username, username)
    if (refs === 0) gameIdsToDelete.push(game.id)
  }

  await db.transaction(
    'rw',
    [db.games, db.moveEvals, db.analysisState, db.leaks, db.drillCards, db.profiles, db.meta],
    async () => {
      if (gameIdsToDelete.length > 0) {
        await db.games.bulkDelete(gameIdsToDelete)
        await db.moveEvals.where('gameId').anyOf(gameIdsToDelete).delete()
        await db.analysisState.bulkDelete(gameIdsToDelete)
      }

      await db.leaks.where('username').equals(username).delete()
      await db.drillCards.where('username').equals(username).delete()
      await db.profiles.delete(username)

      const meta = await db.meta.get(META_ID)
      if (meta?.activeUsername && usernamesMatch(meta.activeUsername, username)) {
        await db.meta.put({ id: META_ID, activeUsername: undefined })
      }
    },
  )
}

/**
 * Deletes the entire local database and returns a freshly-opened instance in
 * its place. Callers must swap their reference to the shared `db` singleton
 * (see `src/lib/db/index.ts`) to the returned instance — Dexie connection
 * handles do not survive `Dexie.delete()`, so continuing to use the old
 * instance after erasing throws `DatabaseClosedError` on the next operation.
 */
export async function eraseAllData(db: ChessLeakDatabase): Promise<ChessLeakDatabase> {
  const name = db.name
  db.close()
  await db.delete()
  const fresh = createDatabase(name)
  await fresh.open()
  return fresh
}

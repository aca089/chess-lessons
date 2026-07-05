// Accessors for `profiles` and the singleton `meta` table.
// No React imports in this module (see AGENTS.md conventions).
//
// Switching the active profile must never delete or mutate another profile's
// data (ARCHITECTURE.md / ADR-0006) — it only flips `meta.activeUsername`.

import type { ChessLeakDatabase } from './schema'
import type { ProfileRecord } from './types'

const META_ID = 'singleton' as const

export async function upsertProfile(
  db: ChessLeakDatabase,
  profile: ProfileRecord,
): Promise<void> {
  const existing = await db.profiles.get(profile.username)
  await db.profiles.put({ ...existing, ...profile })
}

export async function getProfile(
  db: ChessLeakDatabase,
  username: string,
): Promise<ProfileRecord | undefined> {
  return db.profiles.get(username)
}

export async function getAllProfiles(
  db: ChessLeakDatabase,
): Promise<ProfileRecord[]> {
  return db.profiles.toArray()
}

export async function getActiveUsername(
  db: ChessLeakDatabase,
): Promise<string | undefined> {
  const meta = await db.meta.get(META_ID)
  return meta?.activeUsername
}

/** Select the active profile. Does not touch any other profile's rows. */
export async function setActiveUsername(
  db: ChessLeakDatabase,
  username: string,
): Promise<void> {
  await db.meta.put({ id: META_ID, activeUsername: username })
}

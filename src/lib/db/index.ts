// Dexie schema + typed accessors.
// No React imports in this module (see AGENTS.md conventions).

export { ChessLeakDatabase, createDatabase } from './schema'
export * from './types'

export { upsertGames, getGame, getAllGameIds, countGames } from './games'
export {
  putMoveEval,
  putMoveEvals,
  getMoveEvalsForGame,
  getMoveEval,
} from './moveEvals'
export {
  getAnalysisState,
  setAnalysisStatus,
  getGameIdsByStatus,
} from './analysisState'
export { putLeaks, getLeaks, clearDerived } from './leaks'
export {
  putDrillCard,
  putDrillCards,
  getDrillCards,
  getDueDrillCards,
} from './drillCards'
export {
  upsertProfile,
  getProfile,
  getAllProfiles,
  getActiveUsername,
  setActiveUsername,
} from './profiles'
export {
  deleteProfileData,
  eraseAllData,
  previewProfileDeletion,
  type ProfileDeletionPreview,
} from './dataManagement'

import { createDatabase, type ChessLeakDatabase } from './schema'

/**
 * Default shared database instance for app code. Tests should create their
 * own. This is `let`, not `const`, because `eraseAllData` deletes the
 * underlying Dexie connection and must be followed by a fresh instance —
 * `setSharedDatabase` below is how callers (the "Erase all data" flow) swap
 * every existing `import { db } from '../lib/db'` over to it. ESM named
 * imports are live bindings, so reassigning this module-level variable is
 * visible to every importer without them re-importing anything.
 */
export let db: ChessLeakDatabase = createDatabase()

/** Swap the shared `db` instance app-wide (used after `eraseAllData`). */
export function setSharedDatabase(next: ChessLeakDatabase): void {
  db = next
}

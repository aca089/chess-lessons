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

import { createDatabase } from './schema'

/** Default shared database instance for app code. Tests should create their own. */
export const db = createDatabase()

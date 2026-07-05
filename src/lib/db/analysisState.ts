// Accessors for the player-agnostic `analysisState` table.
// No React imports in this module (see AGENTS.md conventions).

import type { ChessLeakDatabase } from './schema'
import type { AnalysisStateRecord, AnalysisStatus } from './types'

export async function getAnalysisState(
  db: ChessLeakDatabase,
  gameId: string,
): Promise<AnalysisStateRecord | undefined> {
  return db.analysisState.get(gameId)
}

/** Transition (or create) the analysis-state row for a game. */
export async function setAnalysisStatus(
  db: ChessLeakDatabase,
  gameId: string,
  status: AnalysisStatus,
): Promise<void> {
  await db.analysisState.put({ gameId, status, updatedAt: Date.now() })
}

export async function getGameIdsByStatus(
  db: ChessLeakDatabase,
  status: AnalysisStatus,
): Promise<string[]> {
  return db.analysisState.where('status').equals(status).primaryKeys()
}

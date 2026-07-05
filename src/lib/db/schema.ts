// Dexie database schema and version history.
// No React imports in this module (see AGENTS.md conventions).
//
// Migration pattern: never mutate a shipped `.stores()` version block. To change
// the schema, add a new `this.version(N).stores({...})` block above the previous
// ones are declared (Dexie applies them in ascending order) and, if data needs
// reshaping, chain `.upgrade(tx => ...)` on the new version. Keep old version
// blocks in place forever so upgrades from any prior version still work.

import Dexie, { type EntityTable } from 'dexie'
import type {
  AnalysisStateRecord,
  DrillCard,
  GameRecord,
  LeakRecord,
  MetaRecord,
  MoveEval,
  ProfileRecord,
} from './types'

export class ChessLeakDatabase extends Dexie {
  games!: EntityTable<GameRecord, 'id'>
  moveEvals!: EntityTable<MoveEval, 'gameId'>
  analysisState!: EntityTable<AnalysisStateRecord, 'gameId'>
  leaks!: EntityTable<LeakRecord, 'id'>
  drillCards!: EntityTable<DrillCard, 'id'>
  profiles!: EntityTable<ProfileRecord, 'username'>
  meta!: EntityTable<MetaRecord, 'id'>

  constructor(name = 'chess-leak-finder') {
    super(name)

    // Version 1. `moveEvals` uses a compound primary key [gameId+ply] per
    // ARCHITECTURE.md; Dexie represents a compound key with '+' in the schema
    // string. `drillCards.srs.dueAt` is indexed via the dotted path so the
    // scheduler can query due cards without a full table scan.
    this.version(1).stores({
      games: 'id, endTime',
      moveEvals: '[gameId+ply], gameId',
      analysisState: 'gameId, status',
      leaks: 'id, username, leakType, [username+leakType]',
      drillCards: 'id, username, gameId, srs.dueAt',
      profiles: 'username',
      meta: 'id',
    })
  }
}

export function createDatabase(name?: string): ChessLeakDatabase {
  return new ChessLeakDatabase(name)
}

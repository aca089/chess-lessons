// Shared type definitions for the persistence layer.
// No React imports in this module (see AGENTS.md conventions).
//
// These mirror the data model in docs/ARCHITECTURE.md. Other modules (pgn parser,
// engine, diagnosis) own the logic that produces these values; this file only
// describes the shapes Dexie persists.

/** A single move within a normalized game, as parsed from PGN (see T004). */
export interface GameMove {
  san: string
  fenAfter: string
  /** Clock remaining after this move, in seconds. Undefined if PGN had no %clk. */
  clockSecs?: number
}

/**
 * Normalized, immutable game record. Player-agnostic (ADR-0006): keyed by the
 * chess.com game uuid, shared across all local profiles.
 */
export interface GameRecord {
  /** chess.com uuid — primary key. */
  id: string
  url: string
  timeClass: string
  timeControl: string
  rated: boolean
  eco?: string
  endTime: number
  white: { username: string; rating: number; result: string }
  black: { username: string; rating: number; result: string }
  termination?: string
  moves: GameMove[]
}

export type AnalysisPass = 'shallow' | 'deep'

/**
 * Per-ply engine evaluation. Player-agnostic. Immutable per (gameId, ply, pass);
 * a 'deep' write for a ply supersedes any 'shallow' row for the same ply.
 */
export interface MoveEval {
  gameId: string
  ply: number
  pass: AnalysisPass
  cp?: number
  mate?: number
  bestLine: string[]
  depth: number
}

export type AnalysisStatus = 'pending' | 'shallow-done' | 'done'

/** Tracks per-game pipeline progress so analysis can resume after a crash/reload. */
export interface AnalysisStateRecord {
  gameId: string
  status: AnalysisStatus
  updatedAt: number
}

/** A single evidenced occurrence of a leak in one of the user's games. */
export interface LeakEvent {
  gameId: string
  ply: number
  [key: string]: unknown
}

/**
 * Derived, player-scoped diagnosis output. Recomputable from `games` + `moveEvals`
 * at any time — never a source of truth.
 */
export interface LeakRecord {
  /** Synthetic key: `${username}:${leakType}`. */
  id?: string
  username: string
  leakType: string
  events: LeakEvent[]
  gamesAffected: number
  eloCost: number
  confidence: number
  computedAt: number
}

export interface SrsState {
  interval: number
  ease: number
  dueAt: number
  reps: number
  /**
   * Set once a card has "graduated" (reps >= 5 and interval > 60 days, per
   * T017's acceptance criteria): excluded from the daily queue but kept in
   * the table for stats. Optional/undefined means "not retired" so existing
   * cards (and every fixture predating T017) remain valid without a
   * migration — see docs/ARCHITECTURE.md's `drillCards` schema.
   */
  retired?: boolean
}

/**
 * Cached refutation of the user's original move, computed once on demand by
 * the engine (T038: `Engine.evaluate` on the position after `userMove`) and
 * persisted here so repeat visits to the same card don't re-run the engine.
 * Optional/undefined means "not yet computed" — existing cards (and every
 * fixture predating T038) remain valid without a migration, same pattern as
 * `SrsState.retired` (T017).
 */
export interface RefutationCache {
  line: string[]
  /** Position eval once the refutation line is fully played out (side to move in that final position). */
  evalAfter: { cp?: number; mate?: number }
}

/**
 * Player-scoped drill card generated from one of the user's mistakes, or (T039) a curated
 * practice position topping up the queue when there aren't enough game-sourced cards due.
 */
export interface DrillCard {
  id: string
  username: string
  fen: string
  sideToMove: 'w' | 'b'
  solutionLine: string[]
  /**
   * The move that was actually played and lost ground, for game-sourced cards. Empty string for
   * library cards (T039): there is no "original mistake" to record — nothing upstream captures a
   * wrong move the user plays live during a drill session, only the SRS grade (see
   * implementation-notes.md's T039 deviation entry).
   */
  userMove: string
  /** Empty string for library cards (T039) — there is no source game to look up. */
  gameId: string
  playedAt: number
  srs: SrsState
  /** Cached engine refutation of `userMove`, computed lazily (T038). Never populated for library cards. */
  refutation?: RefutationCache
  /**
   * Provenance tag (T039): `'library'` for curated practice positions, undefined/omitted for
   * game-sourced cards (the pre-T039 default) — so every existing `DrillCard` literal and fixture
   * still type-checks without migration, same additive-optional pattern as `SrsState.retired`
   * (T017) and `refutation` (T038).
   */
  source?: 'library'
  /** One-line theme for the "Practice position · {theme}" badge. Only set when `source === 'library'`. */
  theme?: string
}

/** One local profile. Keyed by username; multiple profiles may coexist. */
export interface ProfileRecord {
  username: string
  rating?: number
  lastSyncAt?: number
  settings?: Record<string, unknown>
}

/** Singleton row selecting which profile is active. Always keyed by id 'singleton'. */
export interface MetaRecord {
  id: 'singleton'
  activeUsername?: string
}

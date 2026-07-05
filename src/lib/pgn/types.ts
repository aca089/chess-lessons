// Types for the PGN parser module: raw Chess.com game input and normalized output.
// No React imports in this module (see AGENTS.md conventions).

/** Per-player result enum as returned by the Chess.com API (white.result / black.result). */
export type ChesscomPlayerResult =
  | 'win'
  | 'checkmated'
  | 'agreed'
  | 'repetition'
  | 'timeout'
  | 'resigned'
  | 'stalemate'
  | 'lose'
  | 'insufficient'
  | 'abandoned'
  | 'kingofthehill'
  | 'threecheck'
  | 'timevsinsufficient'
  | 'bughousepartnerlose'

/** Minimal shape of a Chess.com game object, scoped to the fields this parser needs. */
export interface ChesscomGame {
  uuid: string
  url?: string
  pgn: string
  time_class?: string
  time_control: string
  rated?: boolean
  rules?: string
  eco?: string
  end_time: number
  white: {
    username: string
    rating: number
    result: ChesscomPlayerResult
  }
  black: {
    username: string
    rating: number
    result: ChesscomPlayerResult
  }
}

/** One parsed move with clock/timing data extracted from the PGN comment. */
export interface GameMove {
  ply: number
  san: string
  fenAfter: string
  /** Clock remaining after this move, in seconds, at 0.1s precision. */
  clockSecs: number
  /** Time spent making this move: previous clock - this clock + increment, clamped to >= 0. */
  timeSpentSecs: number
}

export interface TimeControl {
  /** Base time in seconds. */
  baseSecs: number
  /** Increment in seconds per move (0 if none). */
  incrementSecs: number
}

/** Per-player metadata normalized from the raw game + PGN headers. */
export interface PlayerInfo {
  username: string
  rating: number
  result: ChesscomPlayerResult
}

/** Normalized Game model — matches the `games` table shape in docs/ARCHITECTURE.md. */
export interface Game {
  id: string
  white: PlayerInfo
  black: PlayerInfo
  eco: string | undefined
  ecoUrl: string | undefined
  timeControl: TimeControl
  endTime: number
  termination: string | undefined
  moves: GameMove[]
}

export interface ParseFailure {
  uuid: string | undefined
  reason: string
}

export interface ParseBatchResult {
  games: Game[]
  failures: ParseFailure[]
}

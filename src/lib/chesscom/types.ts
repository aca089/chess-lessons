// Typed shapes for the subset of Chess.com public API fields the app uses.
// See docs/reference/chesscom-api.md for the verified source of truth.

export interface ChessComProfile {
  username: string
  player_id: number
  avatar?: string
  url: string
  status?: string
}

export interface ChessComStatsRecord {
  last?: {
    rating: number
    date?: number
    rd?: number
  }
  best?: {
    rating: number
    date?: number
    game?: string
  }
  record?: {
    win: number
    loss: number
    draw: number
  }
}

export interface ChessComStats {
  chess_rapid?: ChessComStatsRecord
  chess_blitz?: ChessComStatsRecord
  chess_bullet?: ChessComStatsRecord
  [key: string]: ChessComStatsRecord | undefined
}

export interface ChessComArchivesResponse {
  archives: string[]
}

export type GameResult =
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
  | '50move'
  | 'timevsinsufficient'
  | 'kingofthehill'
  | 'threecheck'
  | 'bughousepartnerlose'

export interface ChessComPlayerResult {
  username: string
  rating: number
  result: GameResult
  '@id'?: string
  uuid?: string
}

export interface ChessComGame {
  uuid: string
  url: string
  pgn: string
  time_class: string
  time_control: string
  rated: boolean
  rules: string
  eco?: string
  end_time: number
  fen: string
  white: ChessComPlayerResult
  black: ChessComPlayerResult
  accuracies?: {
    white: number
    black: number
  }
}

export interface ChessComMonthResponse {
  games: ChessComGame[]
}

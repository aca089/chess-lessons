// Curated practice-position library (T039). Hand-verified fixtures shipped with the app so the
// drill queue is never empty even for a brand-new profile with no analyzed games yet.
//
// Every position here was mechanically verified before being committed (see this task's
// completion notes for the verification method, mirroring T011/T026's fixture-verification
// approach): the FEN parses as a legal chess.js position, every move in `solutionLine` is legal
// from that FEN in sequence, and — for the six *tactic* categories (everything except
// `endgame-technique` and `conversion-technique`, which are technique drills rather than "spot
// the tactic" puzzles) — the first solution move either delivers mate or the full solution line
// nets the mover >=2 points of material (`materialSwing`/`applyLine`, the same checkers T011's
// motif classifier and T038's explanation module use), per this task's acceptance criteria.
//
// No React/DB imports here (see AGENTS.md) — this is a pure data module.

/** The 8 supported library categories (task AC, verbatim). */
export type LibraryCategory =
  | 'fork'
  | 'pin-skewer'
  | 'back-rank'
  | 'discovered-attack'
  | 'trapped-piece'
  | 'hanging-piece'
  | 'conversion-technique'
  | 'endgame-technique'

/** One curated practice position. */
export interface LibraryPosition {
  /** Stable id, unique across the whole library (used as the drill card's persisted id suffix). */
  id: string
  category: LibraryCategory
  fen: string
  /** SAN solution line starting with the key move, same shape as a drill card's `solutionLine`. */
  solutionLine: string[]
  /** One-line theme shown in the "Practice position · {theme}" provenance badge. */
  theme: string
}

// --- fork (8) ---
const FORK: LibraryPosition[] = [
  { id: 'fork-1', category: 'fork', fen: 'r3k3/8/N7/8/8/8/8/4K3 w - - 0 1', solutionLine: ['Nc7+', 'Kf8', 'Nxa8'], theme: 'Knight fork wins the rook' },
  { id: 'fork-2', category: 'fork', fen: '4k3/3r1r2/8/8/2N5/8/8/4K3 w - - 0 1', solutionLine: ['Ne5', 'Kf8', 'Nxd7'], theme: 'Knight fork of two rooks' },
  { id: 'fork-3', category: 'fork', fen: 'r3k1n1/8/8/8/8/8/6B1/4K3 w - - 0 1', solutionLine: ['Bd5', 'Rb8', 'Bxg8'], theme: 'Bishop fork wins a knight' },
  { id: 'fork-4', category: 'fork', fen: 'r3k3/8/8/8/8/8/8/3QK3 w - - 0 1', solutionLine: ['Qa4+', 'Kf8', 'Qxa8+'], theme: 'Queen fork of king and rook' },
  { id: 'fork-5', category: 'fork', fen: '2r2k2/5r2/8/8/4N3/8/8/4K3 w - - 0 1', solutionLine: ['Nd6+', 'Kg8', 'Nxc8'], theme: 'Knight fork with check' },
  { id: 'fork-6', category: 'fork', fen: 'r1r3k1/8/8/8/2N5/8/8/4K3 w - - 0 1', solutionLine: ['Nb6', 'Rcb8', 'Nxa8'], theme: 'Knight fork of two rooks' },
  { id: 'fork-7', category: 'fork', fen: '1r1r2k1/8/8/4N3/8/8/8/4K3 w - - 0 1', solutionLine: ['Nc6', 'Rdc8', 'Nxb8'], theme: 'Knight fork of two rooks' },
  { id: 'fork-8', category: 'fork', fen: '6k1/8/3r4/2r5/8/2N5/8/4K3 w - - 0 1', solutionLine: ['Ne4', 'Kh8', 'Nxc5'], theme: 'Knight fork of two rooks' },
]

// --- pin-skewer (8) ---
const PIN_SKEWER: LibraryPosition[] = [
  { id: 'pin-1', category: 'pin-skewer', fen: '4k3/8/8/4n3/8/8/8/R6K w - - 0 1', solutionLine: ['Re1', 'Kf8', 'Rxe5'], theme: 'Rook pins a knight to the king' },
  { id: 'pin-2', category: 'pin-skewer', fen: '8/8/5B2/8/8/2n5/1k5K/8 w - - 0 1', solutionLine: ['Bd4', 'Ka3', 'Bxc3'], theme: 'Bishop pins a knight to the king' },
  { id: 'pin-3', category: 'pin-skewer', fen: '8/8/8/8/2n3k1/8/8/Q6K w - - 0 1', solutionLine: ['Qa4', 'Kf5', 'Qxc4'], theme: 'Queen pins a knight to the king' },
  { id: 'pin-4', category: 'pin-skewer', fen: '8/8/8/8/2q3k1/8/8/R6K w - - 0 1', solutionLine: ['Ra4', 'Qd4', 'Rxd4+'], theme: 'Rook skewers the queen off its rank' },
  { id: 'pin-5', category: 'pin-skewer', fen: '4k3/8/8/4r3/8/8/8/R6K w - - 0 1', solutionLine: ['Re1', 'Kf8', 'Rxe5'], theme: 'Rook pins a rook to the king' },
  { id: 'pin-6', category: 'pin-skewer', fen: '2k5/8/8/8/2n5/8/8/2Q1K3 w - - 0 1', solutionLine: ['Qc2', 'Kd8', 'Qxc4'], theme: 'Queen pins a knight to the king' },
  { id: 'pin-7', category: 'pin-skewer', fen: '2k5/8/2n5/8/8/8/8/2Q1K3 w - - 0 1', solutionLine: ['Qc2', 'Kd8', 'Qxc6'], theme: 'Queen pins a knight to the king' },
  { id: 'pin-8', category: 'pin-skewer', fen: '2k5/2n5/8/8/8/8/8/2Q1K3 w - - 0 1', solutionLine: ['Qc2', 'Kd8', 'Qxc7'], theme: 'Queen pins a knight to the king' },
]

// --- back-rank (8) ---
const BACK_RANK: LibraryPosition[] = [
  { id: 'back-rank-1', category: 'back-rank', fen: '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', solutionLine: ['Ra8#'], theme: 'Rook mates on the back rank' },
  { id: 'back-rank-2', category: 'back-rank', fen: '6k1/5ppp/8/8/8/8/8/4K2Q w - - 0 1', solutionLine: ['Qa8#'], theme: 'Queen mates on the back rank' },
  { id: 'back-rank-3', category: 'back-rank', fen: '7k/8/8/8/8/8/5PPP/r5K1 b - - 0 1', solutionLine: ['Rb1#'], theme: 'Rook mates on the back rank' },
  { id: 'back-rank-4', category: 'back-rank', fen: '7k/5ppp/8/8/8/8/8/R6K w - - 0 1', solutionLine: ['Ra8#'], theme: 'Rook mates on the back rank' },
  { id: 'back-rank-5', category: 'back-rank', fen: '6k1/5ppp/8/8/8/8/6P1/R3K3 w - - 0 1', solutionLine: ['Ra8#'], theme: 'Rook mates on the back rank' },
  { id: 'back-rank-6', category: 'back-rank', fen: '6k1/5ppp/8/8/8/8/1P6/4K2Q w - - 0 1', solutionLine: ['Qa8#'], theme: 'Queen mates on the back rank' },
  { id: 'back-rank-7', category: 'back-rank', fen: '6k1/5ppp/8/8/8/7P/8/R3K3 w - - 0 1', solutionLine: ['Ra8#'], theme: 'Rook mates on the back rank' },
  { id: 'back-rank-8', category: 'back-rank', fen: '6k1/5ppp/8/8/7P/8/8/R3K3 w - - 0 1', solutionLine: ['Ra8#'], theme: 'Rook mates on the back rank' },
]

// --- discovered-attack (8) ---
const DISCOVERED_ATTACK: LibraryPosition[] = [
  { id: 'disc-1', category: 'discovered-attack', fen: 'q3k3/8/8/8/8/8/N7/R3K3 w - - 0 1', solutionLine: ['Nb4', 'Kd8', 'Rxa8+'], theme: 'Knight unveils a rook attack' },
  { id: 'disc-2', category: 'discovered-attack', fen: '3r3k/8/8/8/8/8/1N6/Q3K3 w - - 0 1', solutionLine: ['Nc4', 'Rd4', 'Qxd4'], theme: 'Knight unveils a queen attack' },
  { id: 'disc-3', category: 'discovered-attack', fen: '4k3/8/8/8/8/8/4K3/RN5q w - - 0 1', solutionLine: ['Na3', 'Kf8', 'Rxh1'], theme: 'Knight unveils a rook attack' },
  { id: 'disc-4', category: 'discovered-attack', fen: '4k2r/8/8/8/7b/8/8/4K2Q b - - 0 1', solutionLine: ['Bg5', 'Ke2', 'Rxh1'], theme: 'Bishop unveils a rook attack' },
  { id: 'disc-5', category: 'discovered-attack', fen: 'q3k3/8/8/8/8/8/N7/R3K3 w - - 0 1', solutionLine: ['Nb4', 'Qc6', 'Nxc6'], theme: 'Knight unveils a rook attack' },
  { id: 'disc-6', category: 'discovered-attack', fen: '7k/q7/8/8/8/8/N7/R3K3 w - - 0 1', solutionLine: ['Nb4', 'Kh7', 'Rxa7+'], theme: 'Knight unveils a rook attack' },
  { id: 'disc-7', category: 'discovered-attack', fen: '3k3q/8/8/8/8/8/7N/4K2R w - - 0 1', solutionLine: ['Ng4', 'Kc7', 'Rxh8'], theme: 'Knight unveils a rook attack' },
  { id: 'disc-8', category: 'discovered-attack', fen: '6k1/q7/8/8/8/8/N7/R3K3 w - - 0 1', solutionLine: ['Nc3', 'Kh8', 'Rxa7'], theme: 'Knight unveils a rook attack' },
]

// --- trapped-piece (8) ---
const TRAPPED_PIECE: LibraryPosition[] = [
  { id: 'trap-1', category: 'trapped-piece', fen: 'n3k3/8/1P6/1R6/8/8/6B1/4K3 w - - 0 1', solutionLine: ['Bh1', 'Nc7', 'bxc7'], theme: 'Trapped knight has no safe square' },
  { id: 'trap-2', category: 'trapped-piece', fen: '4k3/7b/8/8/8/8/1R6/Q4KR1 w - - 0 1', solutionLine: ['Qb1', 'Kf8', 'Qxh7'], theme: 'Trapped bishop on the rim' },
  { id: 'trap-3', category: 'trapped-piece', fen: '2QBk3/8/8/n7/8/7R/8/1R2K3 w - - 0 1', solutionLine: ['Qc1', 'Kf8', 'Bxa5'], theme: 'Trapped knight has no safe square' },
  { id: 'trap-4', category: 'trapped-piece', fen: '4k2r/8/8/8/5q2/6b1/8/3K3N b - - 0 1', solutionLine: ['Rh5', 'Kc2', 'Rxh1'], theme: 'Trapped knight in the corner' },
  { id: 'trap-5', category: 'trapped-piece', fen: 'n3k3/6B1/1P6/1R6/8/8/8/4K3 w - - 0 1', solutionLine: ['Bh6', 'Nc7', 'bxc7'], theme: 'Trapped knight has no safe square' },
  { id: 'trap-6', category: 'trapped-piece', fen: '4k3/7b/8/8/8/1R6/8/Q4KR1 w - - 0 1', solutionLine: ['Qb1', 'Kf8', 'Qxh7'], theme: 'Trapped bishop on the rim' },
  { id: 'trap-7', category: 'trapped-piece', fen: '1QB1k3/8/8/n7/8/7R/8/1R2K3 w - - 0 1', solutionLine: ['Qc7', 'Kf8', 'Qxa5'], theme: 'Trapped knight has no safe square' },
  { id: 'trap-8', category: 'trapped-piece', fen: '4k2r/8/8/8/6q1/6b1/8/3K3N b - - 0 1', solutionLine: ['Rh5', 'Kc2', 'Rxh1'], theme: 'Trapped knight in the corner' },
]

// --- hanging-piece (8) ---
const HANGING_PIECE: LibraryPosition[] = [
  { id: 'hanging-1', category: 'hanging-piece', fen: '4k3/8/8/8/8/8/1n6/Q3K3 w - - 0 1', solutionLine: ['Qxb2'], theme: 'Undefended knight, free capture' },
  { id: 'hanging-2', category: 'hanging-piece', fen: '4k3/8/8/8/3b4/8/8/Q3K3 w - - 0 1', solutionLine: ['Qxd4'], theme: 'Undefended bishop, free capture' },
  { id: 'hanging-3', category: 'hanging-piece', fen: '4k3/8/8/8/8/8/1r6/Q3K3 w - - 0 1', solutionLine: ['Qxb2'], theme: 'Undefended rook, free capture' },
  { id: 'hanging-4', category: 'hanging-piece', fen: '4k3/8/8/8/8/2b5/8/Q3K3 w - - 0 1', solutionLine: ['Qxc3'], theme: 'Undefended bishop, free capture' },
  { id: 'hanging-5', category: 'hanging-piece', fen: '4k3/n7/8/8/8/8/8/Q3K3 w - - 0 1', solutionLine: ['Qxa7'], theme: 'Undefended knight, free capture' },
  { id: 'hanging-6', category: 'hanging-piece', fen: '4k3/8/8/8/8/8/8/Q2qK3 w - - 0 1', solutionLine: ['Qxd1'], theme: 'Undefended queen, free capture' },
  { id: 'hanging-7', category: 'hanging-piece', fen: '4k3/8/8/8/8/8/1K6/Q5n1 w - - 0 1', solutionLine: ['Qxg1'], theme: 'Undefended knight, free capture' },
  { id: 'hanging-8', category: 'hanging-piece', fen: '4k3/8/8/8/8/8/8/Q1r1K3 w - - 0 1', solutionLine: ['Qxc1'], theme: 'Undefended rook, free capture' },
]

// --- endgame-technique (8) — king + pawn endgame technique (opposition/outflanking) ---
const ENDGAME_TECHNIQUE: LibraryPosition[] = [
  { id: 'endgame-1', category: 'endgame-technique', fen: '3k4/8/3K4/3P4/8/8/8/8 w - - 0 1', solutionLine: ['Ke6'], theme: 'King and pawn endgame: take the opposition' },
  { id: 'endgame-2', category: 'endgame-technique', fen: '8/3k4/8/4KP2/8/8/8/8 w - - 0 1', solutionLine: ['Kd5'], theme: 'King and pawn endgame: outflank the defender' },
  { id: 'endgame-3', category: 'endgame-technique', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', solutionLine: ['Kd6'], theme: 'King and pawn endgame: take the opposition' },
  { id: 'endgame-4', category: 'endgame-technique', fen: '2k5/8/2K5/2P5/8/8/8/8 w - - 0 1', solutionLine: ['Kb6'], theme: 'King and pawn endgame: take the opposition' },
  { id: 'endgame-5', category: 'endgame-technique', fen: '5k2/8/5K2/5P2/8/8/8/8 w - - 0 1', solutionLine: ['Ke6'], theme: 'King and pawn endgame: take the opposition' },
  { id: 'endgame-6', category: 'endgame-technique', fen: '8/8/3k4/3P4/3K4/8/8/8 b - - 0 1', solutionLine: ['Ke7'], theme: 'King and pawn endgame: hold the opposition' },
  { id: 'endgame-7', category: 'endgame-technique', fen: '6k1/8/6K1/6P1/8/8/8/8 w - - 0 1', solutionLine: ['Kf6'], theme: 'King and pawn endgame: take the opposition' },
  { id: 'endgame-8', category: 'endgame-technique', fen: '1k6/8/1K6/1P6/8/8/8/8 w - - 0 1', solutionLine: ['Ka6'], theme: 'King and pawn endgame: outflank the defender' },
]

// --- conversion-technique (8) — converting a decisive material/positional advantage cleanly ---
const CONVERSION_TECHNIQUE: LibraryPosition[] = [
  { id: 'conversion-1', category: 'conversion-technique', fen: '4k3/8/8/8/8/8/4P3/4K1R1 w - - 0 1', solutionLine: ['Rg8+'], theme: 'Activate the rook to force progress' },
  { id: 'conversion-2', category: 'conversion-technique', fen: '5k2/4P3/4K3/8/8/8/8/8 w - - 0 1', solutionLine: ['e8=Q+'], theme: 'Promote the pawn to convert the win' },
  { id: 'conversion-3', category: 'conversion-technique', fen: '8/4k3/8/4K3/4P3/8/8/8 w - - 0 1', solutionLine: ['Kd5'], theme: 'Advance the king to escort the pawn' },
  { id: 'conversion-4', category: 'conversion-technique', fen: '4k3/8/8/8/8/8/4PPP1/4K3 w - - 0 1', solutionLine: ['Kd2'], theme: 'Activate the king in a won position' },
  { id: 'conversion-5', category: 'conversion-technique', fen: '2r1k3/8/8/8/8/8/8/2R1K3 w - - 0 1', solutionLine: ['Rxc8+'], theme: 'Trade down to simplify a winning endgame' },
  { id: 'conversion-6', category: 'conversion-technique', fen: '4k1r1/8/8/8/8/8/8/4K1R1 w - - 0 1', solutionLine: ['Rxg8+'], theme: 'Trade down to simplify a winning endgame' },
  { id: 'conversion-7', category: 'conversion-technique', fen: 'q3k3/8/8/8/8/8/8/Q3K3 w - - 0 1', solutionLine: ['Qxa8+'], theme: 'Trade down to simplify a winning endgame' },
  { id: 'conversion-8', category: 'conversion-technique', fen: '4k3/8/8/8/8/8/3P1P2/4K3 w - - 0 1', solutionLine: ['Ke2'], theme: 'Activate the king in a won position' },
]

/** The full curated library — >=8 verified positions per category, >=64 total (task AC). */
export const LIBRARY_POSITIONS: LibraryPosition[] = [
  ...FORK,
  ...PIN_SKEWER,
  ...BACK_RANK,
  ...DISCOVERED_ATTACK,
  ...TRAPPED_PIECE,
  ...HANGING_PIECE,
  ...ENDGAME_TECHNIQUE,
  ...CONVERSION_TECHNIQUE,
]

/** All 8 supported categories, for iterating in tests/loaders. */
export const LIBRARY_CATEGORIES: LibraryCategory[] = [
  'fork',
  'pin-skewer',
  'back-rank',
  'discovered-attack',
  'trapped-piece',
  'hanging-piece',
  'conversion-technique',
  'endgame-technique',
]

/** Tactic categories are gated by "wins material or mates" (task AC); technique categories are not. */
export const TACTIC_CATEGORIES: LibraryCategory[] = [
  'fork',
  'pin-skewer',
  'back-rank',
  'discovered-attack',
  'trapped-piece',
  'hanging-piece',
]

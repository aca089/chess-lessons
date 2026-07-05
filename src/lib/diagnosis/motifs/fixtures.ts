// Hand-verified motif fixture positions for T011's classifier tests.
// Every fixture was mechanically verified against chess.js (legal move list,
// resulting board, and `attackers()` output) before being committed here —
// see the task's completion notes for the verification method. `fenBefore`
// is the position before the "key move"; `bestLine` is the engine's
// best-line SAN moves starting with that key move (deep-pass shape, per
// docs/reference/diagnosis-taxonomy.md and ADR-0003).

import type { Motif } from './types'

export interface MotifFixture {
  name: string
  fenBefore: string
  bestLine: string[]
  /** The motif classifyMotif should return (or is expected NOT to return, for `negative` cases). */
  expected: Motif
}

/** Positive fixtures: classifyMotif(fenBefore, bestLine) must equal `expected`. */
export const POSITIVE_FIXTURES: MotifFixture[] = [
  // --- mate-pattern (non-back-rank) ---
  {
    name: 'scholars-mate-queen-f7',
    fenBefore: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    bestLine: ['Qxf7#'],
    expected: 'mate-pattern',
  },
  {
    name: 'fools-mate-queen-h4',
    fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
    bestLine: ['Qh4#'],
    expected: 'mate-pattern',
  },
  {
    name: 'knight-mate-f7',
    fenBefore: '6rk/6pp/7N/8/8/8/8/6QK w - - 0 1',
    bestLine: ['Nf7#'],
    expected: 'mate-pattern',
  },
  {
    // Classic smothered mate: Black king on h8 is boxed in by its own rook
    // (g8) and pawns (g7, h7) — zero escape squares. White knight jumps
    // g5-f7, delivering checkmate. Verified mechanically: `chess.move('Nf7#')`
    // from this FEN returns a legal move (from g5, to f7, piece 'n'),
    // `chess.isCheckmate()` is true afterward, and Black's legal move list is
    // empty. Mate is delivered by a knight (not a rook/queen), so it cannot
    // be back-rank — a genuine non-back-rank mate pattern distinct from the
    // other knight-mate fixture above (different king position/box shape).
    name: 'smothered-mate-knight-f7',
    fenBefore: '6rk/6pp/8/6N1/8/8/8/7K w - - 0 1',
    bestLine: ['Nf7#'],
    expected: 'mate-pattern',
  },

  // --- back-rank ---
  {
    name: 'back-rank-rook-a8',
    fenBefore: '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1',
    bestLine: ['Ra8#'],
    expected: 'back-rank',
  },
  {
    name: 'back-rank-queen-a8',
    fenBefore: '6k1/5ppp/8/8/8/8/8/4K2Q w - - 0 1',
    bestLine: ['Qa8#'],
    expected: 'back-rank',
  },
  {
    name: 'back-rank-black-rook-b1',
    fenBefore: '7k/8/8/8/8/8/5PPP/r5K1 b - - 0 1',
    bestLine: ['Rb1#'],
    expected: 'back-rank',
  },
  {
    name: 'back-rank-rook-a8-corner-king',
    fenBefore: '7k/5ppp/8/8/8/8/8/R6K w - - 0 1',
    bestLine: ['Ra8#'],
    expected: 'back-rank',
  },

  // --- fork ---
  {
    name: 'fork-knight-rook-king',
    fenBefore: 'r3k3/8/N7/8/8/8/8/4K3 w - - 0 1',
    bestLine: ['Nc7+'],
    expected: 'fork',
  },
  {
    name: 'fork-knight-two-rooks',
    fenBefore: '4k3/3r1r2/8/8/2N5/8/8/4K3 w - - 0 1',
    bestLine: ['Ne5'],
    expected: 'fork',
  },
  {
    name: 'fork-bishop-rook-knight',
    fenBefore: 'r3k1n1/8/8/8/8/8/6B1/4K3 w - - 0 1',
    bestLine: ['Bd5'],
    expected: 'fork',
  },
  {
    name: 'fork-queen-king-rook',
    fenBefore: 'r3k3/8/8/8/8/8/8/3QK3 w - - 0 1',
    bestLine: ['Qa4+'],
    expected: 'fork',
  },

  // --- pin-skewer ---
  {
    name: 'pin-rook-knight-king-file',
    fenBefore: '4k3/8/8/4n3/8/8/8/R6K w - - 0 1',
    bestLine: ['Re1'],
    expected: 'pin-skewer',
  },
  {
    name: 'pin-bishop-knight-king-diagonal',
    fenBefore: '8/8/5B2/8/8/2n5/1k5K/8 w - - 0 1',
    bestLine: ['Bd4'],
    expected: 'pin-skewer',
  },
  {
    name: 'pin-queen-knight-king-rank',
    fenBefore: '8/8/8/8/2n3k1/8/8/Q6K w - - 0 1',
    bestLine: ['Qa4'],
    expected: 'pin-skewer',
  },
  {
    name: 'skewer-rook-queen-king-rank',
    fenBefore: '8/8/8/8/2q3k1/8/8/R6K w - - 0 1',
    bestLine: ['Ra4'],
    expected: 'pin-skewer',
  },

  // --- discovered-attack ---
  {
    name: 'discovered-knight-unveils-rook-file',
    fenBefore: 'q3k3/8/8/8/8/8/N7/R3K3 w - - 0 1',
    bestLine: ['Nb4'],
    expected: 'discovered-attack',
  },
  {
    name: 'discovered-knight-unveils-queen-diagonal',
    fenBefore: '7k/8/8/8/8/8/1N6/Q3K3 w - - 0 1',
    bestLine: ['Nc4+'],
    expected: 'discovered-attack',
  },
  {
    name: 'discovered-knight-unveils-rook-rank',
    fenBefore: '4k3/8/8/8/8/8/4K3/RN5q w - - 0 1',
    bestLine: ['Na3'],
    expected: 'discovered-attack',
  },
  {
    name: 'discovered-black-bishop-unveils-rook-file',
    fenBefore: '4k2r/8/8/8/7b/8/8/4K2Q b - - 0 1',
    bestLine: ['Bg5'],
    expected: 'discovered-attack',
  },

  // --- trapped-piece ---
  {
    name: 'trapped-knight-in-corner',
    fenBefore: 'n3k3/8/1P6/1R6/8/8/6B1/4K3 w - - 0 1',
    bestLine: ['Bh1'],
    expected: 'trapped-piece',
  },
  {
    name: 'trapped-bishop-on-rim',
    fenBefore: '4k3/7b/8/8/8/8/1R6/Q4KR1 w - - 0 1',
    bestLine: ['Qb1'],
    expected: 'trapped-piece',
  },
  {
    name: 'trapped-knight-on-a5',
    fenBefore: '2QBk3/8/8/n7/8/7R/8/1R2K3 w - - 0 1',
    bestLine: ['Qc1'],
    expected: 'trapped-piece',
  },
  {
    name: 'trapped-white-knight-by-black',
    fenBefore: '4k2r/8/8/8/5q2/6b1/8/3K3N b - - 0 1',
    bestLine: ['Rh5'],
    expected: 'trapped-piece',
  },

  // --- material-capture (fallback) ---
  {
    name: 'material-capture-knight-wins-pawn',
    fenBefore: '4k3/8/8/8/3p4/8/2N5/4K3 w - - 0 1',
    bestLine: ['Nxd4'],
    expected: 'material-capture',
  },
  {
    name: 'material-capture-queen-wins-pawn-with-check',
    fenBefore: '4k3/8/8/4p3/8/8/1Q6/4K3 w - - 0 1',
    bestLine: ['Qxe5+'],
    expected: 'material-capture',
  },
  {
    name: 'material-capture-rook-wins-knight',
    fenBefore: '4k3/8/8/8/8/8/8/R2nK3 w - - 0 1',
    bestLine: ['Rxd1'],
    expected: 'material-capture',
  },
  {
    name: 'material-capture-bishop-wins-bishop',
    fenBefore: '4k3/8/8/8/8/2b5/8/B3K3 w - - 0 1',
    bestLine: ['Bxc3'],
    expected: 'material-capture',
  },
]

/**
 * Near-miss negative fixtures: classifyMotif(fenBefore, bestLine) must NOT
 * equal `expected` (the motif it superficially resembles) — it should fall
 * through to a later checker or the material-capture fallback.
 */
export const NEGATIVE_FIXTURES: MotifFixture[] = [
  {
    name: 'not-mate-check-with-escape',
    fenBefore: '5k2/5ppp/8/8/8/8/8/R3K3 w - - 0 1',
    bestLine: ['Ra8+'],
    expected: 'mate-pattern', // near-miss: gives check, king has an escape square, no mate
  },
  {
    name: 'not-back-rank-mate-is-non-back-rank',
    fenBefore: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    bestLine: ['Qxf7#'],
    expected: 'back-rank', // near-miss: it IS mate, but not on the king's home rank
  },
  {
    name: 'not-fork-single-target',
    fenBefore: '4k3/1r6/8/8/2N5/8/8/4K3 w - - 0 1',
    bestLine: ['Na5'],
    expected: 'fork', // near-miss: knight attacks only one enemy piece
  },
  {
    name: 'not-fork-two-low-value-no-king',
    fenBefore: '4k3/8/8/8/2N5/8/1p1p4/6K1 w - - 0 1',
    bestLine: ['Kf2'],
    expected: 'fork', // near-miss: attacks 2 pawns, combined value 2 < 5, no king
  },
  {
    name: 'not-pin-nothing-behind-target',
    fenBefore: '6k1/8/8/8/4n3/8/8/4R2K w - - 0 1',
    bestLine: ['Re2'],
    expected: 'pin-skewer', // near-miss: rook attacks a lone knight, nothing behind it on the ray
  },
  {
    name: 'not-pin-own-piece-blocks-ray',
    fenBefore: '4k3/8/8/4n3/4P3/8/8/4R2K w - - 0 1',
    bestLine: ['Re2'],
    expected: 'pin-skewer', // near-miss: own pawn breaks the ray before it reaches the enemy pieces
  },
  {
    name: 'not-discovered-no-slider-behind',
    fenBefore: '4k3/8/8/8/3N4/8/8/4K3 w - - 0 1',
    bestLine: ['Nb5'],
    expected: 'discovered-attack', // near-miss: no sliding piece behind the knight at all
  },
  {
    name: 'not-discovered-attack-already-existed',
    fenBefore: 'r3k3/8/8/8/8/8/8/R3K1N1 w - - 0 1',
    bestLine: ['Ne2'],
    expected: 'discovered-attack', // near-miss: rook already attacked the target before the knight moved
  },
  {
    name: 'not-trapped-has-free-escape',
    fenBefore: '4k3/8/8/8/8/2B5/8/n3K3 w - - 0 1',
    bestLine: ['Bb2'],
    expected: 'trapped-piece', // near-miss: knight attacked but has a free escape square
  },
  {
    name: 'not-trapped-defended-attacker-worth-more',
    fenBefore: '4k3/8/8/3Q4/8/1r6/2n5/n5K1 w - - 0 1',
    bestLine: ['Qd4'],
    // near-miss: queen(9) attacks knight a1(3), but the knight is defended
    // by another knight on c2 — capturing there is a bad trade for the
    // queen once recaptured, so it's not a genuine material threat even
    // though both of a1's pseudo-destinations happen to be blocked by its
    // own pieces.
    expected: 'trapped-piece',
  },
]

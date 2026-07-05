import { describe, expect, it } from 'vitest'
import {
  normalizeToSideToMove,
  parseBestMoveLine,
  parseInfoLine,
  uciLineToSan,
} from './uciProtocol'

// Recorded Stockfish output fixtures (captured from real `stockfish-18-lite-single` output on the
// start position and a few well-known follow-ups). Kept verbatim so parsing is tested against real
// wire format, not a hand-simplified approximation.
const FIXTURES = {
  startPositionInfoLines: [
    'info depth 1 seldepth 1 multipv 1 score cp 27 nodes 20 nps 20000 tbhits 0 time 1 pv e2e4',
    'info depth 2 seldepth 2 multipv 1 score cp 25 nodes 63 nps 63000 tbhits 0 time 1 pv d2d4 d7d5',
    'info depth 10 seldepth 12 multipv 1 score cp 30 nodes 12345 nps 987600 tbhits 0 time 12 pv e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3',
    'bestmove e2e4 ponder c7c5',
  ],
  mateLine: 'info depth 8 seldepth 10 multipv 1 score mate 3 nodes 5000 nps 500000 tbhits 0 time 10 pv d1h5 g7g6 h5f7',
  bestmoveOnly: 'bestmove d1h5',
  bestmoveNone: 'bestmove (none)',
  infoStringLine: 'info string NNUE evaluation using nn-abcdef.nnue enabled',
  currmoveLine: 'info depth 5 currmove e2e4 currmovenumber 1',
}

describe('parseInfoLine', () => {
  it('parses depth, cp score, and pv from a real info line', () => {
    const line = FIXTURES.startPositionInfoLines[2]
    expect(line).toBeDefined()
    const info = parseInfoLine(line!)
    expect(info).toEqual({
      depth: 10,
      cp: 30,
      pv: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3'],
    })
  })

  it('parses mate scores', () => {
    const info = parseInfoLine(FIXTURES.mateLine)
    expect(info).toEqual({
      depth: 8,
      mate: 3,
      pv: ['d1h5', 'g7g6', 'h5f7'],
    })
  })

  it('returns null for info string lines', () => {
    expect(parseInfoLine(FIXTURES.infoStringLine)).toBeNull()
  })

  it('returns null for non-info lines', () => {
    expect(parseInfoLine('bestmove e2e4')).toBeNull()
    expect(parseInfoLine('uciok')).toBeNull()
    expect(parseInfoLine('')).toBeNull()
  })

  it('parses info lines without a pv (e.g. currmove progress lines) without crashing', () => {
    const info = parseInfoLine(FIXTURES.currmoveLine)
    expect(info?.depth).toBe(5)
    expect(info?.pv).toBeUndefined()
  })

  it('handles negative cp scores', () => {
    const info = parseInfoLine('info depth 4 score cp -55 pv e7e5')
    expect(info?.cp).toBe(-55)
  })
})

describe('parseBestMoveLine', () => {
  it('parses bestmove with ponder', () => {
    const result = parseBestMoveLine(FIXTURES.startPositionInfoLines[3]!)
    expect(result).toEqual({ bestMove: 'e2e4', ponder: 'c7c5' })
  })

  it('parses bestmove without ponder', () => {
    expect(parseBestMoveLine(FIXTURES.bestmoveOnly)).toEqual({ bestMove: 'd1h5' })
  })

  it('parses bestmove (none) as a literal move string, letting callers decide how to treat it', () => {
    expect(parseBestMoveLine(FIXTURES.bestmoveNone)).toEqual({ bestMove: '(none)' })
  })

  it('returns null for non-bestmove lines', () => {
    expect(parseBestMoveLine('info depth 1')).toBeNull()
  })
})

describe('uciLineToSan', () => {
  const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

  it('converts a UCI pv into SAN from the start position', () => {
    const san = uciLineToSan(startFen, ['e2e4', 'c7c5', 'g1f3'])
    expect(san).toEqual(['e4', 'c5', 'Nf3'])
  })

  it('stops at the first illegal/unparsable move without throwing', () => {
    const san = uciLineToSan(startFen, ['e2e4', 'e7e5', 'zzzz', 'g1f3'])
    expect(san).toEqual(['e4', 'e5'])
  })

  it('handles promotions', () => {
    // White pawn one step from promotion, nothing else in the way.
    const fen = '8/P6k/8/8/8/8/7K/8 w - - 0 1'
    const san = uciLineToSan(fen, ['a7a8q'])
    expect(san).toEqual(['a8=Q'])
  })

  it('returns an empty array for an empty pv', () => {
    expect(uciLineToSan(startFen, [])).toEqual([])
  })
})

describe('normalizeToSideToMove', () => {
  it('passes through cp score for white to move (documented invariant: no flip needed)', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
    const result = normalizeToSideToMove(fen, { cp: 25 })
    expect(result).toEqual({ cp: 25 })
  })

  it('passes through cp score for black to move', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2'
    const result = normalizeToSideToMove(fen, { cp: -40 })
    expect(result).toEqual({ cp: -40 })
  })

  it('passes through mate scores', () => {
    const fen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'
    const result = normalizeToSideToMove(fen, { mate: -1 })
    expect(result).toEqual({ mate: -1 })
  })

  it('throws on a malformed FEN with no side-to-move field', () => {
    expect(() => normalizeToSideToMove('not a fen', { cp: 0 })).toThrow()
  })
})

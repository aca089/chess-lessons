import { describe, expect, it } from 'vitest'
import drawWithIncrement from '../../test/fixtures/draw-with-increment.json'
import lossCheckmate from '../../test/fixtures/loss-checkmate.json'
import winNoIncrement from '../../test/fixtures/win-no-increment.json'
import { parseGame, parseGames } from './index'
import type { ChesscomGame } from './types'

const win = winNoIncrement as unknown as ChesscomGame
const loss = lossCheckmate as unknown as ChesscomGame
const draw = drawWithIncrement as unknown as ChesscomGame

describe('parseGame', () => {
  it('parses a win with no increment', () => {
    const result = parseGame(win)
    if ('reason' in result) throw new Error(`expected success, got failure: ${result.reason}`)

    expect(result.id).toBe(win.uuid)
    expect(result.white.username).toBe('GothamChess')
    expect(result.white.result).toBe('win')
    expect(result.black.result).toBe('resigned')
    expect(result.timeControl).toEqual({ baseSecs: 600, incrementSecs: 0 })
    expect(result.eco).toBe('D00')
    expect(result.ecoUrl).toContain('Accelerated-London-System')
    expect(result.termination).toBe('GothamChess won by resignation')
    expect(result.endTime).toBe(win.end_time)
    expect(result.moves).toHaveLength(15)
  })

  it('extracts SAN, fenAfter, and clockSecs for every move', () => {
    const result = parseGame(win)
    if ('reason' in result) throw new Error('expected success')

    const first = result.moves[0]
    expect(first).toBeDefined()
    expect(first?.san).toBe('d4')
    expect(first?.fenAfter).toBe('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1')
    expect(first?.clockSecs).toBeCloseTo(583.4, 5)

    const last = result.moves.at(-1)
    expect(last?.san).toBe('Qxe2')
  })

  it('computes timeSpentSecs from clock deltas with no increment, per side', () => {
    const result = parseGame(win)
    if ('reason' in result) throw new Error('expected success')

    // Raw %clk values from the fixture PGN (win-no-increment.json), converted to seconds:
    // ply1 W 0:09:43.4 = 583.4   ply2 B 0:09:05.1 = 545.1
    // ply3 W 0:09:43.3 = 583.3   ply4 B 0:09:04.9 = 544.9
    // Each side's think time is (that side's own previous clock, or base 600s for their
    // first move) minus their current clock, no increment on this time control.
    //
    // Ply 1 (white's 1st move): 600 - 583.4 = 16.6
    expect(result.moves[0]?.timeSpentSecs).toBeCloseTo(16.6, 5)

    // Ply 2 (black's 1st move): 600 - 545.1 = 54.9 (own base clock, NOT white's 583.4)
    expect(result.moves[1]?.timeSpentSecs).toBeCloseTo(54.9, 5)

    // Ply 3 (white's 2nd move): white's own previous clock (ply1=583.4) - 583.3 = 0.1
    expect(result.moves[2]?.timeSpentSecs).toBeCloseTo(0.1, 5)

    // Ply 4 (black's 2nd move): black's own previous clock (ply2=545.1) - 544.9 = 0.2
    expect(result.moves[3]?.timeSpentSecs).toBeCloseTo(0.2, 5)
  })

  it('computes timeSpentSecs including increment', () => {
    const result = parseGame(draw)
    if ('reason' in result) throw new Error('expected success')

    expect(result.timeControl).toEqual({ baseSecs: 600, incrementSecs: 2 })
    // Base 600s, first move clock 600s remaining (used 0s, +2s increment credited).
    expect(result.moves[0]?.timeSpentSecs).toBeCloseTo(2, 5)
  })

  it('clamps timeSpentSecs to >= 0 when clock appears to increase beyond increment', () => {
    const result = parseGame(draw)
    if ('reason' in result) throw new Error('expected success')

    for (const move of result.moves) {
      expect(move.timeSpentSecs).toBeGreaterThanOrEqual(0)
    }
  })

  it('computes a slow move correctly with no clamping artifact once the two sides diverge sharply on time', () => {
    // Regression for M1 review B1: cross-side subtraction would clamp a genuinely slow
    // move to 0 once the mover has more clock remaining than the opponent. By move 13-14
    // of the draw-with-increment fixture the two clocks have diverged sharply:
    // ply25 W Bf1 clk 9:47.1 = 587.1s   ply26 B b6 clk 8:19.7 = 499.7s
    // ply27 W Bb2 clk 9:29.6 = 569.6s   ply28 B Nb4 clk 6:18.3 = 378.3s
    // White (ply27) is far ahead on time (569.6s) vs Black (ply26, 499.7s remaining before
    // White moves) -- exactly the "mover has more clock than the opponent" case the bug
    // masked. Correct per-side think time for ply27 (White's own prior clock at ply25,
    // 587.1s) is 587.1 - 569.6 + 2 (increment) = 19.5s, a real, non-zero, non-instant move.
    // The old cross-side bug would compute max(0, 499.7 - 569.6 + 2) = max(0, -67.9) = 0,
    // masquerading a 19.5s think as an instant move.
    const result = parseGame(draw)
    if ('reason' in result) throw new Error('expected success')

    expect(result.moves[26]?.san).toBe('Bb2') // ply 27, 0-indexed 26
    expect(result.moves[26]?.timeSpentSecs).toBeCloseTo(19.5, 5)

    // Black's ply28 (Nb4) similarly: own previous clock (ply26, 499.7s) - 378.3 + 2 = 123.4s,
    // a genuinely slow move, not clamped or corrupted by White's clock.
    expect(result.moves[27]?.san).toBe('Nb4')
    expect(result.moves[27]?.timeSpentSecs).toBeCloseTo(123.4, 5)
  })

  it('parses a checkmate loss', () => {
    const result = parseGame(loss)
    if ('reason' in result) throw new Error(`expected success, got failure: ${result.reason}`)

    expect(result.white.result).toBe('checkmated')
    expect(result.black.result).toBe('win')
    expect(result.moves.at(-1)?.san).toBe('Qxe1#')
  })

  it('parses a draw by repetition with increment time control', () => {
    const result = parseGame(draw)
    if ('reason' in result) throw new Error(`expected success, got failure: ${result.reason}`)

    expect(result.white.result).toBe('repetition')
    expect(result.black.result).toBe('repetition')
    expect(result.termination).toBe('Game drawn by repetition')
    expect(result.moves).toHaveLength(39)
  })

  it('returns a ParseFailure for empty pgn', () => {
    const result = parseGame({ ...win, pgn: '' })
    expect('reason' in result).toBe(true)
    if ('reason' in result) {
      expect(result.reason).toMatch(/empty pgn/)
    }
  })

  it('returns a ParseFailure for garbage pgn instead of throwing', () => {
    expect(() => parseGame({ ...win, pgn: 'this is not a pgn at all !!' })).not.toThrow()
    const result = parseGame({ ...win, pgn: 'this is not a pgn at all !!' })
    expect('reason' in result).toBe(true)
  })

  it('returns a ParseFailure when a move is missing its %clk comment', () => {
    // Replace the clock marker but keep a (non-clock) comment present, so the move/comment
    // counts still line up and the per-move %clk check is what actually catches it.
    const noClockPgn = win.pgn.replace(/\[%clk[^\]]*\]/g, 'no clock here')
    const result = parseGame({ ...win, pgn: noClockPgn })
    expect('reason' in result).toBe(true)
    if ('reason' in result) {
      expect(result.reason).toMatch(/%clk/)
    }
  })

  it('returns a ParseFailure when comments are entirely absent', () => {
    const noCommentsPgn = win.pgn.replace(/\{\[%clk[^}]*\]\}/g, '')
    const result = parseGame({ ...win, pgn: noCommentsPgn })
    expect('reason' in result).toBe(true)
  })

  it('returns a ParseFailure for missing uuid', () => {
    const result = parseGame({ ...win, uuid: '' })
    expect('reason' in result).toBe(true)
  })

  it('never throws on null-ish input', () => {
    // @ts-expect-error deliberately passing invalid input to verify defensive handling
    expect(() => parseGame(null)).not.toThrow()
    // @ts-expect-error deliberately passing invalid input to verify defensive handling
    const result = parseGame(null)
    expect('reason' in result).toBe(true)
  })
})

describe('parseGames', () => {
  it('separates successes from failures in a batch', () => {
    const { games, failures } = parseGames([win, loss, draw, { ...win, pgn: '' }])
    expect(games).toHaveLength(3)
    expect(failures).toHaveLength(1)
    expect(games.map((g) => g.id)).toEqual([win.uuid, loss.uuid, draw.uuid])
  })

  it('returns empty results for an empty batch', () => {
    const { games, failures } = parseGames([])
    expect(games).toEqual([])
    expect(failures).toEqual([])
  })
})

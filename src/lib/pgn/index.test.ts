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

  it('computes timeSpentSecs from clock deltas with no increment', () => {
    const result = parseGame(win)
    if ('reason' in result) throw new Error('expected success')

    // Base 600s, first move clock 583.4s remaining -> ~16.6s spent, no increment.
    expect(result.moves[0]?.timeSpentSecs).toBeCloseTo(16.6, 5)

    // Second move: 583.4 -> 545.1
    expect(result.moves[1]?.timeSpentSecs).toBeCloseTo(38.3, 5)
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

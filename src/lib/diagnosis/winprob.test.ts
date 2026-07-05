import { describe, expect, it } from 'vitest'
import { ERROR_GRADE_THRESHOLDS, gradeDrop, winP, winPDrop, winPFromEval } from './winprob'

describe('winP', () => {
  it('is 50 at cp=0', () => {
    expect(winP(0)).toBeCloseTo(50, 5)
  })

  it('is monotonically increasing in cp', () => {
    expect(winP(100)).toBeGreaterThan(winP(0))
    expect(winP(-100)).toBeLessThan(winP(0))
  })

  it('saturates towards 100/0 for large |cp|', () => {
    expect(winP(2000)).toBeGreaterThan(95)
    expect(winP(-2000)).toBeLessThan(5)
  })
})

describe('winPFromEval', () => {
  it('treats positive mate as 100 regardless of N', () => {
    expect(winPFromEval({ mate: 1 })).toBe(100)
    expect(winPFromEval({ mate: 15 })).toBe(100)
  })

  it('treats negative mate as 0 regardless of N', () => {
    expect(winPFromEval({ mate: -1 })).toBe(0)
    expect(winPFromEval({ mate: -20 })).toBe(0)
  })

  it('falls back to winP(cp) when no mate', () => {
    expect(winPFromEval({ cp: 0 })).toBeCloseTo(50, 5)
  })

  it('treats a missing cp as 0', () => {
    expect(winPFromEval({})).toBeCloseTo(50, 5)
  })
})

describe('winPDrop', () => {
  it('is ~0 for an even position played into another even position', () => {
    // before: mover to move at cp=0 (winP 50). after: opponent to move at cp=0
    // (winP 50 for opponent => 50 for mover). No drop.
    const drop = winPDrop({ cp: 0 }, { cp: 0 })
    expect(drop).toBeCloseTo(0, 5)
  })

  it('is large and positive for a move that hands the opponent a winning position', () => {
    // mover was winning heavily (cp=+900 => winP ~high), after the move the
    // opponent is also winning heavily from their own perspective (cp=+900),
    // meaning the mover's true winP crashed.
    const drop = winPDrop({ cp: 900 }, { cp: 900 })
    expect(drop).toBeGreaterThan(50)
  })

  it('is not flagged as a new error in an already-lost position sliding further', () => {
    // mover already losing badly (cp=-800, winP low) slides to cp=-900 after
    // opponent's reply -- winP-drop should stay small, not swing threshold.
    const drop = winPDrop({ cp: -800 }, { cp: 900 })
    expect(drop).toBeLessThan(10)
  })
})

describe('gradeDrop', () => {
  it('grades below inaccuracy threshold as none', () => {
    expect(gradeDrop(ERROR_GRADE_THRESHOLDS.inaccuracy - 1)).toBe('none')
  })

  it('grades at each threshold boundary', () => {
    expect(gradeDrop(ERROR_GRADE_THRESHOLDS.inaccuracy)).toBe('inaccuracy')
    expect(gradeDrop(ERROR_GRADE_THRESHOLDS.mistake)).toBe('mistake')
    expect(gradeDrop(ERROR_GRADE_THRESHOLDS.blunder)).toBe('blunder')
  })

  it('grades above blunder threshold as blunder', () => {
    expect(gradeDrop(ERROR_GRADE_THRESHOLDS.blunder + 50)).toBe('blunder')
  })
})

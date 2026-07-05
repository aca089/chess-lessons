import { describe, expect, it } from 'vitest'
import { computeTimeSpent, parseClockComment, parseTimeControl } from './clock'

describe('parseClockComment', () => {
  it('parses a clock comment at 0.1s precision', () => {
    expect(parseClockComment('[%clk 0:09:58.7]')).toBeCloseTo(598.7, 5)
  })

  it('parses a clock comment with no fractional part', () => {
    expect(parseClockComment('[%clk 0:10:00]')).toBe(600)
  })

  it('parses hours beyond single digit (daily/correspondence-style clocks)', () => {
    expect(parseClockComment('[%clk 1:00:00]')).toBe(3600)
  })

  it('returns undefined when no clock comment present', () => {
    expect(parseClockComment('some other comment')).toBeUndefined()
    expect(parseClockComment('')).toBeUndefined()
  })
})

describe('parseTimeControl', () => {
  it('parses base-only time control', () => {
    expect(parseTimeControl('600')).toEqual({ baseSecs: 600, incrementSecs: 0 })
  })

  it('parses base+increment time control', () => {
    expect(parseTimeControl('600+2')).toEqual({ baseSecs: 600, incrementSecs: 2 })
  })

  it('falls back to zeroes for unrecognized forms', () => {
    expect(parseTimeControl('1/259200')).toEqual({ baseSecs: 0, incrementSecs: 0 })
    expect(parseTimeControl('')).toEqual({ baseSecs: 0, incrementSecs: 0 })
  })
})

describe('computeTimeSpent', () => {
  it('computes delta plus increment', () => {
    expect(computeTimeSpent(600, 598.7, 0)).toBeCloseTo(1.3, 5)
  })

  it('adds increment to the delta', () => {
    expect(computeTimeSpent(600, 598, 2)).toBe(4)
  })

  it('clamps negative results to zero', () => {
    expect(computeTimeSpent(10, 15, 0)).toBe(0)
  })
})

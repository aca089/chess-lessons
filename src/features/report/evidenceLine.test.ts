import { describe, expect, it } from 'vitest'
import { dateRangeLabel, earlySignalLabel, evidenceLine } from './evidenceLine'
import type { Leak } from '../../lib/diagnosis/rank'

function toEpoch(dateIso: string): number {
  return Math.floor(new Date(dateIso).getTime() / 1000)
}

describe('dateRangeLabel', () => {
  it('formats a multi-month range', () => {
    expect(dateRangeLabel(toEpoch('2024-03-01'), toEpoch('2024-07-01'))).toBe('Mar-Jul')
  })

  it('collapses to a single month label when both ends fall in the same month', () => {
    expect(dateRangeLabel(toEpoch('2024-03-01'), toEpoch('2024-03-28'))).toBe('Mar')
  })
})

describe('evidenceLine', () => {
  it('renders event count, game count, and date range with correct pluralization', () => {
    const leak: Leak = {
      leakType: 'fast-move-blunders',
      events: [
        { gameId: 'a', ply: 1 },
        { gameId: 'b', ply: 3 },
      ],
      gamesAffected: 2,
      eloCost: 30,
      weightedEloCost: 30,
      confidence: 0.9,
      confidenceTier: 'high',
      earliestEndTime: toEpoch('2024-03-01'),
      latestEndTime: toEpoch('2024-07-01'),
      meetsMinSample: true,
      sampleSize: 2,
      meetsReportingFloor: true,
      earlySignal: false,
      sampleUnit: 'events',
    }
    expect(evidenceLine(leak)).toBe('2 events · 2 games, Mar-Jul')
  })

  it('uses singular nouns for a count of exactly 1', () => {
    const leak: Leak = {
      leakType: 'conversion-failure',
      events: [{ gameId: 'a', ply: 1 }],
      gamesAffected: 1,
      eloCost: 10,
      weightedEloCost: 10,
      confidence: 0.3,
      confidenceTier: 'low',
      earliestEndTime: toEpoch('2024-05-01'),
      latestEndTime: toEpoch('2024-05-15'),
      meetsMinSample: false,
      sampleSize: 1,
      meetsReportingFloor: false,
      earlySignal: false,
      sampleUnit: 'events',
    }
    expect(evidenceLine(leak)).toBe('1 event · 1 game, May')
  })
})

describe('earlySignalLabel', () => {
  it('renders "Early signal — N events" for an event-gated leak below full confidence', () => {
    const leak: Leak = {
      leakType: 'hanging-pieces',
      events: [
        { gameId: 'a', ply: 1 },
        { gameId: 'b', ply: 3 },
      ],
      gamesAffected: 2,
      eloCost: 30,
      weightedEloCost: 30,
      confidence: 0.2,
      confidenceTier: 'low',
      earliestEndTime: toEpoch('2024-03-01'),
      latestEndTime: toEpoch('2024-07-01'),
      meetsMinSample: false,
      sampleSize: 2,
      meetsReportingFloor: true,
      earlySignal: true,
      sampleUnit: 'events',
    }
    expect(earlySignalLabel(leak)).toBe('Early signal — 2 events')
  })

  it('renders "Early signal — N games" for a game-gated leak, singular at exactly 1', () => {
    const leak: Leak = {
      leakType: 'conversion-failure',
      events: [{ gameId: 'a', ply: 0 }],
      gamesAffected: 1,
      eloCost: 10,
      weightedEloCost: 10,
      confidence: 0.1,
      confidenceTier: 'low',
      earliestEndTime: toEpoch('2024-05-01'),
      latestEndTime: toEpoch('2024-05-15'),
      meetsMinSample: false,
      sampleSize: 2,
      meetsReportingFloor: true,
      earlySignal: true,
      sampleUnit: 'games',
    }
    expect(earlySignalLabel(leak)).toBe('Early signal — 2 games')

    expect(earlySignalLabel({ ...leak, sampleSize: 1 })).toBe('Early signal — 1 game')
  })
})

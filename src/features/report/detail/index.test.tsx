import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import LeakDetailScreen from './index'
import { db, upsertGames, upsertProfile } from '../../../lib/db'
import type { GameRecord, MoveEval } from '../../../lib/db/types'
import { useAppStore } from '../../../app/store'
import type { RankedLeaks } from '../../../lib/diagnosis/rank'

const { computeLeaksForUserMock } = vi.hoisted(() => ({
  computeLeaksForUserMock: vi.fn<(...args: unknown[]) => Promise<RankedLeaks>>(),
}))

vi.mock('../../../lib/diagnosis/wire', () => ({
  computeLeaksForUser: computeLeaksForUserMock,
}))

const USERNAME = 'alice'

const FENS = [
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
]

function makeGame(id: string): GameRecord {
  return {
    id,
    url: `https://chess.com/game/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    eco: 'C50',
    endTime: 1_700_000_000,
    white: { username: USERNAME, rating: 1200, result: 'win' },
    black: { username: 'bob', rating: 1180, result: 'checkmated' },
    moves: [
      { san: 'e4', fenAfter: FENS[0] as string },
      { san: 'e5', fenAfter: FENS[1] as string },
    ],
  }
}

function leak(overrides: Partial<RankedLeaks['ranked'][number]> = {}): RankedLeaks['ranked'][number] {
  return {
    leakType: 'fast-move-blunders',
    events: [{ gameId: 'g1', ply: 2 }],
    gamesAffected: 1,
    eloCost: 42,
    weightedEloCost: 42,
    confidence: 0.9,
    confidenceTier: 'high',
    earliestEndTime: 1_700_000_000,
    latestEndTime: 1_700_000_000,
    meetsMinSample: true,
    sampleSize: 5,
    meetsReportingFloor: true,
    earlySignal: false,
    sampleUnit: 'events',
    ...overrides,
  }
}

function renderDetail(leakType: string) {
  return render(
    <MemoryRouter initialEntries={[`/report/${encodeURIComponent(leakType)}`]}>
      <Routes>
        <Route path="/report/:leakType" element={<LeakDetailScreen />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  useAppStore.setState({ username: USERNAME })
  computeLeaksForUserMock.mockReset()
  // jsdom has no ResizeObserver; the shared Board component measures its
  // container with one, so tests need a minimal stub.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('LeakDetailScreen', () => {
  it('renders the explainer paragraph and move evidence for a move-level leak', async () => {
    await upsertGames(db, [makeGame('g1')])
    await upsertProfile(db, { username: USERNAME, rating: 1200 })
    const evals: MoveEval[] = [
      { gameId: 'g1', ply: 2, pass: 'deep', cp: -10, bestLine: ['Nf3'], depth: 16 },
      { gameId: 'g1', ply: 3, pass: 'deep', cp: 300, bestLine: [], depth: 16 },
    ]
    const { putMoveEvals } = await import('../../../lib/db')
    await putMoveEvals(db, evals)

    computeLeaksForUserMock.mockResolvedValue({
      ranked: [leak()],
      collecting: [],
    })

    renderDetail('fast-move-blunders')

    expect(await screen.findByText('Fast-move blunders')).toBeInTheDocument()
    expect(
      screen.getByText(/Blunders played in under 10 seconds/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/You played/)).toBeInTheDocument()
    expect(screen.getByText('e5')).toBeInTheDocument()
    expect(screen.getByText(/view game on chess.com/i)).toBeInTheDocument()
  })

  it('renders a game-list presentation for a game-level leak', async () => {
    await upsertGames(db, [makeGame('g1')])
    await upsertProfile(db, { username: USERNAME, rating: 1200 })

    computeLeaksForUserMock.mockResolvedValue({
      ranked: [leak({ leakType: 'conversion-failure', events: [{ gameId: 'g1', ply: 0 }] })],
      collecting: [],
    })

    renderDetail('conversion-failure')

    expect(await screen.findByText('Conversion failure')).toBeInTheDocument()
    expect(screen.getByText('Won')).toBeInTheDocument()
    expect(screen.getByText(/vs bob/)).toBeInTheDocument()
  })

  it('shows a not-found state for a leak type absent from the current report', async () => {
    await upsertProfile(db, { username: USERNAME, rating: 1200 })
    computeLeaksForUserMock.mockResolvedValue({ ranked: [], collecting: [] })

    renderDetail('tilt')

    expect(await screen.findByText(/leak not found/i)).toBeInTheDocument()
  })
})

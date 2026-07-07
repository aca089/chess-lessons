import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import ReportScreen from './index'
import { db, setAnalysisStatus, upsertGames, upsertProfile } from '../../lib/db'
import type { GameRecord } from '../../lib/db/types'
import { useAppStore } from '../../app/store'
import type { RankedLeaks } from '../../lib/diagnosis/rank'

const { computeLeaksForUserMock, buildGameLeakInputsForUserMock } = vi.hoisted(() => ({
  computeLeaksForUserMock: vi.fn<(...args: unknown[]) => Promise<RankedLeaks>>(),
  buildGameLeakInputsForUserMock: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(),
}))

vi.mock('../../lib/diagnosis/wire', () => ({
  computeLeaksForUser: computeLeaksForUserMock,
  buildGameLeakInputsForUser: buildGameLeakInputsForUserMock,
}))

// T018's SyncStatusBar syncs on mount (fetches from Chess.com via src/lib/sync.ts) —
// stub fetch so ReportScreen's tests (which don't exercise sync itself) never hit
// the network; a rejected fetch just surfaces as the sync-status error state.
vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network disabled in this test file')))

const USERNAME = 'alice'

function makeGame(id: string, endTime: number): GameRecord {
  return {
    id,
    url: `https://chess.com/game/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    eco: 'C50',
    endTime,
    white: { username: USERNAME, rating: 1200, result: 'win' },
    black: { username: 'bob', rating: 1180, result: 'checkmated' },
    moves: [],
  }
}

async function seedGames(count: number, doneCount: number) {
  const games: GameRecord[] = []
  for (let i = 0; i < count; i++) {
    games.push(makeGame(`g${i}`, 1_700_000_000 + i * 86_400))
  }
  await upsertGames(db, games)
  for (let i = 0; i < doneCount; i++) {
    await setAnalysisStatus(db, `g${i}`, 'done')
  }
  await upsertProfile(db, { username: USERNAME, rating: 1450 })
}

function renderReport() {
  return render(
    <MemoryRouter initialEntries={['/report']}>
      <Routes>
        <Route path="/report" element={<ReportScreen />} />
      </Routes>
    </MemoryRouter>,
  )
}

function leak(overrides: Partial<RankedLeaks['ranked'][number]> = {}): RankedLeaks['ranked'][number] {
  return {
    leakType: 'fast-move-blunders',
    events: [{ gameId: 'g0', ply: 5 }],
    gamesAffected: 1,
    eloCost: 42,
    weightedEloCost: 42,
    confidence: 0.9,
    confidenceTier: 'high',
    earliestEndTime: 1_700_000_000,
    latestEndTime: 1_700_100_000,
    meetsMinSample: true,
    sampleSize: 5,
    meetsReportingFloor: true,
    earlySignal: false,
    sampleUnit: 'events',
    ...overrides,
  }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  useAppStore.setState({ username: USERNAME })
  computeLeaksForUserMock.mockReset()
  buildGameLeakInputsForUserMock.mockReset()
  buildGameLeakInputsForUserMock.mockResolvedValue([])
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('ReportScreen', () => {
  it('shows an empty state below the 25-game analysis threshold', async () => {
    await seedGames(10, 5)

    renderReport()

    expect(await screen.findByText(/5 of 25 games analyzed/i)).toBeInTheDocument()
    expect(computeLeaksForUserMock).not.toHaveBeenCalled()
  })

  it('renders ALL ranked leak cards (no top-3 cap) with name, evidence, elo badge, and confidence once unlocked', async () => {
    await seedGames(30, 30)
    computeLeaksForUserMock.mockResolvedValue({
      ranked: [
        leak({ leakType: 'fast-move-blunders', eloCost: 42 }),
        leak({ leakType: 'hanging-pieces', eloCost: 30 }),
        leak({ leakType: 'time-pressure-errors', eloCost: 20 }),
        leak({ leakType: 'conversion-failure', eloCost: 10 }),
      ],
      collecting: [
        leak({
          leakType: 'tilt',
          meetsMinSample: false,
          meetsReportingFloor: false,
          earlySignal: false,
          sampleSize: 1,
          confidenceTier: 'low',
        }),
      ],
    })

    renderReport()

    expect(await screen.findByText('Fast-move blunders')).toBeInTheDocument()
    expect(screen.getByText('Hanging pieces')).toBeInTheDocument()
    expect(screen.getByText('Time-pressure errors')).toBeInTheDocument()
    // All reported leaks render as cards now — no top-3 cutoff (T037).
    expect(screen.getByText('Conversion failure')).toBeInTheDocument()

    expect(screen.getByText('≈42 Elo')).toBeInTheDocument()
    expect(screen.getAllByText('High confidence').length).toBeGreaterThan(0)

    expect(screen.getByText(/30 games analyzed/)).toBeInTheDocument()
    expect(screen.getByText(/1450 rating/)).toBeInTheDocument()

    // Collecting evidence section present but collapsed by default, single-sample only.
    expect(screen.getByText(/Collecting evidence \(1\)/)).toBeInTheDocument()
  })

  it('shows the early-signal label with exact sample count for a below-full-confidence leak', async () => {
    await seedGames(30, 30)
    computeLeaksForUserMock.mockResolvedValue({
      ranked: [
        leak({
          leakType: 'hanging-pieces',
          eloCost: 15,
          meetsMinSample: false,
          meetsReportingFloor: true,
          earlySignal: true,
          sampleSize: 2,
          sampleUnit: 'events',
          confidenceTier: 'low',
        }),
      ],
      collecting: [],
    })

    renderReport()

    expect(await screen.findByText('Hanging pieces')).toBeInTheDocument()
    expect(screen.getByText('Early signal — 2 events')).toBeInTheDocument()
  })

  it('shows a "still analyzing" note when the pipeline has not finished all games', async () => {
    await seedGames(40, 30)
    computeLeaksForUserMock.mockResolvedValue({ ranked: [], collecting: [] })

    renderReport()

    expect(await screen.findByRole('status')).toHaveTextContent(/still analyzing/i)
  })

  it('shows a no-active-profile message when there is no username', async () => {
    useAppStore.setState({ username: null })

    renderReport()

    expect(await screen.findByText(/no active profile/i)).toBeInTheDocument()
  })
})

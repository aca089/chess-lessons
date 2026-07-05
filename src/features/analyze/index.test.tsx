import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { GameRecord } from '../../lib/db/types'
import { createDatabase, setAnalysisStatus, upsertGames, type ChessLeakDatabase } from '../../lib/db'

// Stub the engine module so no real Worker spins up in jsdom; the pipeline's
// own behaviour is T008's responsibility and already unit-tested there. This
// fake resolves every evaluate() call immediately with a flat eval so the
// pipeline drives straight through shallow -> (no swings) -> done.
vi.mock('../../engine', () => {
  class FakeEngine {
    async evaluate() {
      return { cp: 0, bestLine: [], depth: 1 }
    }
    dispose() {}
  }
  return {
    createEngine: () => new FakeEngine(),
  }
})

let db: ChessLeakDatabase

function makeGame(id: string, endTime: number, moveCount = 4): GameRecord {
  const moves = Array.from({ length: moveCount }, (_, i) => ({
    san: `m${i + 1}`,
    fenAfter: `fen-${id}-${i + 1}`,
  }))
  return {
    id,
    url: `https://chess.com/game/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    eco: 'B01',
    endTime,
    white: { username: 'alice', rating: 1200, result: 'win' },
    black: { username: 'bob', rating: 1180, result: 'checkmated' },
    termination: 'alice won by checkmate',
    moves,
  }
}

beforeEach(async () => {
  db = createDatabase(`test-analyze-screen-${Math.random()}`)
  await db.open()
})

afterEach(async () => {
  vi.restoreAllMocks()
  await db.delete()
})

// Re-export the module under test bound to our test db via a thin local wrapper,
// since the screen imports the shared `db` singleton from ../../lib/db. Mock that
// singleton import to point at our per-test database instance instead.
let testDb: ChessLeakDatabase

vi.mock('../../lib/db', async () => {
  const actual = await vi.importActual<typeof import('../../lib/db')>('../../lib/db')
  return {
    ...actual,
    get db() {
      return testDb
    },
  }
})

function renderAnalyzeScreen() {
  return import('./index').then(({ default: AnalyzeScreen }) =>
    render(
      <MemoryRouter initialEntries={['/analyze']}>
        <Routes>
          <Route path="/analyze" element={<AnalyzeScreen />} />
          <Route path="/report" element={<div>Report screen</div>} />
        </Routes>
      </MemoryRouter>,
    ),
  )
}

describe('AnalyzeScreen', () => {
  it('shows progress and unlocks the early report link once enough games are analyzed', async () => {
    testDb = db
    const games = Array.from({ length: 26 }, (_, i) => makeGame(`g${i}`, 1000 + i))
    await upsertGames(db, games)

    await renderAnalyzeScreen()

    await waitFor(
      () => expect(screen.getByText(/games analyzed/i)).toBeInTheDocument(),
      { timeout: 10000 },
    )

    await waitFor(
      () => expect(screen.getByRole('link', { name: /view early report/i })).toBeInTheDocument(),
      { timeout: 15000 },
    )
  })

  it('shows a waiting state with zero games and a collecting-evidence message', async () => {
    testDb = db

    await renderAnalyzeScreen()

    expect(await screen.findByText(/waiting for games to import/i)).toBeInTheDocument()
    expect(screen.getByText(/collecting evidence/i)).toBeInTheDocument()

    // Let the pipeline's no-op analyzeAll() (zero games) settle so its
    // resolution doesn't trigger a state update after the test has moved on.
    await waitFor(() => expect(screen.getByText(/waiting for games to import/i)).toBeInTheDocument())
  })

  it('pauses when the tab is hidden and shows a paused notice', async () => {
    testDb = db
    const games = Array.from({ length: 3 }, (_, i) => makeGame(`h${i}`, 1000 + i, 50))
    await upsertGames(db, games)

    await renderAnalyzeScreen()

    await waitFor(() => expect(screen.getByRole('progressbar')).toBeInTheDocument())

    act(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(await screen.findByText(/paused while this tab is in the background/i)).toBeInTheDocument()

    act(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
      document.dispatchEvent(new Event('visibilitychange'))
    })

    await waitFor(() =>
      expect(screen.queryByText(/paused while this tab is in the background/i)).not.toBeInTheDocument(),
    )
  })

  it('leaving mid-analysis (unmount) and returning (remount) resumes from persisted progress', async () => {
    testDb = db
    // One small game (finishes fast) plus one large game, so the run is very
    // likely still mid-flight on the large game when we unmount.
    await upsertGames(db, [makeGame('small', 1000, 2), makeGame('large', 1001, 400)])

    const first = await renderAnalyzeScreen()
    await waitFor(() => expect(screen.getByText(/1 of 2 games analyzed/i)).toBeInTheDocument())

    // Simulate leaving the screen (component unmount == tab navigated away).
    first.unmount()

    const analysisStateAfterLeaving = await db.analysisState.toArray()
    const doneAfterLeaving = analysisStateAfterLeaving.filter((s) => s.status === 'done').length
    expect(doneAfterLeaving).toBeGreaterThanOrEqual(1) // the small game's progress was not lost

    // Simulate returning: remount the screen against the same (persisted) db.
    await renderAnalyzeScreen()

    // Immediately reflects the persisted progress rather than starting from zero.
    await waitFor(() => expect(screen.getByText(/of 2 games analyzed/i)).toBeInTheDocument())
    const progressText = screen.getByText(/of 2 games analyzed/i).textContent ?? ''
    expect(progressText.startsWith('0 of 2')).toBe(false)

    await waitFor(() => expect(screen.getByText(/^2 of 2 games analyzed$/i)).toBeInTheDocument(), {
      timeout: 15000,
    })
  })

  it('resumes from persisted analysisState without redoing finished games', async () => {
    testDb = db
    const games = Array.from({ length: 25 }, (_, i) => makeGame(`r${i}`, 1000 + i))
    await upsertGames(db, games)
    for (const g of games) {
      await setAnalysisStatus(db, g.id, 'done')
    }

    await renderAnalyzeScreen()

    await waitFor(() => expect(screen.getByText(/25 of 25 games analyzed/i)).toBeInTheDocument())
    await waitFor(() =>
      expect(screen.getByRole('link', { name: /view early report/i })).toBeInTheDocument(),
    )
  })
})

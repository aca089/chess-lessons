import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import DrillsScreen from './index'
import { db, putDrillCards, putMoveEvals, setAnalysisStatus, upsertGames } from '../../lib/db'
import type { DrillCard, GameRecord, MoveEval } from '../../lib/db/types'
import { useAppStore } from '../../app/store'

// The drill screen now computes an on-demand engine refutation for failed
// cards (T038) — mock the engine module the same way src/features/analyze's
// tests do, so these UI tests never boot a real Stockfish worker.
vi.mock('../../engine', () => ({
  createEngine: () => ({
    evaluate: async () => ({ cp: -300, bestLine: ['Qb4'], depth: 10 }),
    dispose: () => {},
  }),
}))

const USERNAME = 'alice'
const MATE_IN_1_FEN = '6k1/5ppp/8/8/8/8/8/R6K w - - 0 1'

beforeEach(() => {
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
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function makeGame(id: string): GameRecord {
  return {
    id,
    url: `https://chess.com/game/${id}`,
    timeClass: 'rapid',
    timeControl: '600',
    rated: true,
    endTime: 1_700_000_000,
    white: { username: USERNAME, rating: 1200, result: 'checkmated' },
    black: { username: 'bob', rating: 1180, result: 'win' },
    moves: [],
  }
}

function makeCard(overrides: Partial<DrillCard> = {}): DrillCard {
  return {
    id: 'g1:5',
    username: USERNAME,
    fen: MATE_IN_1_FEN,
    sideToMove: 'w',
    solutionLine: ['Ra8'],
    userMove: 'Kh2',
    gameId: 'g1',
    playedAt: 1_700_000_000,
    srs: { interval: 0, ease: 2.5, dueAt: 1_600_000_000, reps: 0 },
    ...overrides,
  }
}

function renderDrills() {
  return render(
    <MemoryRouter initialEntries={['/drills']}>
      <Routes>
        <Route path="/drills" element={<DrillsScreen />} />
      </Routes>
    </MemoryRouter>,
  )
}

/**
 * react-chessboard squares aren't buttons/testids -- they're divs keyed by
 * `data-square`. The board mounts its squares asynchronously (measures its
 * container via ResizeObserver before rendering the grid), so "white to
 * move" text can appear a tick before the squares do -- wait for the square
 * rather than assuming it's already there the instant the caption renders.
 */
async function clickSquare(container: HTMLElement, square: string) {
  await waitFor(() => {
    if (!container.querySelector(`[data-square="${square}"]`)) {
      throw new Error(`square ${square} not found`)
    }
  })
  const el = container.querySelector(`[data-square="${square}"]`)
  if (!el) throw new Error(`square ${square} not found`)
  fireEvent.click(el)
}

/** Clicks the "Continue" button on the explanation panel to advance to the next card / summary. */
async function clickContinue() {
  const button = await screen.findByRole('button', { name: /continue/i })
  fireEvent.click(button)
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  useAppStore.setState({ username: USERNAME })
})

describe('DrillsScreen', () => {
  // T039: the queue is now "never empty" — a brand-new profile with zero game-sourced cards
  // still gets curated library positions topping it up, so the pre-T039 "no drills are due" empty
  // state is no longer reachable from a plain fresh-profile render. Confirmed instead as part of
  // the T039 library integration test below (a fresh profile gets a full queue of library cards).

  it('shows a no-active-profile message when there is no username', async () => {
    useAppStore.setState({ username: null })
    renderDrills()
    expect(await screen.findByText(/no active profile/i)).toBeInTheDocument()
  })

  it('renders the card flow: board, side-to-move, provenance, and progress', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [makeCard()])

    renderDrills()

    expect(await screen.findByText(/white to move/i)).toBeInTheDocument()
    // T039: the queue tops up to the default cap (6) with library cards, so a single
    // game-sourced card due now is "1 of 6", not "1 of 1" — it still comes first (due-first).
    expect(screen.getByText('1 of 6')).toBeInTheDocument()
    expect(screen.getByText(/vs bob/i)).toBeInTheDocument()
    expect(screen.getByText(/you played/i)).toBeInTheDocument()
    expect(screen.getByText('Kh2')).toBeInTheDocument()
  })

  it('gives a distinct response when the user repeats their own game-losing move', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [makeCard({ userMove: 'Kh2' })])

    const { container } = renderDrills()
    await screen.findByText(/white to move/i)

    // Click-to-move: select h1 (king), then h2 -- the user's own losing move.
    await clickSquare(container, 'h1')
    await clickSquare(container, 'h2')

    expect(await screen.findByRole('alert')).toHaveTextContent(/that's what you played/i)
  })

  it('shakes and rejects a wrong move, then accepts the correct one and completes the card', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [makeCard()])

    const { container } = renderDrills()
    await screen.findByText(/white to move/i)

    // Wrong move: Kg2 (h1->g2) is legal but not the solution.
    await clickSquare(container, 'h1')
    await clickSquare(container, 'g2')
    expect(await screen.findByRole('alert')).toHaveTextContent(/not quite/i)

    // Correct move: Ra8#.
    await clickSquare(container, 'a1')
    await clickSquare(container, 'a8')

    expect(await screen.findByText(/why this works/i)).toBeInTheDocument()
    // MATE_IN_1_FEN's solution (Ra8#) is a mate — the templated prose should
    // name it as such, not fall back to a generic eval story.
    expect(screen.getByText(/mate in 1/i)).toBeInTheDocument()
    await clickContinue()

    // T039: the queue is topped up with library cards, so finishing the one game-sourced card
    // advances to the next (library) card rather than completing the session outright.
    await waitFor(() => expect(screen.getByText('2 of 6')).toBeInTheDocument())
  })

  it('shows "why your move doesn\'t work" naming the engine refutation reply after a failed card', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [makeCard()])

    renderDrills()
    await screen.findByText(/white to move/i)

    fireEvent.click(screen.getByRole('button', { name: /show solution/i }))

    expect(await screen.findByText(/why your move doesn't work/i, {}, { timeout: 3000 })).toBeInTheDocument()
    // The mocked engine's scripted reply (Qb4) should appear in the panel's prose.
    expect(screen.getByText(/Qb4/)).toBeInTheDocument()
  })

  it('marks a card as "with hints" once a hint is used before solving', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [makeCard()])

    const { container } = renderDrills()
    await screen.findByText(/white to move/i)

    fireEvent.click(screen.getByRole('button', { name: /hint/i }))
    expect(await screen.findByTestId('grade-preview')).toHaveTextContent(/solved with a hint/i)

    await clickSquare(container, 'a1')
    await clickSquare(container, 'a8')

    expect(await screen.findByText(/why this works/i)).toBeInTheDocument()
    expect(screen.getByText(/solved with a hint/i)).toBeInTheDocument()
    await clickContinue()

    // T039: the queue is topped up with library cards, so finishing the one game-sourced card
    // advances to the next (library) card rather than completing the session outright.
    await waitFor(() => expect(screen.getByText('2 of 6')).toBeInTheDocument())
  })

  it('"show solution" completes the card and grades it as failed', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [makeCard()])

    renderDrills()
    await screen.findByText(/white to move/i)

    fireEvent.click(screen.getByRole('button', { name: /show solution/i }))

    expect(await screen.findByText(/why this works/i, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(await screen.findByText(/why your move doesn't work/i)).toBeInTheDocument()
    await clickContinue()

    // T039: the queue is topped up with library cards, so finishing the one game-sourced card
    // advances to the next (library) card rather than completing the session outright.
    await waitFor(() => expect(screen.getByText('2 of 6')).toBeInTheDocument())
  })

  it('advances progress across multiple cards in the queue', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [
      makeCard({ id: 'g1:5', playedAt: 100 }),
      makeCard({ id: 'g1:9', playedAt: 200 }),
    ])

    const { container } = renderDrills()
    // T039: two due game-sourced cards, topped up with library cards to the default cap of 6.
    await screen.findByText('1 of 6')

    await clickSquare(container, 'a1')
    await clickSquare(container, 'a8')

    expect(await screen.findByText(/why this works/i)).toBeInTheDocument()
    await clickContinue()

    await waitFor(() => expect(screen.getByText('2 of 6')).toBeInTheDocument())
  })

  it('T039: a brand-new profile with zero game-sourced cards still gets a full queue of library practice cards', async () => {
    renderDrills()

    await screen.findByText('1 of 6')
    expect(screen.getByTestId('provenance-badge')).toHaveAttribute('data-provenance-source', 'library')
    expect(screen.getByText(/practice position/i)).toBeInTheDocument()
  })

  it('T039: a due game-sourced card shows the game-sourced badge, distinct from a library card', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [makeCard()])

    renderDrills()

    await screen.findByText(/white to move/i)
    const badge = screen.getByTestId('provenance-badge')
    expect(badge).toHaveAttribute('data-provenance-source', 'game')
    expect(badge).toHaveTextContent(/from your game vs bob/i)
  })

  it('T030: a user who never visits /report still gets cards on /drills, from analyzed games alone', async () => {
    // Same hand-verified hanging-piece fixture as src/lib/drills/generate.test.ts:
    // black misses Nxd1 (wins white's undefended queen) and plays the quiet Kf8 instead.
    const fenBeforeBlunder = '4k3/8/8/8/8/8/1n6/3QK3 b - - 0 1'
    const fenAfterBlunder = '5k2/8/8/8/8/8/1n6/3QK3 w - - 1 2'
    const game: GameRecord = {
      id: 'blunder',
      url: 'https://chess.com/game/blunder',
      timeClass: 'rapid',
      timeControl: '600',
      rated: true,
      eco: 'C20',
      endTime: 1_700_000_000,
      white: { username: 'bob', rating: 1180, result: 'win' },
      black: { username: USERNAME, rating: 1200, result: 'checkmated' },
      termination: 'bob won by checkmate',
      moves: [
        { san: 'e4', fenAfter: fenBeforeBlunder, clockSecs: 595 },
        { san: 'Kf8', fenAfter: fenAfterBlunder, clockSecs: 585 },
      ],
    }
    const evals: MoveEval[] = [
      { gameId: 'blunder', ply: 1, pass: 'deep', cp: 0, bestLine: [], depth: 18 },
      { gameId: 'blunder', ply: 2, pass: 'deep', cp: 0, bestLine: ['Nxd1'], depth: 18 },
      { gameId: 'blunder', ply: 3, pass: 'deep', cp: 900, bestLine: [], depth: 18 },
    ]

    await upsertGames(db, [game])
    await putMoveEvals(db, evals)
    await setAnalysisStatus(db, 'blunder', 'done')
    // Deliberately no putDrillCards call and no report-screen render: /drills
    // is this user's very first visit after analysis.

    renderDrills()

    expect(await screen.findByText(/black to move/i)).toBeInTheDocument()
  })
})

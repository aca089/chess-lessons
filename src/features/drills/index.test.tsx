import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import DrillsScreen from './index'
import { db, putDrillCards, upsertGames } from '../../lib/db'
import type { DrillCard, GameRecord } from '../../lib/db/types'
import { useAppStore } from '../../app/store'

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

/** react-chessboard squares aren't buttons/testids — they're divs keyed by `data-square`. */
function clickSquare(container: HTMLElement, square: string) {
  const el = container.querySelector(`[data-square="${square}"]`)
  if (!el) throw new Error(`square ${square} not found`)
  fireEvent.click(el)
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  useAppStore.setState({ username: USERNAME })
})

describe('DrillsScreen', () => {
  it('shows an empty state when no cards are due', async () => {
    renderDrills()
    expect(await screen.findByText(/no drills are due/i)).toBeInTheDocument()
  })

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
    expect(screen.getByText('1 of 1')).toBeInTheDocument()
    expect(screen.getByText(/vs bob/i)).toBeInTheDocument()
    expect(screen.getByText(/you played/i)).toBeInTheDocument()
    expect(screen.getByText('Kh2')).toBeInTheDocument()
  })

  it('gives a distinct response when the user repeats their own game-losing move', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [makeCard({ userMove: 'Kh2' })])

    const { container } = renderDrills()
    await screen.findByText(/white to move/i)

    // Click-to-move: select h1 (king), then h2 — the user's own losing move.
    clickSquare(container, 'h1')
    clickSquare(container, 'h2')

    expect(await screen.findByRole('alert')).toHaveTextContent(/that's what you played/i)
  })

  it('shakes and rejects a wrong move, then accepts the correct one and completes the card', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [makeCard()])

    const { container } = renderDrills()
    await screen.findByText(/white to move/i)

    // Wrong move: Kg2 (h1->g2) is legal but not the solution.
    clickSquare(container, 'h1')
    clickSquare(container, 'g2')
    expect(await screen.findByRole('alert')).toHaveTextContent(/not quite/i)

    // Correct move: Ra8#.
    clickSquare(container, 'a1')
    clickSquare(container, 'a8')

    await waitFor(() => expect(screen.getByText(/session complete/i)).toBeInTheDocument())
    expect(screen.getByText(/solved cleanly/i)).toBeInTheDocument()
  })

  it('marks a card as "with hints" once a hint is used before solving', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [makeCard()])

    const { container } = renderDrills()
    await screen.findByText(/white to move/i)

    fireEvent.click(screen.getByRole('button', { name: /hint/i }))
    expect(await screen.findByTestId('grade-preview')).toHaveTextContent(/solved with a hint/i)

    clickSquare(container, 'a1')
    clickSquare(container, 'a8')

    await waitFor(() => expect(screen.getByText(/session complete/i)).toBeInTheDocument())
    expect(screen.getByText(/solved with a hint/i)).toBeInTheDocument()
  })

  it('"show solution" completes the card and grades it as failed', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [makeCard()])

    renderDrills()
    await screen.findByText(/white to move/i)

    fireEvent.click(screen.getByRole('button', { name: /show solution/i }))

    await waitFor(() => expect(screen.getByText(/session complete/i)).toBeInTheDocument(), { timeout: 3000 })
    expect(screen.getByText(/needed the solution/i)).toBeInTheDocument()
  })

  it('advances progress across multiple cards in the queue', async () => {
    await upsertGames(db, [makeGame('g1')])
    await putDrillCards(db, [
      makeCard({ id: 'g1:5', playedAt: 100 }),
      makeCard({ id: 'g1:9', playedAt: 200 }),
    ])

    const { container } = renderDrills()
    await screen.findByText('1 of 2')

    clickSquare(container, 'a1')
    clickSquare(container, 'a8')

    await waitFor(() => expect(screen.getByText('2 of 2')).toBeInTheDocument())
  })
})

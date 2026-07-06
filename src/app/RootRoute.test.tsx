import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { RootRoute } from './RootRoute'
import { useAppStore } from './store'
import { db } from '../lib/db'

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn())
  useAppStore.setState({ username: null, hydrated: false })
  await db.delete()
  await db.open()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function renderRoot() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<RootRoute />} />
        <Route path="/analyze" element={<div>Analyze screen</div>} />
        <Route path="/report" element={<div>Report screen</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('RootRoute', () => {
  it('renders onboarding when no profile is active', async () => {
    useAppStore.setState({ username: null, hydrated: true })

    renderRoot()

    await waitFor(() =>
      expect(screen.getByPlaceholderText(/chess.com username/i)).toBeInTheDocument(),
    )
  })

  it('does not render onboarding before hydration has completed', () => {
    useAppStore.setState({ username: null, hydrated: false })

    renderRoot()

    expect(screen.queryByPlaceholderText(/chess.com username/i)).not.toBeInTheDocument()
  })

  it('redirects to /report when a profile is active and its backfill is complete', async () => {
    useAppStore.setState({ username: 'alice', hydrated: true })
    await db.profiles.put({ username: 'alice', rating: 1400 })
    await db.games.put({
      id: 'game-1',
      url: 'https://chess.com/game/1',
      timeClass: 'rapid',
      timeControl: '600',
      rated: true,
      endTime: 1700000000,
      white: { username: 'alice', rating: 1400, result: 'win' },
      black: { username: 'bob', rating: 1380, result: 'checkmated' },
      moves: [],
    })
    await db.analysisState.put({ gameId: 'game-1', status: 'done', updatedAt: Date.now() })

    renderRoot()

    await waitFor(() => expect(screen.getByText('Report screen')).toBeInTheDocument())
  })

  it('redirects to /analyze when a profile is active but backfill is incomplete', async () => {
    useAppStore.setState({ username: 'alice', hydrated: true })
    await db.profiles.put({ username: 'alice', rating: 1400 })
    await db.games.put({
      id: 'game-1',
      url: 'https://chess.com/game/1',
      timeClass: 'rapid',
      timeControl: '600',
      rated: true,
      endTime: 1700000000,
      white: { username: 'alice', rating: 1400, result: 'win' },
      black: { username: 'bob', rating: 1380, result: 'checkmated' },
      moves: [],
    })
    await db.analysisState.put({ gameId: 'game-1', status: 'pending', updatedAt: Date.now() })

    renderRoot()

    await waitFor(() => expect(screen.getByText('Analyze screen')).toBeInTheDocument())
  })
})

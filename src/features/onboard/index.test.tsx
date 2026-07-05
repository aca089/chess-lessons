import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import OnboardScreen from './index'
import { db } from '../../lib/db'
import { useAppStore } from '../../app/store'

function jsonResponse(body: unknown, init?: { status?: number }): Response {
  return new Response(JSON.stringify(body), {
    status: init?.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderOnboard() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<OnboardScreen />} />
        <Route path="/analyze" element={<div>Analyze screen</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn())
  useAppStore.setState({ username: null })
  await db.delete()
  await db.open()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function mockFetch(): ReturnType<typeof vi.fn> {
  return fetch as unknown as ReturnType<typeof vi.fn>
}

describe('OnboardScreen', () => {
  it('imports a valid username and navigates to /analyze', async () => {
    const fetchMock = mockFetch()
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ username: 'alice', player_id: 1, url: 'https://chess.com/member/alice' }),
      )
      .mockResolvedValueOnce(jsonResponse({ chess_rapid: { last: { rating: 1400 } } }))
      .mockResolvedValueOnce(
        jsonResponse({ archives: ['https://api.chess.com/pub/player/alice/games/2024/02'] }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          games: [
            {
              uuid: 'game-1',
              url: 'https://chess.com/game/1',
              pgn: '[White "alice"]\n[Black "bob"]\n\n1. e4 {[%clk 0:09:58.7]} 1... e5 {[%clk 0:09:58.7]} 1-0\n',
              time_class: 'rapid',
              time_control: '600',
              rated: true,
              rules: 'chess',
              end_time: 1700000000,
              fen: 'fen',
              white: { username: 'alice', rating: 1400, result: 'win' },
              black: { username: 'bob', rating: 1380, result: 'checkmated' },
            },
          ],
        }),
      )

    renderOnboard()

    await waitFor(() => expect(screen.getByPlaceholderText(/chess.com username/i)).toBeInTheDocument())

    fireEvent.change(screen.getByPlaceholderText(/chess.com username/i), { target: { value: 'Alice' } })
    fireEvent.click(screen.getByRole('button', { name: /start/i }))

    await waitFor(() => expect(screen.getByText('Analyze screen')).toBeInTheDocument())
  })

  it('shows an inline "user not found" message for an invalid username', async () => {
    const fetchMock = mockFetch()
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'not found' }, { status: 404 }))

    renderOnboard()
    await waitFor(() => expect(screen.getByPlaceholderText(/chess.com username/i)).toBeInTheDocument())

    fireEvent.change(screen.getByPlaceholderText(/chess.com username/i), { target: { value: 'nosuchuser' } })
    fireEvent.click(screen.getByRole('button', { name: /start/i }))

    expect(await screen.findByText(/user not found/i)).toBeInTheDocument()
  })

  it('skips straight to /analyze when a profile is already active', async () => {
    await db.meta.put({ id: 'singleton', activeUsername: 'existinguser' })

    renderOnboard()

    await waitFor(() => expect(screen.getByText('Analyze screen')).toBeInTheDocument())
  })
})

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { SyncStatusBar } from './SyncStatus'
import type { SyncStatusResult } from './useSyncStatus'

const NOW = 1_700_100_000_000

function makeSyncStatus(overrides: Partial<SyncStatusResult> = {}): SyncStatusResult {
  return {
    lastSyncAt: undefined,
    syncing: false,
    newGamesCount: undefined,
    error: false,
    deltas: [],
    refresh: vi.fn(),
    ...overrides,
  }
}

describe('SyncStatusBar', () => {
  it('shows "not yet synced" before any sync has happened', () => {
    render(<SyncStatusBar syncStatus={makeSyncStatus()} now={NOW} />)
    expect(screen.getByText(/not yet synced/i)).toBeInTheDocument()
  })

  it('shows a relative last-synced time and new-games count after a sync', () => {
    render(
      <SyncStatusBar
        syncStatus={makeSyncStatus({ lastSyncAt: NOW - 5 * 60 * 1000, newGamesCount: 3 })}
        now={NOW}
      />,
    )
    expect(screen.getByText(/last synced 5 mins ago/i)).toBeInTheDocument()
    expect(screen.getByText(/3 new games/i)).toBeInTheDocument()
  })

  it('shows "syncing…" while a sync is in flight and disables the refresh button', () => {
    render(<SyncStatusBar syncStatus={makeSyncStatus({ syncing: true })} now={NOW} />)
    expect(screen.getAllByText(/syncing/i).length).toBeGreaterThan(0)
    expect(screen.getByRole('button')).toBeDisabled()
  })

  it('calls refresh() when the manual refresh button is clicked', async () => {
    const refresh = vi.fn()
    render(<SyncStatusBar syncStatus={makeSyncStatus({ refresh })} now={NOW} />)
    fireEvent.click(screen.getByRole('button', { name: /refresh/i }))
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('shows an error message when the last sync failed', () => {
    render(<SyncStatusBar syncStatus={makeSyncStatus({ error: true })} now={NOW} />)
    expect(screen.getByRole('alert')).toHaveTextContent(/couldn.t sync/i)
  })

  it('renders plain-language delta framing for improved/worsened/steady leaks', () => {
    render(
      <SyncStatusBar
        syncStatus={makeSyncStatus({
          deltas: [
            {
              leakType: 'fast-move-blunders',
              previousRate: 2,
              currentRate: 1.2,
              percentChange: 0.4,
              direction: 'improved',
              windowGames: 30,
            },
            {
              leakType: 'hanging-pieces',
              previousRate: 1,
              currentRate: 1.5,
              percentChange: -0.5,
              direction: 'worsened',
              windowGames: 30,
            },
            {
              leakType: 'tilt',
              previousRate: 0.2,
              currentRate: 0.21,
              percentChange: -0.05,
              direction: 'steady',
              windowGames: 30,
            },
          ],
        })}
        now={NOW}
      />,
    )

    expect(screen.getByText(/down 40% over your last 30 games/i)).toBeInTheDocument()
    expect(screen.getByText(/up 50% over your last 30 games/i)).toBeInTheDocument()
    expect(screen.getByText('steady')).toBeInTheDocument()
  })

  it('renders nothing extra when there are no deltas yet', () => {
    render(<SyncStatusBar syncStatus={makeSyncStatus()} now={NOW} />)
    expect(screen.queryByText(/since your last/i)).not.toBeInTheDocument()
  })
})

import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SyncStatusBar } from './SyncStatus'
import type { SyncStatusResult } from './useSyncStatus'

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
  it('renders nothing when there is no error and no deltas yet', () => {
    const { container } = render(<SyncStatusBar syncStatus={makeSyncStatus()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows an error message when the last sync failed', () => {
    render(<SyncStatusBar syncStatus={makeSyncStatus({ error: true })} />)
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
      />,
    )

    expect(screen.getByText(/down 40% over your last 30 games/i)).toBeInTheDocument()
    expect(screen.getByText(/up 50% over your last 30 games/i)).toBeInTheDocument()
    expect(screen.getByText('steady')).toBeInTheDocument()
  })

  it('renders nothing extra when there are no deltas yet and no error', () => {
    render(<SyncStatusBar syncStatus={makeSyncStatus()} />)
    expect(screen.queryByText(/since your last/i)).not.toBeInTheDocument()
  })
})

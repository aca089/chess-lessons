// T034: AnalyzeScreen's error/retry UI, tested against a mocked useAnalysisRunner so the visible
// error banner and retry wiring can be asserted without waiting out the real 60s stall watchdog
// (that timing logic is covered directly in src/engine/pipeline.test.ts and the start-wiring/
// error-surfacing hook tests in useAnalysisRunner.test.tsx). Kept in its own file so the
// vi.mock('./useAnalysisRunner', ...) here can't be affected by module-cache ordering against
// index.test.tsx's own dynamic imports of ./index.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const retry = vi.fn()

vi.mock('../../lib/db', () => ({ db: {} }))

vi.mock('./useAnalysisRunner', () => ({
  EARLY_REPORT_UNLOCK_COUNT: 25,
  useAnalysisRunner: () => ({
    totalGames: 5,
    analyzedGames: 0,
    shallowDoneGames: 0,
    avgSecondsPerGame: 0,
    etaSeconds: undefined,
    complete: false,
    pausedForVisibility: false,
    earlyReportUnlocked: false,
    error: 'stalled',
    retry,
  }),
}))

describe('AnalyzeScreen error/retry states', () => {
  it('shows a visible error banner with a retry action, and never a bare pause notice alongside it', async () => {
    const { default: AnalyzeScreen } = await import('./index')
    render(
      <MemoryRouter initialEntries={['/analyze']}>
        <Routes>
          <Route path="/analyze" element={<AnalyzeScreen />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(/stuck/i)
    // Honesty AC: the bare "paused while in the background" notice must not appear alongside a
    // visible error — the error banner is the more specific, actionable state.
    expect(screen.queryByText(/paused while this tab is in the background/i)).not.toBeInTheDocument()

    const retryButton = screen.getByRole('button', { name: /retry/i })
    retryButton.click()
    expect(retry).toHaveBeenCalledTimes(1)
  })
})

import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { RequireProfile } from './RequireProfile'
import { useAppStore } from './store'

function renderGuarded(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/" element={<div>Onboarding screen</div>} />
        <Route
          path="/drills"
          element={
            <RequireProfile>
              <div>Drills screen</div>
            </RequireProfile>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('RequireProfile', () => {
  it('redirects a deep link to a guarded route to onboarding when no profile is active', () => {
    useAppStore.setState({ username: null, hydrated: true })

    renderGuarded('/drills')

    expect(screen.getByText('Onboarding screen')).toBeInTheDocument()
    expect(screen.queryByText('Drills screen')).not.toBeInTheDocument()
  })

  it('renders the guarded route once a profile is active', () => {
    useAppStore.setState({ username: 'alice', hydrated: true })

    renderGuarded('/drills')

    expect(screen.getByText('Drills screen')).toBeInTheDocument()
  })

  it('renders nothing (no premature redirect) before hydration has completed', () => {
    useAppStore.setState({ username: null, hydrated: false })

    renderGuarded('/drills')

    expect(screen.queryByText('Onboarding screen')).not.toBeInTheDocument()
    expect(screen.queryByText('Drills screen')).not.toBeInTheDocument()
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { Board } from './Board'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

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
})

describe('Board', () => {
  it('renders without crashing for a given FEN', () => {
    const { container } = render(<Board fen={START_FEN} />)
    expect(container.querySelector('[data-testid], div')).toBeTruthy()
  })

  it('accepts a fixed widthPx without needing ResizeObserver support', () => {
    const { container } = render(<Board fen={START_FEN} widthPx={280} />)
    expect(container.firstChild).toBeTruthy()
  })

  it('accepts highlight squares and arrows without throwing', () => {
    expect(() =>
      render(
        <Board
          fen={START_FEN}
          highlightSquares={[{ square: 'e2' }, { square: 'e4', color: 'red' }]}
          arrows={[['e2', 'e4']]}
        />,
      ),
    ).not.toThrow()
  })
})

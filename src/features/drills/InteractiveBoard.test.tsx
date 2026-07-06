import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { InteractiveBoard } from './InteractiveBoard'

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

describe('InteractiveBoard', () => {
  it('renders without crashing for a given FEN', () => {
    const { container } = render(
      <InteractiveBoard fen={START_FEN} orientation="white" onUserMove={() => true} />,
    )
    expect(container.firstChild).toBeTruthy()
  })

  it('accepts hint and shake squares without throwing', () => {
    expect(() =>
      render(
        <InteractiveBoard
          fen={START_FEN}
          orientation="white"
          hintSquare="e2"
          shakeSquare="e4"
          onUserMove={() => false}
        />,
      ),
    ).not.toThrow()
  })

  it('renders in black orientation', () => {
    expect(() =>
      render(<InteractiveBoard fen={START_FEN} orientation="black" onUserMove={() => true} />),
    ).not.toThrow()
  })
})

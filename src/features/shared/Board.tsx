// Shared read-only board component (T014). Wraps react-chessboard so the
// rest of the app never imports it directly — presentation-only per this
// task's Context note (fen + optional arrows/highlights in, move events out;
// no onPieceDrop/state here). T016 (drill screen) reuses this for interactive
// play by layering its own drag handlers on top via props, without this
// module needing to change.
//
// react-chessboard (v4) has no built-in responsive sizing — it always wants
// an explicit `boardWidth` in pixels. This component measures its own
// container via `ResizeObserver` so callers can just drop it into a
// responsive layout (this task's "responsive sizing" acceptance criterion)
// without computing pixel widths themselves.
import { useEffect, useRef, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import type { Arrow, CustomSquareStyles } from 'react-chessboard/dist/chessboard/types'

export interface BoardHighlight {
  square: string
  /** CSS background color/box-shadow applied to the square. Defaults to a soft highlight. */
  color?: string
}

export interface BoardProps {
  /** Position to render, as a FEN string. */
  fen: string
  /** Squares to highlight (e.g. the move's from/to squares). */
  highlightSquares?: BoardHighlight[]
  /** Arrow(s) to draw, e.g. the engine's best move: [['e2', 'e4']]. */
  arrows?: Arrow[]
  /** Board width in pixels; omit to let the board fill its container responsively. */
  widthPx?: number
  /** Which side is at the bottom. Defaults to 'white'. */
  orientation?: 'white' | 'black'
}

const DEFAULT_HIGHLIGHT_COLOR = 'rgba(16, 185, 129, 0.4)' // emerald, matches the app's accent color

/**
 * Read-only chess board rendering a single FEN, with optional square
 * highlights and a drawn arrow (e.g. for "best move was..."). No drag/drop —
 * this component never mutates position state; callers who need interactive
 * input (T016) build that separately.
 */
export function Board({ fen, highlightSquares, arrows, widthPx, orientation = 'white' }: BoardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [measuredWidth, setMeasuredWidth] = useState<number>(widthPx ?? 320)

  useEffect(() => {
    if (widthPx !== undefined) return // caller supplied a fixed width; skip measuring
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) setMeasuredWidth(Math.floor(entry.contentRect.width))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [widthPx])

  const customSquareStyles: CustomSquareStyles = {}
  for (const h of highlightSquares ?? []) {
    customSquareStyles[h.square as keyof CustomSquareStyles] = {
      background: h.color ?? DEFAULT_HIGHLIGHT_COLOR,
    }
  }

  return (
    <div ref={containerRef} className="mx-auto w-full max-w-md">
      <Chessboard
        position={fen}
        arePiecesDraggable={false}
        areArrowsAllowed={false}
        showBoardNotation
        boardOrientation={orientation}
        customSquareStyles={customSquareStyles}
        customArrows={arrows ?? []}
        boardWidth={widthPx ?? measuredWidth}
      />
    </div>
  )
}

// "Why this works" / "Why your move doesn't work" panels (T038): renders
// explain.ts's templated prose plus a steppable board over the line it's
// about. Two instances are used per solved/revealed card — this component is
// generic over which line/explanation it's showing.
import { useState } from 'react'
import { Board } from '../shared/Board'
import type { Explanation } from '../../lib/drills/explain'
import { lineStepPositions } from './lineStepper'

export interface ExplanationPanelProps {
  title: string
  explanation: Explanation
  /** FEN of the position the line starts from. */
  startFen: string
  orientation: 'white' | 'black'
  /** Tailwind accent classes for the title, so "works" (emerald) and "fails" (rose) read distinctly. */
  accentClassName?: string
}

export function ExplanationPanel({
  title,
  explanation,
  startFen,
  orientation,
  accentClassName = 'text-emerald-300',
}: ExplanationPanelProps) {
  const positions = lineStepPositions(startFen, explanation.line)
  const [step, setStep] = useState(0)
  const clampedStep = Math.min(step, positions.length - 1)
  const fen = positions[clampedStep] ?? startFen

  return (
    <div className="mt-4 rounded-lg border border-slate-800 bg-slate-800/50 p-4">
      <h2 className={`text-sm font-semibold ${accentClassName}`}>{title}</h2>
      <p className="mt-2 text-sm text-slate-200">{explanation.summary}</p>

      {explanation.line.length > 0 && (
        <>
          <div className="mt-3">
            <Board fen={fen} orientation={orientation} widthPx={240} />
          </div>
          <div className="mt-2 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={clampedStep === 0}
              className="rounded-lg border border-slate-700 px-2 py-1 text-xs font-medium text-slate-200 disabled:opacity-40"
            >
              ← Back
            </button>
            <span className="text-xs text-slate-500">
              {clampedStep} of {positions.length - 1}
            </span>
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(positions.length - 1, s + 1))}
              disabled={clampedStep >= positions.length - 1}
              className="rounded-lg border border-slate-700 px-2 py-1 text-xs font-medium text-slate-200 disabled:opacity-40"
            >
              Next →
            </button>
          </div>
        </>
      )}
    </div>
  )
}

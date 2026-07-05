// Typed errors surfaced by the engine's public API. Kept separate so callers outside src/engine
// can catch specific failure modes without importing worker internals.

/** The engine worker crashed or was terminated mid-search; the pending evaluate() call was rejected. */
export class EngineCrashError extends Error {
  constructor(message = 'Stockfish worker crashed or was terminated') {
    super(message)
    this.name = 'EngineCrashError'
  }
}

/** A search did not produce a bestmove within the allotted time budget. */
export class EngineTimeoutError extends Error {
  constructor(message = 'Stockfish search timed out') {
    super(message)
    this.name = 'EngineTimeoutError'
  }
}

/** evaluate() or another call was made after dispose() was called. */
export class EngineDisposedError extends Error {
  constructor(message = 'Engine has been disposed') {
    super(message)
    this.name = 'EngineDisposedError'
  }
}

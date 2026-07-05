// Typed errors for the Chess.com API client.

/** Thrown when a profile lookup 404s — the username does not exist. Distinct from network failure. */
export class UserNotFound extends Error {
  readonly username: string

  constructor(username: string) {
    super(`Chess.com user not found: ${username}`)
    this.name = 'UserNotFound'
    this.username = username
  }
}

/** Thrown when a request exhausts its retry budget against Chess.com. */
export class ChessComRequestError extends Error {
  readonly status?: number
  readonly url: string

  constructor(message: string, url: string, status?: number) {
    super(message)
    this.name = 'ChessComRequestError'
    this.url = url
    this.status = status
  }
}

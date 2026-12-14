/** Error carrying a stable machine-readable code for session-relay failures. */
export class RelayError extends Error {
  readonly code: string

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'RelayError'
    this.code = code
  }
}

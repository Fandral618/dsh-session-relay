/** Error carrying a stable machine-readable code for session-relay failures. */
export class RelayError extends Error {
  readonly code: string

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'RelayError'
    this.code = code
  }
}

/** Delivery ran past the point of no return, but persistence acknowledgement failed. */
export class RelayDeliveryUnknownError extends RelayError {
  readonly messageId?: string

  constructor(code: string, message: string, messageId?: string, options?: ErrorOptions) {
    super(code, message, options)
    this.name = 'RelayDeliveryUnknownError'
    if (messageId !== undefined) this.messageId = messageId
  }
}

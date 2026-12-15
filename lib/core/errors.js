/** Error carrying a stable machine-readable code for session-relay failures. */
export class RelayError extends Error {
    code;
    constructor(code, message, options) {
        super(message, options);
        this.name = 'RelayError';
        this.code = code;
    }
}
/** Delivery ran past the point of no return, but persistence acknowledgement failed. */
export class RelayDeliveryUnknownError extends RelayError {
    messageId;
    constructor(code, message, messageId, options) {
        super(code, message, options);
        this.name = 'RelayDeliveryUnknownError';
        if (messageId !== undefined)
            this.messageId = messageId;
    }
}
//# sourceMappingURL=errors.js.map
/** Error carrying a stable machine-readable code for session-relay failures. */
export class RelayError extends Error {
    code;
    constructor(code, message, options) {
        super(message, options);
        this.name = 'RelayError';
        this.code = code;
    }
}
//# sourceMappingURL=errors.js.map
/** Error carrying a stable machine-readable code for session-relay failures. */
export declare class RelayError extends Error {
    readonly code: string;
    constructor(code: string, message: string, options?: ErrorOptions);
}
/** Delivery ran past the point of no return, but persistence acknowledgement failed. */
export declare class RelayDeliveryUnknownError extends RelayError {
    readonly messageId?: string;
    constructor(code: string, message: string, messageId?: string, options?: ErrorOptions);
}

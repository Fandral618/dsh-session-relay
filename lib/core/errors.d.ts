/** Error carrying a stable machine-readable code for session-relay failures. */
export declare class RelayError extends Error {
    readonly code: string;
    constructor(code: string, message: string, options?: ErrorOptions);
}

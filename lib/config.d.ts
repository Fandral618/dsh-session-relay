export interface RelayConfig {
    pairs?: unknown;
    maxPerHour?: unknown;
    maxTextLength?: unknown;
    autoWake?: unknown;
    maxAutoWakePerHour?: unknown;
    budgetEnabled?: unknown;
    maxHops?: unknown;
}
export declare const Config: import("@deepseek-ai/schemastery").Schema;
/**
 * Read a volatile config field. DSH exposes `.volatile()` fields as refs, so
 * callers must use `.get()` at operation time instead of holding the field.
 */
export declare function fieldValue(field: unknown, fallback: unknown): unknown;
export declare function positiveNumber(value: unknown, fallback: number): number;

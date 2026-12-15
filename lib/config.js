/** Session-relay plugin config schema and volatile-field helpers. */
import z from '@deepseek-ai/schemastery';
export const Config = z.object({
    pairs: z
        .array(z.object({
        pairId: z.string().default(''),
        name: z.string().default(''),
        project: z.string().default(''),
        developerSessionId: z.string().required(),
        reviewerSessionId: z.string().required(),
        enabled: z.boolean().default(true),
    }))
        .default([])
        .volatile(),
    maxPerHour: z.number().min(1).default(100).volatile(),
    maxTextLength: z.number().min(1).default(50000).volatile(),
    autoWake: z.boolean().default(true).volatile(),
    maxAutoWakePerHour: z.number().min(1).default(30).volatile(),
    budgetEnabled: z.boolean().default(false).volatile(),
    maxHops: z.number().min(1).default(20).volatile(),
});
/**
 * Read a volatile config field. DSH exposes `.volatile()` fields as refs, so
 * callers must use `.get()` at operation time instead of holding the field.
 */
export function fieldValue(field, fallback) {
    const raw = field !== null &&
        typeof field === 'object' &&
        typeof field.get === 'function'
        ? field.get()
        : field;
    return raw === undefined ? fallback : raw;
}
export function positiveNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : fallback;
}
//# sourceMappingURL=config.js.map
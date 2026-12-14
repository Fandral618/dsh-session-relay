const systemClock = { now: () => Date.now() };
export class SlidingWindowBudget {
    getLimit;
    windowMs;
    clock;
    events = new Map();
    constructor(getLimit, windowMs, clock = systemClock) {
        this.getLimit = getLimit;
        this.windowMs = windowMs;
        this.clock = clock;
    }
    recent(key) {
        const cutoff = this.clock.now() - this.windowMs;
        const recent = (this.events.get(key) ?? []).filter((time) => time > cutoff);
        this.events.set(key, recent);
        return recent;
    }
    canTake(key) {
        const limit = Math.max(1, Math.floor(Number(this.getLimit()) || 0));
        return this.recent(key).length < limit;
    }
    record(key) {
        this.recent(key).push(this.clock.now());
    }
    remaining(key) {
        const limit = Math.max(1, Math.floor(Number(this.getLimit()) || 0));
        return Math.max(0, limit - this.recent(key).length);
    }
}
//# sourceMappingURL=budgets.js.map
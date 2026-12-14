export class MemoryDeliveryJournal {
    maxEntries;
    entries = new Map();
    order = [];
    constructor(maxEntries = 200) {
        this.maxEntries = maxEntries;
    }
    recall(key) {
        return this.entries.get(key);
    }
    remember(key, result) {
        if (!this.entries.has(key))
            this.order.push(key);
        this.entries.set(key, result);
        while (this.order.length > this.maxEntries) {
            const oldest = this.order.shift();
            if (oldest !== undefined)
                this.entries.delete(oldest);
        }
    }
}
//# sourceMappingURL=memory-delivery-journal.js.map
/** Adapter: one-shot Schedule reminders for unanswered request threads. */
import type { ReminderRequest, ReminderScheduler } from '../core/ports.js';
import type { RelayContext } from '../dsh-context.js';
export declare class DshReminderScheduler implements ReminderScheduler {
    private readonly ctx;
    constructor(ctx: RelayContext);
    schedule(request: ReminderRequest): Promise<string | undefined>;
    cancel(taskId: string): Promise<void>;
}

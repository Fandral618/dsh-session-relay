export class DshReminderScheduler {
    ctx;
    constructor(ctx) {
        this.ctx = ctx;
    }
    async schedule(request) {
        const task = await this.ctx.schedule.create({
            title: request.title,
            prompt: request.prompt,
            timing: { kind: 'after', after_seconds: request.afterSeconds },
            target: { kind: 'session', sessionId: request.sessionId },
        }, request.sessionId);
        return task.id === undefined ? undefined : String(task.id);
    }
    async cancel(taskId) {
        await this.ctx.schedule.edit?.({ id: taskId, action: 'delete' });
    }
}
//# sourceMappingURL=dsh-reminder-scheduler.js.map
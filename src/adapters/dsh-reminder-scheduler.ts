/** Adapter: one-shot Schedule reminders for unanswered request threads. */
import type { ReminderRequest, ReminderScheduler } from '../core/ports.js'
import type { RelayContext } from '../dsh-context.js'

export class DshReminderScheduler implements ReminderScheduler {
  constructor(private readonly ctx: RelayContext) {}

  async schedule(request: ReminderRequest): Promise<string | undefined> {
    const task = await this.ctx.schedule.create(
      {
        title: request.title,
        prompt: request.prompt,
        timing: { kind: 'after', after_seconds: request.afterSeconds },
        target: { kind: 'session', sessionId: request.sessionId },
      },
      request.sessionId,
    )
    return task.id === undefined ? undefined : String(task.id)
  }

  async cancel(taskId: string): Promise<void> {
    await this.ctx.schedule.edit?.({ id: taskId, action: 'delete' })
  }
}

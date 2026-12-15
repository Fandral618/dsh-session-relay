/** Adapter: bounded in-memory thread ledger for 0.4 reply/verdict semantics. */
import type { ThreadLedger } from '../core/ports.js'
import type { ThreadRecord, Verdict } from '../core/types.js'

export class MemoryThreadLedger implements ThreadLedger {
  private readonly threads = new Map<string, ThreadRecord>()

  create(thread: ThreadRecord): void {
    this.threads.set(thread.id, thread)
  }

  remove(threadId: string): void {
    this.threads.delete(threadId)
  }

  get(threadId: string): ThreadRecord | undefined {
    return this.threads.get(threadId)
  }

  findByMessage(messageId: string): ThreadRecord | undefined {
    for (const thread of this.threads.values()) {
      if (thread.requestMessageId === messageId || thread.replyMessageIds.includes(messageId)) {
        return thread
      }
    }
    return undefined
  }

  listForRequester(sessionId: string): ThreadRecord[] {
    return [...this.threads.values()]
      .filter((thread) => thread.requesterSessionId === sessionId)
      .sort((left, right) => right.createdAt - left.createdAt)
  }

  addReply(threadId: string, messageId: string): void {
    const thread = this.threads.get(threadId)
    if (thread !== undefined) thread.replyMessageIds.push(messageId)
  }

  close(threadId: string, verdict: Verdict): void {
    const thread = this.threads.get(threadId)
    if (thread === undefined) return
    thread.status = 'closed'
    thread.verdict = verdict
  }

  setReminder(threadId: string, taskId: string | undefined): void {
    const thread = this.threads.get(threadId)
    if (thread === undefined) return
    if (taskId === undefined) delete thread.reminderTaskId
    else thread.reminderTaskId = taskId
  }
}

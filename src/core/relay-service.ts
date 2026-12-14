/** RelayService: the use-case layer. It owns validation, routing, budgets, and idempotency. */
import { RelayError } from './errors.js'
import { roleLabel } from './message-format.js'
import type { BudgetStore, DeliveryJournal, PairDirectory, RelayTransport } from './ports.js'
import type { Delivery, Limits, Role, SessionSendResult } from './types.js'

export interface RelayServiceOptions {
  pairs: PairDirectory
  transport: RelayTransport
  budgets: BudgetStore
  journal: DeliveryJournal
  limits: () => Limits
}

export interface SessionSendInput {
  callerSessionId: string
  text: string
  pairHint?: string
  to?: Role
  delivery?: Delivery
  wake?: boolean
  /** Chain depth carried from the relay message header (default 1). */
  hop?: number
  signal: AbortSignal
  /** Stable key (tool call id) used to make a retried call idempotent. */
  idempotencyKey?: string
}

export function chooseDelivery(
  delivery: Delivery | undefined,
  wake: boolean | undefined,
  autoWake: boolean,
): Delivery {
  if (delivery !== undefined) return delivery
  if (wake === false) return 'queue'
  if (wake === true) return 'auto'
  return autoWake ? 'auto' : 'queue'
}

export class RelayService {
  private readonly deps: RelayServiceOptions

  constructor(deps: RelayServiceOptions) {
    this.deps = deps
  }

  async send(input: SessionSendInput): Promise<SessionSendResult> {
    const { pairs, transport, budgets, journal, limits } = this.deps
    const route = pairs.resolve(input.callerSessionId, input.pairHint)

    if (input.to !== undefined && input.to !== route.peerRole) {
      throw new RelayError(
        'SESSION_RELAY_DIRECTION_MISMATCH',
        `方向不匹配：本对 "${route.pair.name}" 里你是${roleLabel(route.callerRole)}，` +
          `对端是${roleLabel(route.peerRole)}；请省略 to。`,
      )
    }

    const bodyText = input.text.trim()
    if (bodyText.length === 0) {
      throw new RelayError('SESSION_RELAY_EMPTY_MESSAGE', '消息正文不能只由空白字符组成')
    }

    const current = limits()
    if (bodyText.length > current.maxTextLength) {
      throw new RelayError(
        'SESSION_RELAY_MESSAGE_TOO_LONG',
        `消息正文超过 ${current.maxTextLength} 字符上限`,
      )
    }

    const delivery = chooseDelivery(input.delivery, input.wake, current.autoWake)
    const hop =
      input.hop !== undefined && Number.isInteger(input.hop) && input.hop > 0 ? input.hop : 1
    if (delivery !== 'queue' && hop > current.maxHops) {
      throw new RelayError(
        'SESSION_RELAY_MAX_HOPS',
        `会话中继的链式 hop=${hop} 超过 maxHops=${current.maxHops}，停止自动唤醒；如需继续请改用 delivery=queue`,
      )
    }
    const idempotencyKey =
      input.idempotencyKey === undefined ? undefined : `session-send:${input.idempotencyKey}`
    const prior =
      idempotencyKey === undefined ? undefined : journal.recall(idempotencyKey)
    if (prior !== undefined) return prior

    if (current.budgetEnabled) {
      if (!budgets.messages.canTake(input.callerSessionId)) {
        throw new RelayError(
          'SESSION_RELAY_RATE_LIMITED',
          `已触发 session_send 频率限制（${current.maxPerHour} 条/小时）`,
        )
      }
      if (delivery !== 'queue' && !budgets.wakes.canTake(route.pair.name)) {
        throw new RelayError(
          'SESSION_RELAY_WAKE_BUDGET_EXHAUSTED',
          `自动唤醒预算已用完（${current.maxAutoWakePerHour} 条/小时）；改用 delivery=queue 追加，或等窗口重置`,
        )
      }
    }

    const receipt = await transport.deliver({
      delivery,
      callerSessionId: input.callerSessionId,
      callerRole: route.callerRole,
      peerRole: route.peerRole,
      pairName: route.pair.name,
      peerId: route.peerId,
      text: bodyText,
      hop,
      signal: input.signal,
    })

    const result: SessionSendResult = {
      ...receipt,
      delivered: receipt.outcome,
      direction: route.peerRole,
      pair: route.pair.name,
      targetSessionId: route.peerId,
      callerSessionId: input.callerSessionId,
    }

    // Record only successful deliveries: a failed delivery does not consume quota.
    if (current.budgetEnabled) {
      budgets.messages.record(input.callerSessionId)
      if (delivery !== 'queue') budgets.wakes.record(route.pair.name)
    }
    if (idempotencyKey !== undefined) journal.remember(idempotencyKey, result)

    return result
  }
}

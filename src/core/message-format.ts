/** Pure text builders for relayed messages (no DSH imports, unit-testable). */
import type { Delivery, MessageKind, Role, Verdict } from './types.js'

export interface RelayTextBlock {
  type: 'text'
  text: string
}

export type DeliveryState = 'running' | 'idle' | 'cold' | 'queue' | 'schedule'

export function roleLabel(role: Role): string {
  return role === 'developer' ? '开发' : '评审'
}

export function deliveryNote(delivery: Delivery, state: DeliveryState): string {
  if (delivery === 'schedule') return '本条通过 Schedule 投递，唤醒你开新回合。'
  if (delivery === 'queue') return '仅入队，不唤醒；等你下一次回合处理。'
  if (state === 'running') return '本条会插队到你的下一个 step（不打断当前工具调用）。'
  if (state === 'cold') return '你此前未上线；本条会恢复并唤醒你。'
  return '本条唤醒你开一个新回合。'
}

export interface RelayBlocksInput {
  delivery: Delivery
  callerRole: Role
  callerSessionId: string
  pairName: string
  hop: number
  kind?: MessageKind
  verdict?: Verdict
  threadId?: string
  replyTo?: string
  note: string
  body: string
}

/**
 * Build the model-facing blocks. The first block names the sender and pair so
 * the recipient can reason about provenance even in transcripts that do not
 * render message sources.
 */
export function relayBlocks(input: RelayBlocksInput): RelayTextBlock[] {
  const kind = input.kind === undefined ? '' : ` kind=${input.kind}`
  const verdict = input.verdict === undefined ? '' : ` verdict=${input.verdict}`
  const thread = input.threadId === undefined ? '' : ` thread=${input.threadId}`
  const replyTo = input.replyTo === undefined ? '' : ` replyTo=${input.replyTo}`
  const header =
    `[session-relay/${input.delivery} hop=${input.hop}${kind}${verdict}${thread}${replyTo}] 来自${roleLabel(input.callerRole)}会话 ${input.callerSessionId}` +
    `（pair: ${input.pairName}）的自动投递。不是人类输入；${input.note}`
  return [
    { type: 'text', text: header },
    { type: 'text', text: input.body },
  ]
}

export function relayText(input: RelayBlocksInput): string {
  return relayBlocks(input)
    .map((block) => block.text)
    .join('\n\n')
}

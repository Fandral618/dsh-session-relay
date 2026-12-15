/**
 * Pure pair normalization and routing. No DSH imports: this module can run
 * under plain Node and is covered by unit tests.
 */
import { RelayError } from './errors.js'
import type { Pair, Role, Route } from './types.js'

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** Normalize the raw `pairs` config array into the only shape the router reads. */
export function normalizePairs(rawPairs: unknown): Pair[] {
  const list: unknown[] = Array.isArray(rawPairs) ? rawPairs : []
  const pairs: Pair[] = []
  for (const [zeroIndex, raw] of list.entries()) {
    const item = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
    const developerSessionId = text(item.developerSessionId)
    const reviewerSessionId = text(item.reviewerSessionId)
    if (developerSessionId.length === 0 || reviewerSessionId.length === 0) continue
    if (developerSessionId === reviewerSessionId) continue
    pairs.push({
      index: zeroIndex + 1,
      name: text(item.name) || `pair-${zeroIndex + 1}`,
      project: text(item.project),
      developerSessionId,
      reviewerSessionId,
      enabled: item.enabled !== false,
      pairId: text(item.pairId) || undefined,
    })
  }
  return pairs
}

/** Enabled pairs in which the given session is either side. */
export function matchesFor(pairs: readonly Pair[], sessionId: string): Pair[] {
  return pairs.filter(
    (pair) =>
      pair.enabled &&
      (pair.developerSessionId === sessionId || pair.reviewerSessionId === sessionId),
  )
}

/** Every session id that is a member of an enabled pair. */
export function pairedSessionIds(pairs: readonly Pair[]): Set<string> {
  const ids = new Set<string>()
  for (const pair of pairs) {
    if (!pair.enabled) continue
    ids.add(pair.developerSessionId)
    ids.add(pair.reviewerSessionId)
  }
  return ids
}

/**
 * Resolve the caller's peer. A caller may belong to several pairs; `hint` can
 * select one by its 1-based index, display name, or project name.
 */
export function resolveRoute(
  pairs: readonly Pair[],
  callerSessionId: string,
  hint?: string,
): Route {
  const matches = matchesFor(pairs, callerSessionId)
  if (matches.length === 0) {
    throw new RelayError(
      'SESSION_RELAY_NOT_PAIRED',
      '当前会话没有登记进任何一对中继；请在插件 → dsh-session-relay → 配置里登记会话 ID，或先调用 session_whoami 读取本会话 ID。',
    )
  }

  const wanted = text(hint).toLowerCase()
  let selected = matches
  if (wanted.length > 0) {
    const byIndex = /^\d+$/.test(wanted)
      ? matches.filter((pair) => pair.index === Number(wanted))
      : []
    const byName = matches.filter(
      (pair) =>
        pair.name.toLowerCase() === wanted ||
        (pair.project.length > 0 && pair.project.toLowerCase() === wanted),
    )
    selected = matches.filter((pair) => byIndex.includes(pair) || byName.includes(pair))
    if (selected.length === 0) {
      const available = matches.map((pair) => `${pair.index}:${pair.name}`).join(', ')
      throw new RelayError(
        'SESSION_RELAY_PAIR_UNKNOWN',
        `没有已登记的配对匹配 "${hint ?? ''}"；可用：${available}`,
      )
    }
  }

  if (selected.length > 1) {
    const available = selected.map((pair) => `${pair.index}:${pair.name}`).join(', ')
    throw new RelayError(
      'SESSION_RELAY_PAIR_AMBIGUOUS',
      `当前会话属于多对中继，请用 pair=<名称、项目名或 1-based 序号> 指明其中一对。可用：${available}`,
    )
  }

  const pair = selected[0]!
  const callerRole: Role = pair.developerSessionId === callerSessionId ? 'developer' : 'reviewer'
  const peerRole: Role = callerRole === 'developer' ? 'reviewer' : 'developer'
  const peerId = callerRole === 'developer' ? pair.reviewerSessionId : pair.developerSessionId
  return { pair, callerRole, peerRole, peerId }
}

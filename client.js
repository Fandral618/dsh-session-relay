/**
 * session-relay 的浏览器侧。
 *
 * 1) plugins.row.config：插件行配置页，使用插件管理器传入的 ConfigPageForm
 *    （form.state / form.mutate，不再靠 configForms 猜命名空间）。
 * 2) conversation.session.header.utilities：会话头的小状态条，显示当前
 *    session 的配对、对端与在线状态；只读 ctx.configForms 的 mirror。
 */
window.__ModuleLoader__.load({
  id: 'dsh-session-relay',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React

    const newPairId = () => {
      const c = globalThis.crypto
      if (c !== undefined && typeof c.randomUUID === 'function') return `pair-${c.randomUUID()}`
      return `pair-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    }

    const emptyPair = () => ({
      pairId: newPairId(),
      name: '',
      project: '',
      developerSessionId: '',
      reviewerSessionId: '',
      enabled: true,
    })

    const normalizePairs = (value) =>
      (Array.isArray(value) ? value : []).map((pair) => ({
        pairId: typeof pair?.pairId === 'string' ? pair.pairId : '',
        name: typeof pair?.name === 'string' ? pair.name : '',
        project: typeof pair?.project === 'string' ? pair.project : '',
        developerSessionId: typeof pair?.developerSessionId === 'string' ? pair.developerSessionId : '',
        reviewerSessionId: typeof pair?.reviewerSessionId === 'string' ? pair.reviewerSessionId : '',
        enabled: pair?.enabled !== false,
      }))

    const assignMissingPairIds = (pairs) =>
      pairs.map((pair) => (pair.pairId.length > 0 ? pair : { ...pair, pairId: newPairId() }))

    const snapshotDraft = (snapshot) => {
      const value = snapshot?.value ?? {}
      return {
        pairs: normalizePairs(value.pairs),
        budgetEnabled: value.budgetEnabled === true,
        maxPerHour: String(value.maxPerHour ?? 100),
        maxTextLength: String(value.maxTextLength ?? 50000),
        autoWake: value.autoWake !== false,
        maxAutoWakePerHour: String(value.maxAutoWakePerHour ?? 30),
        maxHops: String(value.maxHops ?? 20),
      }
    }

    const labelStyle = {
      display: 'block',
      fontSize: 12,
      color: 'var(--dsw-alias-label-secondary, #667085)',
      marginBottom: 4,
    }
    const inputStyle = {
      width: '100%',
      boxSizing: 'border-box',
      padding: '6px 8px',
      borderRadius: 6,
      border: '1px solid var(--dsw-alias-border-l1, #d0d5dd)',
      background: 'var(--dsw-alias-bg-layer-1, transparent)',
      color: 'var(--dsw-alias-label-primary, inherit)',
      font: 'inherit',
      fontSize: 13,
    }
    const cardStyle = {
      border: '1px solid var(--dsw-alias-border-l1, #d0d5dd)',
      borderRadius: 10,
      padding: 12,
    }
    const buttonStyle = {
      padding: '5px 10px',
      borderRadius: 6,
      border: '1px solid var(--dsw-alias-border-l1, #d0d5dd)',
      background: 'transparent',
      color: 'var(--dsw-alias-label-primary, inherit)',
      font: 'inherit',
      fontSize: 13,
      cursor: 'pointer',
    }

    function validateDraft(pairs, workspaces) {
      for (let index = 0; index < pairs.length; index += 1) {
        const pair = pairs[index]
        const hasDeveloper = pair.developerSessionId.length > 0
        const hasReviewer = pair.reviewerSessionId.length > 0
        if (hasDeveloper !== hasReviewer) {
          return `第 ${index + 1} 对：开发会话 ID 和评审会话 ID 必须同时填写`
        }
        if (hasDeveloper && pair.developerSessionId === pair.reviewerSessionId) {
          return `第 ${index + 1} 对：开发会话和评审会话不能是同一个 session`
        }
        if (
          hasDeveloper &&
          Array.isArray(workspaces) &&
          !workspaces.some(
            (workspace) =>
              workspace.sessionIds.includes(pair.developerSessionId) &&
              workspace.sessionIds.includes(pair.reviewerSessionId),
          )
        ) {
          return `第 ${index + 1} 对：两个会话不在同一个工作区`
        }
      }
      return undefined
    }

    function validateNumbers(draft) {
      for (const [key, label] of [
        ['maxPerHour', '消息/小时上限'],
        ['maxTextLength', '单条消息最大长度'],
        ['maxAutoWakePerHour', '自动唤醒/小时上限'],
        ['maxHops', '最大 hop'],
      ]) {
        const number = Number(draft[key])
        if (!Number.isFinite(number) || number < 1) return `${label} 必须是大于等于 1 的数字`
      }
      return undefined
    }

    /** A token-styled listbox: native <select> popups cannot follow a skin. */
    function RelaySelect({ value, options, onChange, ariaLabel, disabled = false }) {
      const [open, setOpen] = useState(false)
      const [hovered, setHovered] = useState(-1)
      const rootRef = useRef(null)
      const buttonRef = useRef(null)
      const optionRefs = useRef([])
      const selectedIndex = options.findIndex((option) => option.value === value)
      const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined

      useEffect(() => {
        if (!open) return undefined
        const onPointerDown = (event) => {
          if (rootRef.current !== null && !rootRef.current.contains(event.target)) setOpen(false)
        }
        document.addEventListener('mousedown', onPointerDown)
        return () => document.removeEventListener('mousedown', onPointerDown)
      }, [open])

      useEffect(() => {
        if (!open) return
        const target = optionRefs.current[selectedIndex >= 0 ? selectedIndex : 0]
        if (target !== undefined) target.focus()
      }, [open, selectedIndex])

      const choose = (option) => {
        if (option.disabled === true) return
        onChange(option.value)
        setOpen(false)
        if (buttonRef.current !== null) buttonRef.current.focus()
      }

      return h(
        'div',
        { ref: rootRef, style: { position: 'relative', width: '100%' } },
        h(
          'button',
          {
            ref: buttonRef,
            type: 'button',
            disabled,
            'aria-haspopup': 'listbox',
            'aria-expanded': open,
            'aria-label': ariaLabel,
            onClick: () => setOpen((current) => !current),
            onKeyDown: (event) => {
              if (open && event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                setOpen(false)
                return
              }
              if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                setOpen(true)
              }
            },
            style: {
              ...inputStyle,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              cursor: disabled ? 'not-allowed' : 'pointer',
              opacity: disabled ? 0.5 : 1,
              background: 'var(--dsw-alias-bg-layer-1, transparent)',
              textAlign: 'left',
            },
          },
          h(
            'span',
            {
              style: {
                flex: 1,
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                color:
                  selected === undefined
                    ? 'var(--dsw-alias-label-secondary, #667085)'
                    : 'var(--dsw-alias-label-primary, inherit)',
              },
            },
            selected === undefined ? '' : selected.label,
          ),
          h('span', { 'aria-hidden': true, style: { color: 'var(--dsw-alias-label-secondary, #667085)' } }, '▾'),
        ),
        open
          ? h(
              'div',
              {
                role: 'listbox',
                'aria-label': ariaLabel,
                style: {
                  position: 'absolute',
                  top: 'calc(100% + 4px)',
                  left: 0,
                  right: 0,
                  zIndex: 20,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                  padding: 4,
                  border: '1px solid var(--dsw-alias-border-l1, #e4e7ec)',
                  borderRadius: 'var(--dsw-radius-md, 8px)',
                  background: 'var(--dsw-alias-bg-overlay, #fff)',
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.16)',
                },
              },
              ...options.map((option, index) =>
                h(
                  'button',
                  {
                    key: option.value || `empty-${index}`,
                    ref: (element) => {
                      optionRefs.current[index] = element
                    },
                    type: 'button',
                    role: 'option',
                    'aria-selected': option.value === value,
                    disabled: option.disabled === true,
                    onMouseEnter: () => setHovered(index),
                    onMouseLeave: () => setHovered(-1),
                    onClick: () => choose(option),
                    onKeyDown: (event) => {
                      if (event.key === 'ArrowDown') {
                        event.preventDefault()
                        optionRefs.current[(index + 1) % options.length]?.focus()
                      } else if (event.key === 'ArrowUp') {
                        event.preventDefault()
                        optionRefs.current[(index - 1 + options.length) % options.length]?.focus()
                      } else if (event.key === 'Escape') {
                        event.preventDefault()
                        event.stopPropagation()
                        setOpen(false)
                        buttonRef.current?.focus()
                      } else if (event.key === 'Tab') {
                        setOpen(false)
                      }
                    },
                    style: {
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      width: '100%',
                      border: 'none',
                      borderRadius: 'var(--dsw-radius-sm, 6px)',
                      padding: '6px 8px',
                      background:
                        option.value === value || hovered === index
                          ? 'var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.06))'
                          : 'transparent',
                      color: 'var(--dsw-alias-label-primary, inherit)',
                      fontFamily: 'inherit',
                      fontSize: 13,
                      lineHeight: '20px',
                      textAlign: 'left',
                      cursor: option.disabled === true ? 'not-allowed' : 'pointer',
                      opacity: option.disabled === true ? 0.45 : 1,
                    },
                  },
                  h('span', { 'aria-hidden': true, style: { width: 14, flex: 'none' } }, option.value === value ? '✓' : ''),
                  h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, option.label),
                ),
              ),
            )
          : null,
      )
    }

    /** A DSH-token button; native <button> chrome looks foreign beside primitives. */
    function RelayButton({ children, variant = 'secondary', disabled = false, onClick }) {
      const [hovered, setHovered] = useState(false)
      const primary = variant === 'primary'
      const ghost = variant === 'ghost'
      return h(
        'button',
        {
          type: 'button',
          disabled,
          onClick,
          onMouseEnter: () => setHovered(true),
          onMouseLeave: () => setHovered(false),
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            width: 'fit-content',
            justifySelf: 'start',
            boxSizing: 'border-box',
            minHeight: 28,
            padding: '4px 10px',
            borderRadius: 'var(--dsw-radius-md, 8px)',
            border: ghost || primary ? '1px solid transparent' : '1px solid var(--dsw-alias-border-l2, #d0d5dd)',
            background: disabled
              ? primary
                ? 'var(--dsw-alias-bg-layer-2, #eef0f3)'
                : 'transparent'
              : primary
                ? 'var(--dsw-alias-brand-primary, #2563eb)'
                : hovered
                  ? 'var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.06))'
                  : 'transparent',
            color: disabled
              ? 'var(--dsw-alias-label-secondary, #98a2b3)'
              : primary
                ? '#fff'
                : ghost
                  ? 'var(--dsw-alias-label-secondary, #667085)'
                  : 'var(--dsw-alias-label-primary, inherit)',
            opacity: disabled ? 0.55 : primary && hovered ? 0.9 : 1,
            cursor: disabled ? 'not-allowed' : 'pointer',
            fontFamily: 'inherit',
            fontSize: 13,
            fontWeight: 'normal',
            lineHeight: '20px',
            textAlign: 'center',
            appearance: 'none',
            WebkitAppearance: 'none',
          },
        },
        children,
      )
    }

    function PairsPage({ view, form, useSessions, useWorkspaces }) {
      const snapshot = form?.state
      const [draft, setDraft] = useState(() => snapshotDraft(snapshot))
      const [dirty, setDirty] = useState(false)
      const [baseRevision, setBaseRevision] = useState(snapshot?.revision)
      const [status, setStatus] = useState('')
      const [saving, setSaving] = useState(false)
      const sessionsById = useSessions((state) => state.byId)
      const workspaces = useWorkspaces((state) => state)

      useEffect(() => {
        if (dirty) return
        setDraft(snapshotDraft(snapshot))
        setBaseRevision(snapshot?.revision)
      }, [snapshot?.value, snapshot?.revision, dirty])

      if (view === 'summary') {
        return h('span', null, `${normalizePairs(snapshot?.value?.pairs).length} 对会话`)
      }
      if (form === undefined || snapshot === undefined) {
        return h(
          'div',
          { style: { padding: 12, fontSize: 13, color: 'var(--dsw-alias-label-secondary, #667085)' } },
          '没有可用的配置表单（plugins.row.config 页面应由插件管理器传入 form）。',
        )
      }

      const writable = snapshot.writable !== false
      const sessionOptions = Object.values(sessionsById ?? {})
        .filter((session) => session.origin !== 'subagent' && session.blank !== true)
        .sort((left, right) => (right.updatedAt ?? 0) - (left.updatedAt ?? 0))
        .slice(0, 80)

      const touch = (patch) => {
        setDirty(true)
        setStatus('')
        setDraft((current) => ({ ...current, ...patch }))
      }
      const editPair = (index, field, value) => {
        setDirty(true)
        setStatus('')
        setDraft((current) => ({
          ...current,
          pairs: current.pairs.map((pair, i) => (i === index ? { ...pair, [field]: value } : pair)),
        }))
      }
      const addPair = () => {
        setDirty(true)
        setStatus('')
        setDraft((current) => ({ ...current, pairs: [...current.pairs, emptyPair()] }))
      }
      const removePair = (index) => {
        setDirty(true)
        setStatus('')
        setDraft((current) => ({ ...current, pairs: current.pairs.filter((_, i) => i !== index) }))
      }
      const reset = () => {
        setDraft(snapshotDraft(snapshot))
        setBaseRevision(snapshot?.revision)
        setDirty(false)
        setStatus('')
      }
      const save = async () => {
        if (snapshot.revision !== baseRevision) {
          setStatus('配置已被其他处更新，请先点“重置”载入最新内容后再保存。')
          return
        }
        const cleaned = draft.pairs.map((pair) => ({
          ...pair,
          pairId: pair.pairId || newPairId(),
          name: pair.name.trim(),
          project: pair.project.trim(),
          developerSessionId: pair.developerSessionId.trim(),
          reviewerSessionId: pair.reviewerSessionId.trim(),
          enabled: pair.enabled !== false,
        }))
        const issue = validateDraft(cleaned, workspaces?.items) ?? validateNumbers(draft)
        if (issue !== undefined) {
          setStatus(issue)
          return
        }
        const payload = {
          pairs: cleaned.filter((pair) => pair.developerSessionId.length > 0),
          budgetEnabled: draft.budgetEnabled === true,
          maxPerHour: Number(draft.maxPerHour),
          maxTextLength: Number(draft.maxTextLength),
          autoWake: draft.autoWake !== false,
          maxAutoWakePerHour: Number(draft.maxAutoWakePerHour),
          maxHops: Number(draft.maxHops),
        }
        setSaving(true)
        setStatus('保存中…')
        try {
          const operations = Object.entries(payload).map(([key, value]) => ({
            op: 'set',
            path: [key],
            value,
          }))
          const ok = await form.mutate(operations, snapshot.revision)
          if (ok) {
            setDirty(false)
            setStatus('已保存')
          } else {
            setStatus('保存失败：配置被拒绝或已被更新，请刷新后重试')
          }
        } catch (error) {
          setStatus(`保存失败：${String(error?.message ?? error)}`)
        } finally {
          setSaving(false)
        }
      }

      const workspaceOfSession = (sessionId) =>
        workspaces?.items?.find((workspace) => workspace.sessionIds.includes(sessionId))
      const sessionSelect = (index, field) => {
        const pair = draft.pairs[index] ?? {}
        const anchor = field === 'reviewerSessionId' ? pair.developerSessionId : pair.reviewerSessionId
        const anchorWorkspace = anchor ? workspaceOfSession(anchor) : undefined
        const options = anchorWorkspace
          ? sessionOptions.filter((session) => anchorWorkspace.sessionIds.includes(session.sessionId))
          : sessionOptions
        return h(RelaySelect, {
          value: '',
          ariaLabel: field === 'developerSessionId' ? '开发会话' : '评审会话',
          onChange: (value) => {
            if (value.length > 0) editPair(index, field, value)
          },
          options: [
            { value: '', label: '从会话列表选择…' },
            ...options.map((session) => ({
              value: session.sessionId,
              label: `${session.sessionId} · ${session.cwd ?? '(无 cwd)'} · ${session.running ? '运行中' : '空闲'}`,
            })),
          ],
        })
      }

      return h(
        'div',
        { style: { display: 'grid', gap: 12, maxWidth: 900 } },
        h(
          'div',
          { style: { fontSize: 13, color: 'var(--dsw-alias-label-secondary, #667085)' } },
          '每一对把两个独立会话配成“开发 ↔ 评审”。在目标会话里调用 ',
          h('code', null, 'session_whoami'),
          ' 可以读到它的会话 ID；也可以从下面的会话列表选择。保存后立即生效。',
        ),
        draft.pairs.length === 0
          ? h(
              'div',
              { style: { fontSize: 13, color: 'var(--dsw-alias-label-secondary, #667085)' } },
              '还没有配对。点“添加一对”开始。',
            )
          : null,
        draft.pairs.map((pair, index) =>
          h(
            'div',
            { key: index, style: { ...cardStyle, display: 'grid', gap: 10 } },
            h(
              'div',
              { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
              h('strong', { style: { fontSize: 13 } }, `第 ${index + 1} 对`),
              h(
                'label',
                { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 } },
                h('input', {
                  type: 'checkbox',
                  checked: pair.enabled !== false,
                  onChange: (event) => editPair(index, 'enabled', event.target.checked),
                }),
                '启用',
              ),
            ),
            h(
              'div',
              { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 } },
              h(
                'label',
                null,
                h('span', { style: labelStyle }, '名称（可选）'),
                h('input', {
                  style: inputStyle,
                  value: pair.name,
                  placeholder: '例如 Trade-T00',
                  onChange: (event) => editPair(index, 'name', event.target.value),
                }),
              ),
              h(
                'label',
                null,
                h('span', { style: labelStyle }, '项目/目录（可选）'),
                h('input', {
                  style: inputStyle,
                  value: pair.project,
                  placeholder: '例如 Trade',
                  onChange: (event) => editPair(index, 'project', event.target.value),
                }),
              ),
            ),
            h(
              'label',
              null,
              h('span', { style: labelStyle }, '开发会话 ID'),
              h('input', {
                style: inputStyle,
                value: pair.developerSessionId,
                placeholder: 'session-…',
                onChange: (event) => editPair(index, 'developerSessionId', event.target.value),
              }),
              sessionSelect(index, 'developerSessionId', pair.developerSessionId),
            ),
            h(
              'label',
              null,
              h('span', { style: labelStyle }, '评审会话 ID'),
              h('input', {
                style: inputStyle,
                value: pair.reviewerSessionId,
                placeholder: 'session-…',
                onChange: (event) => editPair(index, 'reviewerSessionId', event.target.value),
              }),
              sessionSelect(index, 'reviewerSessionId', pair.reviewerSessionId),
            ),
            h(
              'div',
              { style: { display: 'flex', justifyContent: 'flex-end' } },
              h(
                'button',
                { type: 'button', style: { ...buttonStyle, color: '#b42318' }, onClick: () => removePair(index) },
                '删除这一对',
              ),
            ),
          ),
        ),
        h(
          'div',
          { style: { ...cardStyle, display: 'grid', gap: 8 } },
          h('strong', { style: { fontSize: 13 } }, '发送设置'),
          h(
            'label',
            { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 } },
            h('input', {
              type: 'checkbox',
              checked: draft.autoWake !== false,
              onChange: (event) => touch({ autoWake: event.target.checked }),
            }),
            '默认允许自动唤醒（autoWake）',
          ),
          h(
            'label',
            { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 } },
            h('input', {
              type: 'checkbox',
              checked: draft.budgetEnabled === true,
              onChange: (event) => touch({ budgetEnabled: event.target.checked }),
            }),
            '启用预算上限（默认关闭；关闭时消息与唤醒不设上限）',
          ),
          h(
            'div',
            { style: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 10 } },
            h(
              'label',
              null,
              h('span', { style: labelStyle }, '单条最大长度 maxTextLength'),
              h('input', {
                style: inputStyle,
                type: 'number',
                min: 1,
                value: draft.maxTextLength,
                onChange: (event) => touch({ maxTextLength: event.target.value }),
              }),
            ),
            h(
              'label',
              null,
              h('span', { style: labelStyle }, '最大 hop maxHops'),
              h('input', {
                style: inputStyle,
                type: 'number',
                min: 1,
                value: draft.maxHops,
                onChange: (event) => touch({ maxHops: event.target.value }),
              }),
            ),
            h(
              'label',
              { style: { opacity: draft.budgetEnabled ? 1 : 0.45 } },
              h('span', { style: labelStyle }, '消息/小时 maxPerHour'),
              h('input', {
                style: inputStyle,
                type: 'number',
                min: 1,
                disabled: !draft.budgetEnabled,
                value: draft.maxPerHour,
                onChange: (event) => touch({ maxPerHour: event.target.value }),
              }),
            ),
            h(
              'label',
              { style: { opacity: draft.budgetEnabled ? 1 : 0.45 } },
              h('span', { style: labelStyle }, '唤醒/小时 maxAutoWakePerHour'),
              h('input', {
                style: inputStyle,
                type: 'number',
                min: 1,
                disabled: !draft.budgetEnabled,
                value: draft.maxAutoWakePerHour,
                onChange: (event) => touch({ maxAutoWakePerHour: event.target.value }),
              }),
            ),
          ),
        ),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
          h('button', { type: 'button', style: buttonStyle, onClick: addPair }, '添加一对'),
          h(
            'button',
            {
              type: 'button',
              style: {
                ...buttonStyle,
                borderColor: 'var(--dsw-alias-brand-primary, #2563eb)',
                color: 'var(--dsw-alias-brand-primary, #2563eb)',
                opacity: writable && !saving ? 1 : 0.5,
                cursor: writable && !saving ? 'pointer' : 'not-allowed',
              },
              disabled: !writable || saving,
              onClick: save,
            },
            '保存',
          ),
          h(
            'button',
            { type: 'button', style: buttonStyle, disabled: !dirty || saving, onClick: reset },
            '还原',
          ),
          dirty
            ? h('span', { style: { fontSize: 13, color: 'var(--dsw-alias-label-secondary, #667085)' } }, '有未保存的修改')
            : null,
          status.length > 0
            ? h('span', { style: { fontSize: 13, color: 'var(--dsw-alias-label-secondary, #667085)' } }, status)
            : null,
        ),
      )
    }

    /** Subscribe to the config mirror and return the session-relay namespace value. */
    function useRelayConfigView(ctx) {
      const [view, setView] = useState(() => ctx.configForms.describe().getSnapshot().view)
      useEffect(() => {
        const mirror = ctx.configForms.describe()
        const read = () => setView(mirror.getSnapshot().view)
        read()
        const unsubscribe = mirror.subscribe(read)
        Promise.resolve(mirror.ensure?.()).then(read, () => {})
        return unsubscribe
      }, [ctx])
      const row = view?.namespaces?.find(
        (item) => typeof item?.ns === 'string' && item.ns.includes('session-relay'),
      )
      return row
    }

    function RelayHeaderBadge({ sessionId, useSessions, ctx }) {
      const configRow = useRelayConfigView(ctx)
      const pairs = normalizePairs(configRow?.value?.pairs)
      const match = pairs.find(
        (pair) =>
          pair.enabled &&
          (pair.developerSessionId === sessionId || pair.reviewerSessionId === sessionId),
      )
      const role = match === undefined ? undefined : match.developerSessionId === sessionId ? 'developer' : 'reviewer'
      const peerId =
        match === undefined
          ? undefined
          : role === 'developer'
            ? match.reviewerSessionId
            : match.developerSessionId
      const peer = useSessions((state) => (peerId === undefined ? undefined : state.byId[peerId]))

      if (match === undefined || peerId === undefined) return null
      const online = peer?.agentAvailable === true
      return h(
        'div',
        {
          title: `会话中继：${match.name} · 你是${role === 'developer' ? '开发' : '评审'} · 对端 ${peerId}（点击复制）`,
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 24,
            padding: '0 8px',
            borderRadius: 999,
            border: '1px solid var(--dsw-alias-border-l1, #d0d5dd)',
            fontSize: 12,
            color: 'var(--dsw-alias-label-secondary, #667085)',
            cursor: 'pointer',
            userSelect: 'none',
          },
          onClick: () => {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
              navigator.clipboard.writeText(peerId).catch(() => {})
            }
          },
        },
        h('span', null, '中继'),
        h('span', null, `${match.name}`),
        h('span', { style: { color: online ? '#12b76a' : '#98a2b3' } }, online ? '● 在线' : '○ 离线'),
      )
    }

    /**
     * Adapter that exposes the configForms ConfigForm through the same
     * { state, mutate } shape the row.config page receives from the owner.
     * plugins.bundle.config has no single owner-supplied form.
     */
    function useRelayFormAdapter(ctx) {
      const [form, setForm] = useState(undefined)
      const [state, setState] = useState(undefined)
      useEffect(() => {
        const mirror = ctx.configForms.describe()
        let stopForm = () => {}
        const pick = () => {
          const view = mirror.getSnapshot().view
          const row = view?.namespaces?.find(
            (item) => typeof item?.ns === 'string' && item.ns.includes('session-relay'),
          )
          if (row === undefined) {
            stopForm()
            stopForm = () => {}
            setForm(undefined)
            setState(undefined)
            return
          }
          const found = ctx.configForms.get(row.ns)
          setForm(found)
          setState(found.getSnapshot())
          stopForm()
          stopForm = found.subscribe(() => setState(found.getSnapshot()))
        }
        const stopMirror = mirror.subscribe(pick)
        pick()
        Promise.resolve(mirror.ensure?.()).then(pick, () => {})
        return () => {
          stopMirror()
          stopForm()
        }
      }, [ctx])
      if (form === undefined || state === undefined) return undefined
      return {
        state,
        mutate: (operations, expectedRevision) => form.mutate(operations, expectedRevision),
      }
    }

    function BundleConfigPage(props) {
      const form = useRelayFormAdapter(props.ctx)
      if (form === undefined) {
        return h(
          'div',
          { style: { padding: 12, fontSize: 13, color: 'var(--dsw-alias-label-secondary, #667085)' } },
          '正在加载会话中继配置…',
        )
      }
      return h(PairsPage, { ...props, view: 'page', form })
    }

    // Module-local store shared by the row menu item and the always-mounted
    // shell.overlay dialog (the menu item unmounts when the menu closes).
    let pairingDialog = undefined
    const pairingDialogListeners = new Set()

    function setPairingDialog(next) {
      pairingDialog = next
      for (const listener of pairingDialogListeners) listener(next)
    }
    function closePairingDialog() {
      setPairingDialog(undefined)
    }
    function usePairingDialog() {
      const [dialog, setDialog] = useState(pairingDialog)
      useEffect(() => {
        const listener = (next) => setDialog(next)
        pairingDialogListeners.add(listener)
        setDialog(pairingDialog)
        return () => pairingDialogListeners.delete(listener)
      }, [])
      return dialog
    }

    function SessionRelayMenuItem({ sessionId, displayTitle, useMenuOpenState }) {
      const [, setMenuOpen] = useMenuOpenState()
      const [hovered, setHovered] = useState(false)
      return h(
        'button',
        {
          type: 'button',
          role: 'menuitem',
          // The menu's built-in rows use the primitives' MenuRow styles. Match
          // their rhythm/colour tokens so the entry looks native in both the
          // stock theme and the Claude-style skin.
          style: {
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            width: '100%',
            minHeight: 'var(--dsh-menu-row-height, 34px)',
            boxSizing: 'border-box',
            padding: '6px 8px',
            margin: 0,
            border: 'none',
            borderRadius: 'var(--dsw-radius-md, 6px)',
            background: hovered ? 'var(--dsw-alias-interactive-bg-hover, transparent)' : 'transparent',
            cursor: 'pointer',
            color: 'var(--dsw-alias-label-primary, inherit)',
            fontFamily: 'inherit',
            fontSize: 13,
            fontWeight: 'normal',
            lineHeight: '20px',
            textAlign: 'left',
            appearance: 'none',
            WebkitAppearance: 'none',
          },
          onMouseEnter: () => setHovered(true),
          onMouseLeave: () => setHovered(false),
          onClick: () => {
            setMenuOpen(false)
            setPairingDialog({ sessionId, displayTitle })
          },
        },
        h(
          'span',
          {
            'aria-hidden': true,
            style: {
              display: 'inline-flex',
              flex: 'none',
              width: 14,
              height: 14,
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--dsw-alias-menu-icon, currentColor)',
            },
          },
          h(
            'svg',
            {
              width: 14,
              height: 14,
              viewBox: '0 0 16 16',
              fill: 'none',
              strokeWidth: 1,
              'aria-hidden': true,
            },
            h('path', {
              vectorEffect: 'non-scaling-stroke',
              d: 'M6.59961 9.40051C6.82779 9.6334 7.10015 9.81842 7.40074 9.94472C7.70132 10.071 8.02409 10.1361 8.35013 10.1361C8.67618 10.1361 8.99894 10.071 9.29953 9.94472C9.60011 9.81842 9.87247 9.6334 10.1007 9.40051L12.9015 6.59967C13.3658 6.13541 13.6266 5.50572 13.6266 4.84915C13.6266 4.19258 13.3658 3.56289 12.9015 3.09863C12.4372 2.63436 11.8075 2.37354 11.151 2.37354C10.4944 2.37354 9.86472 2.63436 9.40045 3.09863L9.05034 3.44873',
              stroke: 'currentColor',
            }),
            h('path', {
              vectorEffect: 'non-scaling-stroke',
              d: 'M9.40051 6.59959C9.17233 6.3667 8.89997 6.18169 8.59939 6.05538C8.2988 5.92907 7.97603 5.86401 7.64999 5.86401C7.32395 5.86401 7.00118 5.92907 6.70059 6.05538C6.40001 6.18169 6.12765 6.3667 5.89946 6.59959L3.09863 9.40043C2.63436 9.8647 2.37354 10.4944 2.37354 11.151C2.37354 11.8075 2.63436 12.4372 3.09863 12.9015C3.56289 13.3657 4.19258 13.6266 4.84915 13.6266C5.50572 13.6266 6.13541 13.3657 6.59967 12.9015L6.94978 12.5514',
              stroke: 'currentColor',
            }),
          ),
        ),
        h(
          'span',
          {
            style: {
              flex: 1,
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            },
          },
          '会话中继…',
        ),
      )
    }

    function PairingDialog({ ctx, useSessions, useWorkspaces }) {
      const dialog = usePairingDialog()
      const sessionsById = useSessions((state) => state.byId)
      const workspaces = useWorkspaces((state) => state)
      const configRow = useRelayConfigView(ctx)
      const [candidate, setCandidate] = useState('')
      const [role, setRole] = useState('developer')
      const [message, setMessage] = useState('')
      const [busy, setBusy] = useState(false)

      useEffect(() => {
        setCandidate('')
        setRole('developer')
        setMessage('')
        setBusy(false)
      }, [dialog?.sessionId])

      useEffect(() => {
        if (dialog === undefined) return undefined
        const onKey = (event) => {
          if (event.key === 'Escape' && !event.defaultPrevented) closePairingDialog()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [dialog])

      if (dialog === undefined) return null

      const workspace = workspaces?.items?.find((item) => item.sessionIds.includes(dialog.sessionId))
      const archived = new Set(workspaces?.archivedSessionIds ?? [])
      const candidates =
        workspace === undefined
          ? []
          : workspace.sessionIds.filter(
              (id) =>
                id !== dialog.sessionId &&
                !archived.has(id) &&
                sessionsById[id]?.origin !== 'subagent' &&
                sessionsById[id]?.blank !== true,
            )
      const pairs = normalizePairs(configRow?.value?.pairs)
      const mine = pairs.filter(
        (pair) =>
          pair.developerSessionId === dialog.sessionId || pair.reviewerSessionId === dialog.sessionId,
      )

      const commitPairs = async (update) => {
        if (configRow?.ns === undefined) {
          setMessage('配置尚未加载，请稍后重试')
          return false
        }
        setBusy(true)
        try {
          const form = ctx.configForms.get(configRow.ns)
          const snapshot = form.getSnapshot()
          // Use one snapshot for both the base list and its revision. Using a
          // render-time list with a fresh revision would silently erase edits
          // made elsewhere.
          const nextPairs = update(assignMissingPairIds(normalizePairs(snapshot.value?.pairs)))
          const ok = await form.mutate(
            [{ op: 'set', path: ['pairs'], value: nextPairs }],
            snapshot.revision,
          )
          if (!ok) {
            setMessage('保存失败：配置被拒绝或已被更新，请重试')
            return false
          }
          setMessage('已保存')
          return true
        } catch (error) {
          setMessage(String(error?.message ?? error))
          return false
        } finally {
          setBusy(false)
        }
      }

      const addPair = async () => {
        if (candidate.length === 0) {
          setMessage('请选择一个同工作区的会话')
          return
        }
        const developerSessionId = role === 'developer' ? dialog.sessionId : candidate
        const reviewerSessionId = role === 'developer' ? candidate : dialog.sessionId
        const newPair = {
            pairId: newPairId(),
            name: `${workspace?.title ?? '工作区'} · ${candidate.slice(-8)}`,
            project: workspace?.title ?? '',
            developerSessionId,
            reviewerSessionId,
            enabled: true,
          }
        const ok = await commitPairs((currentPairs) => {
          const duplicate = currentPairs.find(
            (pair) =>
              (pair.developerSessionId === developerSessionId &&
                pair.reviewerSessionId === reviewerSessionId) ||
              (pair.developerSessionId === reviewerSessionId &&
                pair.reviewerSessionId === developerSessionId),
          )
          if (duplicate !== undefined) {
            throw new Error('这两个会话已经配过对了，可在上方解除后重设。')
          }
          return [...currentPairs, newPair]
        })
        if (ok) setMessage('已添加配对，关闭后生效。')
      }

      const removePair = async (pair) => {
        const ok = await commitPairs((currentPairs) =>
          currentPairs.filter((item) =>
            pair.pairId ? item.pairId !== pair.pairId : !(
              item.developerSessionId === pair.developerSessionId &&
              item.reviewerSessionId === pair.reviewerSessionId
            ),
          ),
        )
        if (ok) setMessage('已解除配对；该配对的旧 thread 也不再接受回复。')
      }

      const overlayStyle = {
        position: 'fixed',
        inset: 0,
        zIndex: 20000,
        pointerEvents: 'auto',
        background: 'rgba(0, 0, 0, 0.35)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }
      const cardStyle = {
        width: 620,
        maxWidth: '92vw',
        maxHeight: '85vh',
        overflow: 'auto',
        border: '1px solid var(--dsw-alias-border-l1, #d0d5dd)',
        borderRadius: 'var(--dsw-radius-lg, 12px)',
        padding: 16,
        background: 'var(--dsw-alias-bg-layer-1, #fff)',
        color: 'var(--dsw-alias-label-primary, #111)',
        boxShadow: 'var(--dsw-elevation-prominent, 0 10px 30px rgba(0, 0, 0, 0.25))',
        display: 'grid',
        gap: 12,
      }

      return h(
        'div',
        { style: overlayStyle, onClick: closePairingDialog },
        h(
          'div',
          { style: cardStyle, onClick: (event) => event.stopPropagation() },
          h('strong', { style: { fontSize: 16 } }, '会话中继'),
          workspace === undefined
            ? h(
                'div',
                { style: { fontSize: 13 } },
                '这个会话不属于任何工作区，无法设置会话中继配对。',
              )
            : h(
                'div',
                { style: { display: 'grid', gap: 10 } },
                h(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      alignItems: 'baseline',
                      justifyContent: 'flex-start',
                      columnGap: 12,
                      rowGap: 2,
                      flexWrap: 'wrap',
                      fontSize: 13,
                    },
                  },
                  h('span', null, `当前工作区：${workspace.title}（只允许在本工作区内配对）`),
                  mine.length === 0
                    ? h(
                        'span',
                        { style: { color: 'var(--dsw-alias-label-secondary, #667085)' } },
                        '这个会话还没有配对。',
                      )
                    : null,
                ),
                mine.length === 0
                  ? null
                  : h(
                      'div',
                      { style: { display: 'grid', gap: 6 } },
                      ...mine.map((pair) => {
                        const isDeveloper = pair.developerSessionId === dialog.sessionId
                        const peerId = isDeveloper
                          ? pair.reviewerSessionId
                          : pair.developerSessionId
                        return h(
                          'div',
                          {
                            key: `${pair.developerSessionId}->${pair.reviewerSessionId}`,
                            style: {
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              border: '1px solid var(--dsw-alias-border-l1, #d0d5dd)',
                              borderRadius: 8,
                              padding: '6px 8px',
                              fontSize: 13,
                            },
                          },
                          h(
                            'span',
                            null,
                            `${pair.name}：你是${isDeveloper ? '开发' : '评审'} → ${peerId}`,
                          ),
                          h(
                            RelayButton,
                            {
                              variant: 'secondary',
                              disabled: busy,
                              onClick: () => removePair(pair),
                            },
                            '解除这一对',
                          ),
                        )
                      }),
                    ),
                h(
                  'div',
                  { style: { display: 'grid', gap: 6, marginTop: 4 } },
                  h('strong', { style: { fontSize: 13 } }, '添加一对'),
                  h(RelaySelect, {
                    value: candidate,
                    ariaLabel: '同工作区的对端会话',
                    onChange: setCandidate,
                    options: [
                      { value: '', label: '选择同工作区的另一个会话…' },
                      ...candidates.map((id) => ({
                        value: id,
                        label: `${id} · ${sessionsById[id]?.cwd ?? '(无 cwd)'} · ${sessionsById[id]?.running ? '运行中' : '空闲'}`,
                      })),
                    ],
                  }),
                  h(RelaySelect, {
                    value: role,
                    ariaLabel: '本会话在配对中的角色',
                    onChange: setRole,
                    options: [
                      { value: 'developer', label: '本会话是开发，对方是评审' },
                      { value: 'reviewer', label: '本会话是评审，对方是开发' },
                    ],
                  }),
                  h(
                    RelayButton,
                    {
                      variant: 'primary',
                      disabled: busy || candidate.length === 0,
                      onClick: addPair,
                    },
                    '添加配对',
                  ),
                ),
              ),
          message.length > 0
            ? h('div', { style: { fontSize: 13, color: 'var(--dsw-alias-label-secondary, #667085)' } }, message)
            : null,
          h(
            'div',
            { style: { display: 'flex', justifyContent: 'flex-end' } },
            h(RelayButton, { variant: 'ghost', onClick: closePairingDialog }, '关闭'),
          ),
        ),
      )
    }

    return {
      inject: ['slots', 'configForms'],
      apply(ctx) {
        // Bundle detail page: make the same editor visible right after opening
        // dsh-session-relay, without having to find the row's configure control.
        ctx.slots.inject('plugins.bundle.config', () =>
          ctx.slots.register(
            {
              name: 'plugins.bundle.config',
              key: 'dsh-session-relay',
            },
            (props) => h(BundleConfigPage, { ...props, ctx }),
          ),
        )
        ctx.slots.inject('plugins.row.config', () =>
          ctx.slots.register(
            {
              name: 'plugins.row.config',
              key: 'dsh-session-relay#session-relay',
            },
            (props) => h(PairsPage, props),
          ),
        )
        ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register(
            {
              name: 'conversation.session.header.utilities',
              id: 'session-relay-status',
              order: 30,
            },
            (props) => h(RelayHeaderBadge, { ...props, ctx }),
          ),
        )
        ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
          ctx.slots.register(
            {
              name: 'sidebar.workspaces.session.menu.item',
              id: 'session-relay-menu',
              order: 50,
            },
            (props) => h(SessionRelayMenuItem, { ...props, ctx }),
          ),
        )
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            {
              name: 'shell.overlay',
              id: 'session-relay-pairing-dialog',
              order: 50,
            },
            (props) => h(PairingDialog, { ...props, ctx }),
          ),
        )
      },
    }
  },
})

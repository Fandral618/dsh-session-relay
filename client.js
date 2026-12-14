/**
 * session-relay 的浏览器侧：插件行配置页（plugins.row.config）。
 *
 * 页面使用插件管理器随 props 传入的 ConfigPageForm：
 *   form.state  : ConfigFormSnapshot
 *   form.mutate(ops, expectedRevision)
 * 不再通过 configForms 服务按名字猜命名空间，也不再注册已删除的
 * settings.plugins.tab 插槽。
 */
window.__ModuleLoader__.load({
  id: 'dsh-session-relay',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React

    const emptyPair = () => ({
      name: '',
      project: '',
      developerSessionId: '',
      reviewerSessionId: '',
      enabled: true,
    })

    const normalizePairs = (value) =>
      (Array.isArray(value) ? value : []).map((pair) => ({
        name: typeof pair?.name === 'string' ? pair.name : '',
        project: typeof pair?.project === 'string' ? pair.project : '',
        developerSessionId: typeof pair?.developerSessionId === 'string' ? pair.developerSessionId : '',
        reviewerSessionId: typeof pair?.reviewerSessionId === 'string' ? pair.reviewerSessionId : '',
        enabled: pair?.enabled !== false,
      }))

    const labelStyle = {
      display: 'block',
      fontSize: 12,
      color: 'var(--dsw-text-secondary, #667085)',
      marginBottom: 4,
    }
    const inputStyle = {
      width: '100%',
      boxSizing: 'border-box',
      padding: '6px 8px',
      borderRadius: 6,
      border: '1px solid var(--dsw-border-default, #d0d5dd)',
      background: 'var(--dsw-bg-input, transparent)',
      color: 'var(--dsw-text-primary, inherit)',
      font: 'inherit',
      fontSize: 13,
    }
    const cardStyle = {
      border: '1px solid var(--dsw-border-default, #d0d5dd)',
      borderRadius: 10,
      padding: 12,
      display: 'grid',
      gap: 10,
    }
    const buttonStyle = {
      padding: '5px 10px',
      borderRadius: 6,
      border: '1px solid var(--dsw-border-default, #d0d5dd)',
      background: 'transparent',
      color: 'var(--dsw-text-primary, inherit)',
      font: 'inherit',
      fontSize: 13,
      cursor: 'pointer',
    }

    function validateDraft(pairs) {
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
      }
      return undefined
    }

    function PairsPage({ view, form }) {
      const snapshot = form?.state
      const [draft, setDraft] = useState([])
      const [dirty, setDirty] = useState(false)
      const [status, setStatus] = useState('')
      const [saving, setSaving] = useState(false)

      useEffect(() => {
        if (dirty) return
        setDraft(normalizePairs(snapshot?.value?.pairs))
      }, [snapshot?.value, snapshot?.revision, dirty])

      if (view === 'summary') {
        return h('span', null, `${normalizePairs(snapshot?.value?.pairs).length} 对会话`)
      }

      if (form === undefined || snapshot === undefined) {
        return h(
          'div',
          { style: { padding: 12, fontSize: 13, color: 'var(--dsw-text-secondary, #667085)' } },
          '没有可用的配置表单（plugins.row.config 页面应由插件管理器传入 form）。',
        )
      }

      const writable = snapshot.writable !== false
      const pairs = draft

      const edit = (index, field, value) => {
        setDirty(true)
        setStatus('')
        setDraft((current) => current.map((pair, i) => (i === index ? { ...pair, [field]: value } : pair)))
      }
      const addPair = () => {
        setDirty(true)
        setStatus('')
        setDraft((current) => [...current, emptyPair()])
      }
      const removePair = (index) => {
        setDirty(true)
        setStatus('')
        setDraft((current) => current.filter((_, i) => i !== index))
      }
      const reset = () => {
        setDraft(normalizePairs(snapshot.value?.pairs))
        setDirty(false)
        setStatus('')
      }
      const save = async () => {
        const cleaned = pairs.map((pair) => ({
          name: pair.name.trim(),
          project: pair.project.trim(),
          developerSessionId: pair.developerSessionId.trim(),
          reviewerSessionId: pair.reviewerSessionId.trim(),
          enabled: pair.enabled !== false,
        }))
        const issue = validateDraft(cleaned)
        if (issue !== undefined) {
          setStatus(issue)
          return
        }
        const value = cleaned.filter((pair) => pair.developerSessionId.length > 0)
        setSaving(true)
        setStatus('保存中…')
        try {
          const ok = await form.mutate([{ op: 'set', path: ['pairs'], value }], snapshot.revision)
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

      return h(
        'div',
        { style: { display: 'grid', gap: 12, maxWidth: 900 } },
        h(
          'div',
          { style: { fontSize: 13, color: 'var(--dsw-text-secondary, #667085)' } },
          '每一对把两个独立会话配成“开发 ↔ 评审”。在目标会话里调用 ',
          h('code', null, 'session_whoami'),
          ' 可以读到它的会话 ID；保存后立即生效。',
        ),
        pairs.length === 0
          ? h(
              'div',
              { style: { fontSize: 13, color: 'var(--dsw-text-secondary, #667085)' } },
              '还没有配对。点“添加一对”开始。',
            )
          : null,
        pairs.map((pair, index) =>
          h(
            'div',
            { key: index, style: cardStyle },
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
                  onChange: (event) => edit(index, 'enabled', event.target.checked),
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
                  onChange: (event) => edit(index, 'name', event.target.value),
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
                  onChange: (event) => edit(index, 'project', event.target.value),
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
                onChange: (event) => edit(index, 'developerSessionId', event.target.value),
              }),
            ),
            h(
              'label',
              null,
              h('span', { style: labelStyle }, '评审会话 ID'),
              h('input', {
                style: inputStyle,
                value: pair.reviewerSessionId,
                placeholder: 'session-…',
                onChange: (event) => edit(index, 'reviewerSessionId', event.target.value),
              }),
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
          { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
          h('button', { type: 'button', style: buttonStyle, onClick: addPair }, '添加一对'),
          h(
            'button',
            {
              type: 'button',
              style: {
                ...buttonStyle,
                borderColor: 'var(--dsw-accent-default, #2563eb)',
                color: 'var(--dsw-accent-default, #2563eb)',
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
            ? h('span', { style: { fontSize: 13, color: 'var(--dsw-text-secondary, #667085)' } }, '有未保存的修改')
            : null,
          status.length > 0
            ? h('span', { style: { fontSize: 13, color: 'var(--dsw-text-secondary, #667085)' } }, status)
            : null,
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const Bound = (props) => h(PairsPage, props)
        ctx.slots.inject('plugins.row.config', () =>
          ctx.slots.register(
            {
              name: 'plugins.row.config',
              key: 'dsh-session-relay#session-relay',
            },
            Bound,
          ),
        )
      },
    }
  },
})

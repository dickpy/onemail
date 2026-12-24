import { confirmAction } from './PromptDialog'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronRight, FolderOpen, Plus, Sparkles, Trash2, X } from 'lucide-react'
import type { RuleMatch, Rule, RuleAction, RuleCondition, RuleResult } from '../../../shared/types'
import {
  booleanFields,
  manualRule,
  operators,
  ruleActions,
  ruleFields,
  ruleSchema,
  unverifiedSender
} from '../../../shared/ruleSchema'
import { redactCodes } from '../../../shared/mailTasks'
import { report } from '../mailActions'
import { useApp, visibleAccounts } from '../store'
import { formatFullDate } from '../utils'
import { PromptDialog } from './PromptDialog'

function localDraft(description: string): Pick<Rule, 'conditions' | 'actions'> | undefined {
  const conditions: RuleCondition[] = []
  const actions: RuleAction[] = []
  const addresses = description.match(/[\w.+-]+@[\w.-]+\.[a-z]+/gi)
  const sender = description.match(/(?:来自|发件人为?|from)\s*([^，,。\s]+?)(?:发来|的邮件|\s|$)/i)?.[1]
  if (addresses) conditions.push({ field: 'from', operator: 'oneOf', value: addresses.join(', ') })
  else if (sender) conditions.push({ field: 'from', operator: 'contains', value: sender })
  else if (/指定供应商|指定发件人|suppliers?|vendors?/i.test(description))
    conditions.push({ field: 'from', operator: 'oneOf', value: '' })
  const subject =
    description.match(/发票|收据|invoice|receipt|合同|contract/i)?.[0] ||
    description.match(/(?:主题包含|subject contains)\s*[“"]?([^，,。”"]+)/i)?.[1]
  if (subject) conditions.push({ field: 'subject', operator: 'contains', value: subject })
  const label = description.match(
    /(?:加|打上?|应用)(?:上)?\s*[“「"]?([^”」"，。,\s]{1,24}?)[”」"]?\s*标签|(?:标签|label)\s*[：:]?\s*[“「"]?([^“”「」"，。,\s并]+)/i
  )
  if (/保存|存到|存入|下载|归入|save|download/i.test(description) && /发票|invoice|receipt|收据/i.test(description)) {
    conditions.push({ field: 'hasAttachment', operator: 'isTrue', value: 'true' })
    actions.push({
      type: 'saveInvoice',
      groupByMonth: /按(?:开票)?月|按开票日期|by (?:invoice )?month/i.test(description)
    })
  }
  if (label) actions.push({ type: 'label', value: label[1] || label[2] })
  if (/已读|mark.*read/i.test(description)) actions.push({ type: 'markRead' })
  if (/星标|\bstar\b/i.test(description)) actions.push({ type: 'star' })
  if (/置顶|\bpin\b/i.test(description)) actions.push({ type: 'pin' })
  if (
    /归档|archive/i.test(description) &&
    (!actions.some((step) => step.type === 'saveInvoice') || /归档邮件|archive (?:the )?mail/i.test(description))
  )
    actions.push({ type: 'archive' })
  if (conditions.length && actions.length) return { conditions, actions }
}

const opKeys = {
  contains: 'matches',
  is: 'exact',
  oneOf: 'addressList',
  notContains: 'exclude',
  before: 'before',
  after: 'after',
  isTrue: 'checked'
}
const labelFields = ['date', 'unread', 'starred']
const emptyCondition: RuleCondition = { field: 'subject', operator: 'contains', value: '' }

export function RuleSettings() {
  const { t } = useTranslation()
  const state = useApp()
  const accounts = visibleAccounts(state)
  const [rules, setRules] = useState<Rule[]>([])
  const [draft, setDraft] = useState<Rule>()
  const [matches, setMatches] = useState<RuleMatch[]>()
  const selectable = (matches || []).filter((mail) => !mail.skip)
  const [selected, setSelected] = useState<string[]>([])
  const [history, setHistory] = useState<RuleResult[]>([])
  const [prompt, setPrompt] = useState(false)
  const [busy, setBusy] = useState(false)
  const [limit, setLimit] = useState(50)
  const previewRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (matches) previewRef.current?.scrollIntoView({ block: 'nearest' })
  }, [matches])
  useEffect(() => {
    void window.onemail.listRules().then(setRules).catch(report)
    const pending = localStorage.getItem('onemail.pendingRule')
    if (pending) {
      try {
        const seed = JSON.parse(pending) as { accountId?: string; from?: string; subject?: string; label?: string }
        localStorage.removeItem('onemail.pendingRule')
        setDraft({
          id: crypto.randomUUID(),
          name: seed.subject ? `${t('settings.rules.newRuleName')} · ${seed.subject.slice(0, 48)}` : t('settings.rules.newRuleName'),
          match: 'all',
          enabled: false,
          accountIds: seed.accountId ? [seed.accountId] : accounts.map(item => item.id),
          conditions: seed.from ? [{ field: 'from', operator: 'is', value: seed.from }] : [emptyCondition],
          actions: seed.label ? [{ type: 'label', value: seed.label }] : [{ type: 'category', value: 'Updates' }]
        })
      } catch { localStorage.removeItem('onemail.pendingRule') }
    }
  }, [])
  useEffect(() => {
    let active = true
    setHistory([])
    if (draft)
      void window.onemail
        .listRuleResults(draft.id)
        .then((items) => {
          if (active) setHistory(items)
        })
        .catch(report)
    return () => {
      active = false
    }
  }, [draft?.id])

  const actionName = (type: RuleAction['type']) =>
    t(type === 'saveInvoice' ? 'work.saveFiles' : `settings.rules.action.${type}`)
  const fieldName = (field: RuleCondition['field']) =>
    t(labelFields.includes(field) ? `work.${field}` : `settings.rules.field.${field}`)
  const summary = (rule: Rule) =>
    rule.actions.map((action) => [actionName(action.type), action.value].filter(Boolean).join(' ')).join(' → ')
  const edit = (rule?: Rule) => {
    setDraft(rule)
    setMatches(undefined)
    setSelected([])
    setLimit(50)
  }
  const create = (): Rule => ({
    id: crypto.randomUUID(),
    name: t('settings.rules.newRuleName'),
    match: 'all',
    enabled: false,
    accountIds: accounts.map((account) => account.id),
    conditions: [emptyCondition],
    actions: [{ type: 'label' }]
  })
  const execute = async (fn: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }
  const generate = async (description: string) => {
    const input = description.trim()
    if (!input) return
    const base = { ...create(), name: input.slice(0, 64) }
    const fallback = localDraft(input)
    let rule: Rule | undefined
    if (state.settings?.ai.channels.length && !fallback?.actions.some((action) => action.type === 'saveInvoice')) {
      try {
        const response = await window.onemail.ai({
          kind: 'ask',
          requestId: crypto.randomUUID(),
          instruction: `Convert this request to a mail rule as JSON with match (all or any), conditions [{field,operator,value}] and actions [{type,value}]. Fields: ${ruleFields.join(',')}. Operators: contains,is,notContains,before,after,isTrue. Boolean values are strings true or false. Actions: ${ruleActions.join(',')}. For invoice saving use saveInvoice with no path. Never add an unrequested action. Put moves last. Request: ${input}`
        })
        const json = JSON.parse(response.text.slice(response.text.indexOf('{'), response.text.lastIndexOf('}') + 1))
        const parsed = ruleSchema.safeParse({
          ...base,
          match: json.match,
          conditions: json.conditions,
          actions: json.actions.map((step: RuleAction) =>
            step.type === 'saveInvoice' ? { type: 'saveInvoice', value: 'pending' } : step
          )
        })
        if (parsed.success) {
          const actions = parsed.data.actions.map((step) => (step.type === 'saveInvoice' ? { type: step.type } : step))
          if (
            !fallback?.actions.some((item) => item.type === 'saveInvoice') ||
            actions.some((item) => item.type === 'saveInvoice')
          )
            rule = { ...parsed.data, actions }
        }
      } catch {
        /* An editable local draft is available for common requests. */
      }
    }
    if (!rule && !fallback) {
      state.toast('info', t('work.ruleUnclear'))
      return
    }
    edit(rule || { ...base, ...fallback })
    setPrompt(false)
  }
  const save = async (rule: Rule, close = true) => {
    await window.onemail.saveRule(rule)
    setRules(await window.onemail.listRules())
    if (close) edit()
  }
  const preview = async (rule: Rule) => {
    const rows = await window.onemail.previewRule(rule)
    setMatches(rows)
    setSelected([])
  }
  const confirmSteps = (rule: Rule, count: number) =>
    confirmAction(`${t('work.confirmRule', { count })}\n${summary(rule)}`)
  const apply = async (rule: Rule) => {
    if (!selected.length || !await confirmSteps(rule, selected.length)) return
    if (!rules.some((item) => item.id === rule.id && JSON.stringify(item.actions) === JSON.stringify(rule.actions)))
      await save({ ...rule, enabled: false }, false)
    const results = await window.onemail.applyRules(rule, selected)
    const failed = results.filter((run) => run.status === 'failed')
    setHistory(await window.onemail.listRuleResults(rule.id))
    await preview(rule)
    state.toast(
      failed.length ? 'error' : 'success',
      t('work.ruleOutcome', { count: results.length - failed.length, failed: failed.length })
    )
  }
  const changeCondition = (index: number, next: RuleCondition) =>
    draft && edit({ ...draft, conditions: draft.conditions.map((item, i) => (i === index ? next : item)) })
  const changeAction = (index: number, next: RuleAction) =>
    draft && edit({ ...draft, actions: draft.actions.map((item, i) => (i === index ? next : item)) })
  const valid = ruleSchema.safeParse(draft).success
  return (
    <div className="rule-settings">
      <h3>{t('settings.rules.title')}</h3>
      {!draft ? (
        <>
          <p className="settings-sub">{t('settings.rules.subtitle')}</p>
          <div className="rule-buttons">
            <button data-setting="rules.create" className="btn primary" onClick={() => edit(create())}>
              <Plus size={14} />
              {t('settings.rules.create')}
            </button>
            <button data-setting="rules.generate" className="btn" onClick={() => setPrompt(true)}>
              <Sparkles size={14} />
              {t('settings.rules.generate')}
            </button>
          </div>
          {rules.map((rule) => (
            <div className="rule-entry" key={rule.id}>
              <button className="rule-name" onClick={() => edit(rule)}>
                <b>{rule.name}</b>
                <span>{summary(rule)}</span>
              </button>
              {rule.enabled && !manualRule(rule) ? (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => void execute(() => save({ ...rule, enabled: false }))}
                >
                  {t('work.pause')}
                </button>
              ) : (
                <span className="faint">{t(manualRule(rule) ? 'work.manual' : 'work.paused')}</span>
              )}
              <button className="icon-button" title={t('work.edit')} onClick={() => edit(rule)}>
                <ChevronRight size={16} />
              </button>
              <button
                className="icon-button"
                title={t('settings.rules.action.delete')}
                disabled={busy}
                onClick={() =>
                  void execute(async () => {
                    if (!await confirmAction(t('work.deleteRule', { name: rule.name }))) return
                    await window.onemail.deleteRule(rule.id)
                    setRules(await window.onemail.listRules())
                  })
                }
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {prompt && (
            <PromptDialog
              title={t('settings.rules.generateTitle')}
              description={t('settings.rules.generateDescription')}
              placeholder={t('settings.rules.generatePlaceholder')}
              multiline
              submitLabel={t(busy ? 'settings.rules.generating' : 'settings.rules.generate')}
              onCancel={() => {
                if (!busy) setPrompt(false)
              }}
              onSubmit={(value) => execute(() => generate(value))}
            />
          )}
        </>
      ) : (
        <fieldset disabled={busy} className="rule-editor">
          <div className="rule-line">
            <input
              className="input"
              aria-label={t('settings.rules.name')}
              value={draft.name}
              onChange={(event) => edit({ ...draft, name: event.target.value })}
            />
            <select
              className="select"
              value={draft.match}
              onChange={(event) => edit({ ...draft, match: event.target.value as Rule['match'] })}
            >
              <option value="all">{t('settings.rules.matchAll')}</option>
              <option value="any">{t('settings.rules.matchAny')}</option>
            </select>
          </div>
          <div className="rule-buttons">
            {state.accounts
              .filter((account) => account.enabled && !account.hidden)
              .map((account) => {
                const ids = draft.accountIds || state.accounts.map((item) => item.id)
                return (
                  <label key={account.id}>
                    <input
                      type="checkbox"
                      checked={ids.includes(account.id)}
                      onChange={(event) =>
                        edit({
                          ...draft,
                          accountIds: event.target.checked
                            ? [...ids, account.id]
                            : ids.filter((id) => id !== account.id)
                        })
                      }
                    />
                    {account.email}
                  </label>
                )
              })}
          </div>
          {draft.conditions.map((condition, index) => (
            <div key={index} className="rule-line">
              <select
                className="select"
                value={condition.field}
                onChange={(event) => {
                  const field = event.target.value as RuleCondition['field']
                  changeCondition(index, {
                    field,
                    operator: operators(field)[0],
                    value: booleanFields.has(field) ? 'true' : ''
                  })
                }}
              >
                {ruleFields.map((field) => (
                  <option key={field} value={field}>
                    {fieldName(field)}
                  </option>
                ))}
              </select>
              {booleanFields.has(condition.field) ? (
                <select
                  className="select"
                  value={condition.value}
                  onChange={(event) => changeCondition(index, { ...condition, value: event.target.value })}
                >
                  <option value="true">{t('work.yes')}</option>
                  <option value="false">{t('work.no')}</option>
                </select>
              ) : (
                <>
                  <select
                    className="select"
                    value={condition.operator}
                    onChange={(event) =>
                      changeCondition(index, {
                        ...condition,
                        operator: event.target.value as RuleCondition['operator']
                      })
                    }
                  >
                    {operators(condition.field).map((operator) => (
                      <option key={operator} value={operator}>
                        {t(`work.${opKeys[operator]}`)}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input"
                    type={condition.field === 'date' ? 'date' : 'text'}
                    placeholder={
                      condition.operator === 'oneOf'
                        ? 'a@example.com, b@example.com'
                        : t('settings.rules.valuePlaceholder')
                    }
                    value={condition.value}
                    onChange={(event) => changeCondition(index, { ...condition, value: event.target.value })}
                  />
                </>
              )}
              <button
                className="icon-button"
                disabled={draft.conditions.length === 1}
                onClick={() => edit({ ...draft, conditions: draft.conditions.filter((_, i) => i !== index) })}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          <button
            className="link-button"
            onClick={() => edit({ ...draft, conditions: [...draft.conditions, emptyCondition] })}
          >
            ＋ {t('settings.rules.addCondition')}
          </button>
          <hr />
          {draft.actions.map((action, index) => (
            <div key={index} className="rule-line">
              <select
                className="select"
                value={action.type}
                onChange={(event) => changeAction(index, { type: event.target.value as RuleAction['type'] })}
              >
                {ruleActions.map((type) => (
                  <option key={type} value={type}>
                    {actionName(type)}
                  </option>
                ))}
              </select>
              {action.type === 'saveInvoice' ? (
                <>
                  <button
                    className="btn rule-path"
                    title={action.value}
                    onClick={() =>
                      void execute(async () => {
                        const value = await window.onemail.chooseRuleFolder()
                        if (value) changeAction(index, { ...action, value })
                      })
                    }
                  >
                    <FolderOpen size={15} />
                    {action.value || t('work.chooseFolder')}
                  </button>
                  <label className="rule-month">
                    <input
                      type="checkbox"
                      checked={!!action.groupByMonth}
                      onChange={(event) => changeAction(index, { ...action, groupByMonth: event.target.checked })}
                    />
                    {t('work.byMonth')}
                  </label>
                </>
              ) : ['label', 'move'].includes(action.type) ? (
                <input
                  className="input"
                  value={action.value || ''}
                  placeholder={t('settings.rules.actionValuePlaceholder')}
                  onChange={(event) => changeAction(index, { ...action, value: event.target.value })}
                />
              ) : action.type === 'category' ? (
                <select
                  className="select"
                  value={action.value || 'Primary'}
                  onChange={(event) => changeAction(index, { ...action, value: event.target.value })}
                >
                  {['Primary', 'Updates', 'Promotions', 'Social', 'Newsletters', 'Receipts', 'Forums'].map(category => (
                    <option key={category} value={category}>{category}</option>
                  ))}
                </select>
              ) : (
                <span className="spacer" />
              )}
              <button
                className="icon-button"
                disabled={draft.actions.length === 1}
                onClick={() => edit({ ...draft, actions: draft.actions.filter((_, i) => i !== index) })}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          <button
            className="link-button"
            onClick={() => edit({ ...draft, actions: [...draft.actions, { type: 'markRead' }] })}
          >
            ＋ {t('work.newAction')}
          </button>
          <p className="settings-sub">
            {t(
              !valid
                ? 'work.invalid'
                : unverifiedSender(draft)
                  ? 'work.supplierAddress'
                  : manualRule(draft)
                    ? 'work.manualOnly'
                    : 'work.safeRule'
            )}
          </p>
          <div className="rule-buttons">
            <button className="btn" onClick={() => edit()}>
              {t('settings.common.cancel')}
            </button>
            <button className="btn" disabled={!valid} onClick={() => void execute(() => preview(draft))}>
              {t('work.preview')}
            </button>
            <button
              className="btn"
              disabled={!matches}
              onClick={() => void execute(() => save({ ...draft, enabled: false }))}
            >
              {t('work.savePaused')}
            </button>
            {!manualRule(draft) && (
              <button
                className="btn primary"
                disabled={!matches}
                onClick={() => void execute(() => save({ ...draft, enabled: true }))}
              >
                {t('work.saveEnabled')}
              </button>
            )}
          </div>
          {matches && (
            <div className="rule-preview" ref={previewRef}>
              <div className="rule-buttons">
                <b>{t('work.rulePreview', { count: matches.length })}</b>
                {!!selectable.length && (
                  <>
                    <button
                      className="link-button"
                      onClick={() =>
                        setSelected(selected.length === selectable.length ? [] : selectable.map((mail) => mail.id))
                      }
                    >
                      {t(selected.length === selectable.length ? 'mail.cleanup.clear' : 'mail.cleanup.selectAll')}
                    </button>
                    <button
                      className="btn"
                      disabled={!selected.length}
                      onClick={() => void execute(() => apply(draft))}
                    >
                      {t('work.run')} ({selected.length})
                    </button>
                  </>
                )}
              </div>
              <div className="rule-results">
                {matches.slice(0, limit).map((mail) => (
                  <label key={mail.id} className={mail.skip ? 'rule-skipped' : ''}>
                    <input
                      type="checkbox"
                      disabled={!!mail.skip}
                      checked={selected.includes(mail.id)}
                      onChange={(event) =>
                        setSelected(
                          event.target.checked ? [...selected, mail.id] : selected.filter((id) => id !== mail.id)
                        )
                      }
                    />
                    <span>
                      {redactCodes(mail.subject) || t('mail.common.noSubject')}
                      {mail.destinations?.map((file) => (
                        <small key={file} title={file}>
                          {file}
                        </small>
                      ))}
                      {mail.skip && <small>{t(`work.skip.${mail.skip}`)}</small>}
                    </span>
                    <small>{mail.from.email}</small>
                  </label>
                ))}
                {matches.length > limit && (
                  <button className="btn" onClick={() => setLimit(limit + 50)}>
                    {t('work.moreResults')}
                  </button>
                )}
              </div>
            </div>
          )}
          {history.length > 0 && (
            <div className="rule-history">
              <b>{t('work.log')}</b>
              {history.map((run) => (
                <div key={run.id} className="rule-entry">
                  <button
                    className="rule-name"
                    title={t('work.openSource')}
                    onClick={() => void state.openMessage(run.messageId)}
                  >
                    <b>{run.subject}</b>
                    <span>
                      {formatFullDate(run.time)} ·{' '}
                      {run.error || t(run.status === 'undone' ? 'work.restore' : 'work.done')}
                    </span>
                    {run.destinations?.map((file) => <span key={file}>{file}</span>)}
                  </button>
                  {run.canUndo && (
                    <button
                      className="btn"
                      onClick={() =>
                        void execute(async () => {
                          await window.onemail.undoRule(run.id)
                          setHistory(await window.onemail.listRuleResults(draft.id))
                        })
                      }
                    >
                      {t('work.rollback')}
                    </button>
                  )}
                  {run.status === 'failed' && (
                    <button
                      className="btn"
                      onClick={() =>
                        void execute(async () => {
                          if (
                            !await confirmAction(
                              `${t('work.retry')}\n${run.subject}\n${summary({ ...draft, actions: run.actions })}`
                            )
                          )
                            return
                          await window.onemail.retryRule(run.id)
                          setHistory(await window.onemail.listRuleResults(draft.id))
                        })
                      }
                    >
                      {t('work.retry')}
                    </button>
                  )}
                  {run.status === 'done' && <Check size={15} />}
                </div>
              ))}
            </div>
          )}
        </fieldset>
      )}
    </div>
  )
}

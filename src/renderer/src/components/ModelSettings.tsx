import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bot, Check, ChevronDown, FileText, Layers, Pencil, PenLine, Plus, RefreshCw, Search, Server, Sparkles, Tags, Trash2, X } from 'lucide-react'
import type { AIChannel, AISettings, ModelAssignments } from '../../../shared/types'
import { useApp } from '../store'
import { SettingsCard, SettingsField } from './settings/SettingsUI'
import { ConfirmDialog, PromptDialog } from './PromptDialog'

const roles = {
  model: 'ai.defaultModel',
  summaryModel: 'ai.summaryModel',
  draftModel: 'ai.draftModel',
  classificationModel: 'ai.options.classificationModel',
  analysisModel: 'ai.options.analysisModel'
} as const
const roleIcons = { model: Sparkles, summaryModel: FileText, draftModel: PenLine, classificationModel: Tags, analysisModel: Layers }
type Role = keyof typeof roles
const followDefault = { summaryModel: '', draftModel: '', classificationModel: '', analysisModel: '' }

function assignments(ai: AISettings): ModelAssignments {
  const { model, summaryModel, draftModel, classificationModel, analysisModel } = ai
  return { model, summaryModel, draftModel, classificationModel, analysisModel }
}

function availableModels(channel: AIChannel, saved?: ModelAssignments): ModelAssignments {
  const { models } = channel
  const valid = (value?: string) => value && (!models.length || models.includes(value)) ? value : ''
  return {
    model: valid(saved?.model) || models[0] || '',
    summaryModel: valid(saved?.summaryModel),
    draftModel: valid(saved?.draftModel),
    classificationModel: valid(saved?.classificationModel),
    analysisModel: valid(saved?.analysisModel)
  }
}

function ModelPicker({ title, models, current, fallback, select, close }: {
  title: string
  models: string[]
  current: string
  fallback?: string
  select(value: string): void
  close(): void
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const term = query.trim()
  const matches = models.filter(id => id.toLowerCase().includes(term.toLowerCase()))
  const exact = matches.indexOf(term)
  if (exact > 0) matches.unshift(...matches.splice(exact, 1))
  const manual = term && !models.includes(term)
  const [cursor, setCursor] = useState(() => current && models.includes(current) ? models.indexOf(current) + Number(!!fallback) : 0)
  const options = [...(fallback && !term ? [''] : []), ...matches, ...(manual ? [term] : [])]
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.children[cursor]?.scrollIntoView({ block: 'nearest' })
  }, [cursor, query])
  return <div className="mini-modal-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget) close()
  }}>
    <div className="mini-modal model-picker" role="dialog" aria-label={title}>
      <div className="model-toolbar">
        <h3>{title}</h3>
        <button data-cancel className="icon-button" aria-label={t('common.window.close')} onClick={close}><X size={16}/></button>
      </div>
      <label className="model-search">
        <Search size={15}/>
        <input autoFocus value={query} placeholder={t('settings.ai.findModel')}
          onChange={event => { setQuery(event.target.value); setCursor(0) }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || !options.length) return
            if (event.key === 'Enter') {
              event.preventDefault()
              select(options[cursor])
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              setCursor((cursor + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
            }
          }}/>
      </label>
      <div className="model-results" ref={list}>
        {options.map((id, index) => <button key={id} className={index === cursor ? 'highlight' : ''}
          aria-pressed={current === id} onClick={() => select(id)}>
          {id === current ? <Check size={15}/> : <span/>}
          <span>{manual && id === term ? t('settings.ai.useId', { id }) : id || fallback}</span>
        </button>)}
        {!options.length && <p className="sc-note">{t('settings.ai.emptyModels')}</p>}
      </div>
    </div>
  </div>
}

function AddChannel({ add, close }: { add(channel: AIChannel): void; close(): void }) {
  const { t } = useTranslation()
  return <div className="mini-modal-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget) close()
  }}>
    <form className="mini-modal model-create" onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      const baseUrl = String(data.get('baseUrl')).trim()
      add({
        id: crypto.randomUUID(),
        name: String(data.get('name')).trim() || new URL(baseUrl).hostname,
        baseUrl,
        apiKey: String(data.get('apiKey')).trim(),
        models: []
      })
    }}>
      <h3>{t('settings.ai.addChannel')}</h3>
      <label>{t('settings.ai.channelNamePlaceholder')}<input autoFocus className="input" name="name" placeholder={t('settings.ai.autoName')}/></label>
      <label>{t('settings.ai.baseUrl')}<input className="input" required type="url" pattern="https?://.+" name="baseUrl" placeholder="https://api.openai.com/v1"/></label>
      <label>{t('settings.ai.apiKey')}<input className="input" type="password" name="apiKey" autoComplete="new-password"/></label>
      <div className="model-toolbar">
        <button type="button" className="btn" data-cancel onClick={close}>{t('common.prompt.cancel')}</button>
        <button className="btn primary" type="submit">{t('settings.ai.addActive')}</button>
      </div>
    </form>
  </div>
}

export function ModelSettings({ ai, change }: { ai: AISettings; change(patch: Partial<AISettings>): void }) {
  const { t } = useTranslation()
  const toast = useApp(state => state.toast)
  const [dialog, setDialog] = useState<'add' | 'rename' | 'delete'>()
  const [role, setRole] = useState<Role>()
  const [busy, setBusy] = useState<'read' | 'test'>()
  const [error, setError] = useState('')
  const active = ai.channels.find(item => item.id === ai.activeChannelId) ?? ai.channels[0]
  const latest = useRef({ ai, change })
  latest.current = { ai, change }
  const request = useRef(0)
  const trigger = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (!role) trigger.current?.focus({ preventScroll: true })
  }, [role])
  useEffect(() => () => { request.current++ }, [])
  const effective = active ? availableModels(active, assignments(ai)) : undefined
  const catalog = active?.models.length ? active.models : [...new Set(Object.values(assignments(ai)).filter(Boolean))]
  const custom = effective && Object.keys(followDefault).some(key => effective[key as Role])
  const inherited = (key: Role) => key === 'classificationModel' && effective?.summaryModel
    ? t('settings.ai.followSummary') : t('settings.ai.options.followDefault')

  function activate(next: AIChannel | undefined, channels = ai.channels) {
    const saved = channels.map(item => item.id === active?.id ? { ...item, assignments: assignments(ai) } : item)
    change({
      channels: saved,
      activeChannelId: next?.id ?? '',
      ...(next ? availableModels(next, next.assignments) : { ...followDefault, model: '', baseUrl: '' })
    })
    setError('')
    setDialog(undefined)
  }

  function updateChannel(patch: Partial<AIChannel>) {
    change({ channels: ai.channels.map(item => item.id === active.id ? { ...item, ...patch } : item) })
    setError('')
  }

  function selectModel(id: string) {
    if (!role || !active) return
    const patch: Partial<AISettings> = { ...effective, [role]: id }
    if (id && !active.models.includes(id)) {
      patch.channels = ai.channels.map(item => item.id !== active.id ? item : {
        ...item, models: [...new Set([...catalog, id])], manualModels: [...new Set([...(item.manualModels ?? []), id])]
      })
    }
    change(patch)
    setRole(undefined)
    setError('')
  }

  async function connect(action: 'test' | 'read') {
    const version = ++request.current
    setBusy(action)
    setError('')
    try {
      if (action === 'test') {
        const result = await window.onemail.testAI()
        if (version !== request.current) return
        if (!result.ok) throw new Error(result.message)
        toast('success', t('settings.ai.connected'))
        return
      }
      const result = await window.onemail.listAIModels({ channelId: active.id, baseUrl: active.baseUrl })
      if (version !== request.current) return
      const { ai: current, change: save } = latest.current
      const channel = current.channels.find(item => item.id === active.id)
      if (!channel || channel.baseUrl !== active.baseUrl || current.activeChannelId !== ai.activeChannelId) return
      if (!result.models.length) throw new Error(t('settings.ai.emptyModels'))
      const models = [...new Set([...result.models, ...(channel.manualModels ?? [])])]
      const updated = { ...channel, models }
      save({
        channels: current.channels.map(item => item.id === active.id ? updated : item),
        ...availableModels(updated, assignments(current))
      })
      toast('success', t('settings.toast.modelsLoaded', { count: result.models.length }))
    } catch (reason) {
      if (version === request.current) setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      if (version === request.current) setBusy(undefined)
    }
  }

  return <>
    <SettingsCard icon={Server} setting="ai.channels" actions={
      <button className="btn" disabled={!!busy} onClick={() => setDialog('add')}><Plus size={14}/>{t('settings.ai.addChannel')}</button>
    }>
      {active ? <div key={active.id} className="model-channel">
        <div className="model-toolbar">
          <select className="select" aria-label={t('settings.ai.currentChannel')} value={active.id} disabled={!!busy}
            onChange={event => activate(ai.channels.find(item => item.id === event.target.value))}>
            {ai.channels.map(item => <option key={item.id} value={item.id}>{item.name || item.baseUrl}</option>)}
          </select>
          <button className="icon-button" disabled={!!busy} title={t('settings.ai.rename')} onClick={() => setDialog('rename')}><Pencil size={14}/></button>
          <button className="icon-button danger" disabled={!!busy} title={t('settings.ai.deleteChannel')} onClick={() => setDialog('delete')}><Trash2 size={15}/></button>
        </div>
        <div className="sc-grid-2">
          <SettingsField setting="ai.baseUrl">
            <input className="input" type="url" defaultValue={active.baseUrl} disabled={!!busy} placeholder="https://api.openai.com/v1"
              onBlur={event => {
                const baseUrl = event.target.value.trim()
                if (baseUrl !== active.baseUrl) updateChannel({ baseUrl })
              }}/>
          </SettingsField>
          <SettingsField setting="ai.apiKey">
            <input className="input" type="password" autoComplete="new-password" disabled={!!busy}
              placeholder={t('settings.ai.apiKeyPlaceholder')} onBlur={event => {
                const apiKey = event.target.value.trim()
                if (apiKey) updateChannel({ apiKey })
                event.target.value = ''
              }}/>
          </SettingsField>
        </div>
        <div className="model-toolbar model-actions">
          <button className="btn primary" disabled={!!busy} onClick={() => void connect('read')}>
            <RefreshCw size={14} className={busy === 'read' ? 'spin' : ''}/>{t('settings.ai.loadModels')}
          </button>
          <button className="btn" disabled={!!busy || !effective?.model} onClick={() => void connect('test')}>
            {busy === 'test' && <span className="spinner"/>}{t('settings.ai.testConnection')}
          </button>
          <span>{active.models.length ? t('settings.ai.modelsLoaded', { count: active.models.length }) : t('settings.ai.modelsNotLoaded')}</span>
        </div>
        {error && <div role="alert" className="field-error">{error}</div>}
      </div> : <p className="sc-note">{t('settings.ai.noChannels')}</p>}
    </SettingsCard>
    {active && effective && <SettingsCard icon={Bot} setting="ai.models" className="model-roles" actions={
      <button className="btn" disabled={!custom} onClick={() => change({ model: effective.model, ...followDefault })}>{t('settings.ai.resetRoles')}</button>
    }>
      {(Object.keys(roles) as Role[]).map(key => {
        const Icon = roleIcons[key]
        const fallback = key === 'classificationModel' && effective.summaryModel ? effective.summaryModel : effective.model
        const value = effective[key] || fallback
        const label = t(`settings.${roles[key]}`)
        return <div className="model-role" data-setting={roles[key]} key={key}>
          <span><Icon size={15}/>{label}</span>
          <button className="model-choice" onClick={event => { trigger.current = event.currentTarget; setRole(key) }} aria-label={label}>
            {key !== 'model' && !effective[key] && <small>{inherited(key)}</small>}
            <span title={value}>{value || t('settings.ai.findModel')}</span>
            <ChevronDown size={14}/>
          </button>
        </div>
      })}
    </SettingsCard>}
    {role && active && effective && <ModelPicker title={t(`settings.${roles[role]}`)}
      models={catalog} current={effective[role]} fallback={role === 'model' ? undefined : inherited(role)}
      select={selectModel} close={() => setRole(undefined)}/>}
    {dialog === 'add' && <AddChannel close={() => setDialog(undefined)} add={channel => activate(channel, [...ai.channels, channel])}/>}
    {dialog === 'rename' && active && <PromptDialog
      title={t('settings.ai.rename')}
      placeholder={t('settings.ai.channelNamePlaceholder')}
      initialValue={active.name}
      submitLabel={t('common.prompt.ok')}
      validate={value => value.trim() ? undefined : t('settings.ai.channelNamePlaceholder')}
      onCancel={() => setDialog(undefined)}
      onSubmit={value => {
        updateChannel({ name: value.trim() })
        setDialog(undefined)
      }}/>}
    {dialog === 'delete' && active && <ConfirmDialog danger title={t('settings.ai.deleteChannel')}
      description={t('settings.ai.deletePrompt', { name: active.name })} confirmLabel={t('settings.ai.deleteChannel')}
      onCancel={() => setDialog(undefined)} onConfirm={() => {
        const remaining = ai.channels.filter(item => item.id !== active.id)
        activate(remaining[0], remaining)
      }}/>}
  </>
}

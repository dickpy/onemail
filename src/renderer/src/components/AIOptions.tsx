import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Gauge, PenLine, Sparkles } from 'lucide-react'
import type { AISettings } from '../../../shared/types'
import { useApp } from '../store'
import { ProviderLogo } from './ProviderLogo'
import { SettingsField, SettingsRow, Toggle } from './settings/SettingsUI'

export function AIOptions({ ai, change }: { ai: AISettings; change: (patch: Partial<AISettings>) => void }) {
  const { t } = useTranslation()
  const accounts = useApp(state => state.accounts)
  const [tokens, setTokens] = useState(0)
  const models = ai.channels.find(item => item.id === ai.activeChannelId)?.models ?? []
  useEffect(() => {
    void window.onemail.aiUsage(5000).then(data => {
      const today = new Date().setHours(0, 0, 0, 0)
      setTokens(data.events.filter(event => event.at >= today).reduce((sum, event) => sum + event.totalTokens, 0))
    })
  }, [])
  return <>
    <SettingsRow title={t('settings.ai.options.autoInsights')} description={t('settings.ai.subtitle')}
      control={<Toggle value={ai.autoInsights} onChange={value => change({ autoInsights: value })} />} />
    <details className="sc-details">
      <summary><Gauge size={13} /> {t('settings.ai.options.usageSummary', { tokens: tokens.toLocaleString() })}</summary>
      <div className="sc-grid-2">
        {([
          ['classificationModel', 'settings.ai.options.classificationModel'],
          ['analysisModel', 'settings.ai.options.analysisModel']
        ] as const).map(([key, label]) =>
          <SettingsField key={key} label={t(label)}>
            <select className="select" aria-label={t(label)} value={ai[key]} onChange={event => change({ [key]: event.target.value })}>
              <option value="">{t('settings.ai.options.followDefault')}</option>
              {models.map(model => <option key={model}>{model}</option>)}
            </select>
          </SettingsField>)}
        <SettingsField label={t('settings.ai.options.dailyBudget')}>
          <input className="input" type="number" min={0} step={1000} value={ai.dailyTokenBudget}
            onChange={event => change({ dailyTokenBudget: Math.max(0, Number(event.target.value)) })} />
        </SettingsField>
        <SettingsField label={t('settings.ai.options.maxConcurrency')}>
          <select className="select" value={ai.concurrency} onChange={event => change({ concurrency: Number(event.target.value) })}>
            {[1, 2, 3, 4, 5, 6].map(value => <option key={value}>{value}</option>)}
          </select>
        </SettingsField>
      </div>
      <p className="sc-note">{t('settings.ai.options.budgetHint')}</p>
    </details>
    <details className="sc-details">
      <summary><PenLine size={13} /> {t('settings.ai.options.privacyAndStyle')}</summary>
      <div className="writing-profile-list">
        {accounts.map(account => {
          const profile = ai.writing[account.id] ?? { tone: '自然', learn: false }
          const update = (patch: Partial<typeof profile>) => change({ writing: { ...ai.writing, [account.id]: { ...profile, ...patch } } })
          const localOnly = ai.localAccountIds.includes(account.id)
          return <div key={account.id} className="writing-profile">
            <div className="writing-profile-head">
              <ProviderLogo email={account.email} provider={account.provider} size={28} />
              <div><b>{account.displayName || account.email}</b><span>{account.email}</span></div>
              <SettingsRow title={t('settings.ai.options.localOnly')}
                control={<Toggle value={localOnly} onChange={checked => change({
                  localAccountIds: checked ? [...ai.localAccountIds, account.id] : ai.localAccountIds.filter(id => id !== account.id)
                })} />} />
            </div>
            <div className="sc-grid-2">
              <SettingsField label={t('settings.ai.options.tone')}>
                <select className="select" value={profile.tone} onChange={event => update({ tone: event.target.value })}>
                  {([['自然', 'settings.ai.options.toneNatural'], ['简洁直接', 'settings.ai.options.toneConcise'],
                    ['专业正式', 'settings.ai.options.toneProfessional'], ['亲切友好', 'settings.ai.options.toneFriendly']] as const)
                    .map(([tone, label]) => <option key={tone} value={tone}>{t(label)}</option>)}
                </select>
              </SettingsField>
              <SettingsRow title={t('settings.ai.options.learnSnippets')}
                control={<Toggle value={profile.learn} onChange={learn => update({ learn })} ariaLabel={t('settings.ai.options.learnSnippets')} />} />
            </div>
          </div>
        })}
      </div>
      {!accounts.length ? <div className="sc-empty"><Sparkles size={20} /><b>{t('settings.accounts.add')}</b></div> : null}
    </details>
  </>
}

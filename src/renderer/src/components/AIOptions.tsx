import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bot, Gauge, PenLine } from 'lucide-react'
import type { AISettings } from '../../../shared/types'
import { useApp } from '../store'
import { ProviderLogo } from './ProviderLogo'
import { SettingsCard, SettingsField, SettingsRow, Toggle } from './settings/SettingsUI'
import { report } from '../mailActions'

interface OptionsProps {
  ai: AISettings
  change: (patch: Partial<AISettings>) => void
}

export function ModelOptions({ ai, change }: OptionsProps) {
  const { t } = useTranslation()
  const [tokens, setTokens] = useState(0)
  const models = ai.channels.find(item => item.id === ai.activeChannelId)?.models ?? []
  useEffect(() => {
    void window.onemail.aiUsage(5000).then(data => {
      const today = new Date().setHours(0, 0, 0, 0)
      setTokens(data.events.filter(event => event.at >= today).reduce((sum, event) => sum + event.totalTokens, 0))
    }).catch(report)
  }, [])
  return <>
    <SettingsCard icon={Bot} setting="ai.models">
      <div className="sc-grid-2">
        {([
          ['model', 'ai.defaultModel'], ['summaryModel', 'ai.summaryModel'], ['draftModel', 'ai.draftModel'],
          ['classificationModel', 'ai.options.classificationModel'], ['analysisModel', 'ai.options.analysisModel']
        ] as const).map(([key, setting]) => {
          const value = ai[key]
          const options = value && !models.includes(value) ? [value, ...models] : models
          const optional = key === 'classificationModel' || key === 'analysisModel'
          return <SettingsField key={key} setting={setting}>
            <select className="select" aria-label={t(`settings.${setting}`)} value={value} disabled={!options.length}
              onChange={event => change({ [key]: event.target.value })}>
              {optional && <option value="">{t('settings.ai.options.followDefault')}</option>}
              {!optional && !options.length && <option value="">{t('settings.ai.loadModelsFirst')}</option>}
              {options.map(model => <option key={model}>{model}</option>)}
            </select>
          </SettingsField>
        })}
      </div>
    </SettingsCard>
    <SettingsCard icon={Gauge} title={t('settings.ai.options.usageSummary', { tokens: tokens.toLocaleString() })}>
      <div className="sc-grid-2">
        <SettingsField setting="ai.options.dailyBudget">
          <input aria-label={t('settings.ai.options.dailyBudget')} className="input" type="number" min={0} step={1000} value={ai.dailyTokenBudget}
            onChange={event => change({ dailyTokenBudget: Math.max(0, Number(event.target.value)) })} />
        </SettingsField>
        <SettingsField setting="ai.options.maxConcurrency">
          <select className="select" value={ai.concurrency} onChange={event => change({ concurrency: Number(event.target.value) })}>
            {[1, 2, 3, 4, 5, 6].map(value => <option key={value}>{value}</option>)}
          </select>
        </SettingsField>
      </div>
      <p className="sc-note">{t('settings.ai.options.budgetHint')}</p>
    </SettingsCard>
  </>
}

export function WritingPreferences({ ai, change }: OptionsProps) {
  const { t } = useTranslation()
  const accounts = useApp(state => state.accounts)
  return <SettingsCard icon={PenLine} setting="ai.options.privacyAndStyle">
      <div className="writing-profile-list">
        {accounts.map(account => {
          const profile = ai.writing[account.id] ?? { tone: '自然', learn: false }
          const update = (patch: Partial<typeof profile>) => change({ writing: { ...ai.writing, [account.id]: { ...profile, ...patch } } })
          const localOnly = ai.localAccountIds.includes(account.id)
          return <div key={account.id} className="writing-profile">
            <div className="writing-profile-head">
              <ProviderLogo email={account.email} provider={account.provider} size={28} />
              <div><b>{account.displayName || account.email}</b><span>{account.email}</span></div>
              <SettingsRow setting="ai.options.localOnly"
                control={<Toggle ariaLabel={t('settings.ai.options.localOnly')} value={localOnly} onChange={checked => change({
                  localAccountIds: checked ? [...ai.localAccountIds, account.id] : ai.localAccountIds.filter(id => id !== account.id)
                })} />} />
            </div>
            <div className="sc-grid-2">
              <SettingsField setting="ai.options.tone">
                <select className="select" value={profile.tone} onChange={event => update({ tone: event.target.value })}>
                  {([['自然', 'settings.ai.options.toneNatural'], ['简洁直接', 'settings.ai.options.toneConcise'],
                    ['专业正式', 'settings.ai.options.toneProfessional'], ['亲切友好', 'settings.ai.options.toneFriendly']] as const)
                    .map(([tone, label]) => <option key={tone} value={tone}>{t(label)}</option>)}
                </select>
              </SettingsField>
              <SettingsRow setting="ai.options.learnSnippets"
                control={<Toggle value={profile.learn} onChange={learn => update({ learn })} ariaLabel={t('settings.ai.options.learnSnippets')} />} />
            </div>
          </div>
        })}
      </div>
  </SettingsCard>
}

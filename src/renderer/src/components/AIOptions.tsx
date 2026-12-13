import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AISettings } from '../../../shared/types'
import { useApp } from '../store'

export function AIOptions({ai,change}:{ai:AISettings;change:(patch:Partial<AISettings>)=>void}) {
  const { t } = useTranslation()
  const accounts = useApp(state => state.accounts)
  const [tokens,setTokens] = useState(0)
  const models = ai.channels.find(item => item.id === ai.activeChannelId)?.models ?? []
  useEffect(() => {
    void window.onemail.aiUsage(5000).then(data => {
      const today = new Date().setHours(0,0,0,0)
      setTokens(data.events.filter(event => event.at >= today).reduce((sum,event) => sum+event.totalTokens,0))
    })
  },[])
  return <>
    <label className="settings-check"><input type="checkbox" checked={ai.autoInsights} onChange={e => change({autoInsights:e.target.checked})}/>
      {t('settings.ai.options.autoInsights')}</label>
    <details className="advanced-options">
      <summary>{t('settings.ai.options.usageSummary', { tokens: tokens.toLocaleString() })}</summary>
      <div className="row">
        {([['classificationModel','settings.ai.options.classificationModel'],['analysisModel','settings.ai.options.analysisModel']] as const).map(([key,label]) =>
          <label className="field" key={key}>{t(label)}
            <select className="select" aria-label={t(label)} value={ai[key]} onChange={event => change({[key]:event.target.value})}>
              <option value="">{t('settings.ai.options.followDefault')}</option>{models.map(model => <option key={model}>{model}</option>)}
            </select>
          </label>)}
      </div>
      <div className="row">
        <label className="field">{t('settings.ai.options.dailyBudget')}
          <input className="input" type="number" min={0} step={1000} value={ai.dailyTokenBudget}
            onChange={event => change({dailyTokenBudget:Math.max(0,Number(event.target.value))})}/>
        </label>
        <label className="field">{t('settings.ai.options.maxConcurrency')}
          <select className="select" value={ai.concurrency} onChange={event => change({concurrency:Number(event.target.value)})}>
            {[1,2,3,4,5,6].map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      <p>{t('settings.ai.options.budgetHint')}</p>
    </details>
    <details className="advanced-options">
      <summary>{t('settings.ai.options.privacyAndStyle')}</summary>
      {accounts.map(account => {
        const profile = ai.writing[account.id] ?? {tone:'自然',learn:false}
        const update = (patch:Partial<typeof profile>) => change({writing:{...ai.writing,[account.id]:{...profile,...patch}}})
        return <div key={account.id} className="writing-profile">
          <b>{account.email}</b>
          <label className="settings-check"><input type="checkbox" checked={ai.localAccountIds.includes(account.id)}
            onChange={event => change({localAccountIds:event.target.checked ? [...ai.localAccountIds,account.id] :
              ai.localAccountIds.filter(id => id !== account.id)})}/>{t('settings.ai.options.localOnly')}</label>
          <label className="settings-check">{t('settings.ai.options.tone')}
            <select className="select" value={profile.tone} onChange={event => update({tone:event.target.value})}>
              {([['自然','settings.ai.options.toneNatural'],['简洁直接','settings.ai.options.toneConcise'],
                ['专业正式','settings.ai.options.toneProfessional'],['亲切友好','settings.ai.options.toneFriendly']] as const)
                .map(([tone,label]) => <option key={tone} value={tone}>{t(label)}</option>)}
            </select>
          </label>
          <label className="settings-check"><input type="checkbox" disabled={!ai.allowMailContent} checked={profile.learn}
            onChange={event => update({learn:event.target.checked})}/>{t('settings.ai.options.learnSnippets')}</label>
        </div>
      })}
    </details>
  </>
}

import { useEffect, useState } from 'react'
import type { AISettings } from '../../../shared/types'
import { useApp } from '../store'

export function AIOptions({ai,change}:{ai:AISettings;change:(patch:Partial<AISettings>)=>void}) {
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
      阅读时自动生成 AI 要点</label>
    <details className="advanced-options">
      <summary>模型分工与用量 · 今天已用 {tokens.toLocaleString()} Token</summary>
      <div className="row">
        {([['classificationModel','分类模型'],['analysisModel','多封分析与助手']] as const).map(([key,label]) =>
          <label className="field" key={key}>{label}
            <select className="select" aria-label={label} value={ai[key]} onChange={event => change({[key]:event.target.value})}>
              <option value="">跟随默认</option>{models.map(model => <option key={model}>{model}</option>)}
            </select>
          </label>)}
      </div>
      <div className="row">
        <label className="field">每日 Token 预算
          <input className="input" type="number" min={0} step={1000} value={ai.dailyTokenBudget}
            onChange={event => change({dailyTokenBudget:Math.max(0,Number(event.target.value))})}/>
        </label>
        <label className="field">最大并发
          <select className="select" value={ai.concurrency} onChange={event => change({concurrency:Number(event.target.value)})}>
            {[1,2,3,4,5,6].map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      <p>预算为 0 时不限额。启用预算后按顺序执行，累计用量达到预算时暂停新请求。</p>
    </details>
    <details className="advanced-options">
      <summary>账户隐私与写作风格</summary>
      {accounts.map(account => {
        const profile = ai.writing[account.id] ?? {tone:'自然',learn:false}
        const update = (patch:Partial<typeof profile>) => change({writing:{...ai.writing,[account.id]:{...profile,...patch}}})
        return <div key={account.id} className="writing-profile">
          <b>{account.email}</b>
          <label className="settings-check"><input type="checkbox" checked={ai.localAccountIds.includes(account.id)}
            onChange={event => change({localAccountIds:event.target.checked ? [...ai.localAccountIds,account.id] :
              ai.localAccountIds.filter(id => id !== account.id)})}/>此账户仅使用本机模型</label>
          <label className="settings-check">写作语气
            <select className="select" value={profile.tone} onChange={event => update({tone:event.target.value})}>
              {['自然','简洁直接','专业正式','亲切友好'].map(tone => <option key={tone}>{tone}</option>)}
            </select>
          </label>
          <label className="settings-check"><input type="checkbox" disabled={!ai.allowMailContent} checked={profile.learn}
            onChange={event => update({learn:event.target.checked})}/>授权写作模型参考此账户最近 5 封已发邮件的片段</label>
        </div>
      })}
    </details>
  </>
}

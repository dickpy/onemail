import { useTranslation } from 'react-i18next'
import type { AppearanceSettings, ThemeAdjustments } from '../../shared/types'
import './studio.css'

const options = {
  material:['solid','glass','paper'],font:['sans','serif','mono'],rows:['classic','cards','editorial','line'],
  pane:['right','bottom','off'],toolbar:['plain','float','rule'],icons:['fine','round','bold'],motion:['still','lift']
}
const labels = {
  material:['材质','纯色','磨砂玻璃','信纸'],font:['字体','无衬线','衬线','等宽'],rows:['邮件列表','经典','卡片','标题优先','单行'],
  pane:['阅读窗','右侧','底部','关闭'],toolbar:['工具栏','简洁','悬浮','双线'],icons:['图标','细线','圆润','粗线'],motion:['动效','静止','浮起']
}
type Field = keyof typeof options
const fields = Object.keys(options) as Field[]

const pure: ThemeAdjustments = {
  material:'solid', font:'sans', rows:'classic', pane:'right', toolbar:'plain',
  icons:'fine', motion:'still', radius:10, gap:5, light:'#245ba1', dark:'#92bfff'
}
const defaults: Partial<Record<NonNullable<AppearanceSettings['desktopStyle']>, ThemeAdjustments>> = {
  pure,
  stationery: { ...pure, material:'paper', rows:'editorial', font:'serif', toolbar:'rule',
    radius:2, gap:7, light:'#924429', dark:'#ffbb91' }
}

export function adjustments(a?:AppearanceSettings) {
  if (!a || a.themePluginId) return undefined
  const key = a.desktopStyle ?? 'mist'
  const custom = a.adjustments?.[key]
  return defaults[key] ? { ...defaults[key], ...custom } : custom
}

export function studioProps(a:AppearanceSettings|undefined,mode:string) {
  const t=adjustments(a)
  if (!t) return {}
  const tone=mode==='dark'?t.dark:t.light
  return {'data-material':t.material,'data-font':t.font,'data-rows':t.rows,'data-tools':t.toolbar,'data-icons':t.icons,'data-effect':t.motion,
    style:{'--panel-gap':t.gap==null?undefined:t.gap+'px','--corner-base':t.radius==null?undefined:t.radius+'px',
      '--panel-radius':t.radius==null?undefined:t.radius+'px','--radius':t.radius==null?undefined:t.radius+'px',
      '--tone':tone,'--accent':tone,'--highlight':tone,'--link':tone} as React.CSSProperties}
}

export function Adjustments({appearance:a,apply}:{appearance:AppearanceSettings,apply:(t:ThemeAdjustments)=>void}) {
  const zh=useTranslation().i18n.language.startsWith('zh')
  const key = a.desktopStyle ?? 'mist'
  const t = a.adjustments?.[key] ?? {}
  const preset = defaults[key]
  return <details className="adjustments">
    <summary>{zh?'个性化调整':'Personalize'}</summary>
    <div className="st-fields">{fields.map(k=><label key={k}>{zh?labels[k][0]:k}
      <select value={t[k]??''} onChange={e=>apply({...t,[k]:e.target.value||undefined})}>
        <option value="">{zh?'默认':'Default'}</option>
        {options[k].map((v,i)=><option key={v} value={v}>{zh?labels[k][i+1]:v}</option>)}
      </select></label>)}
      {(['radius','gap','light','dark'] as const).map((k,i)=><label key={k}>{zh?['圆角','间距','浅色强调','深色强调'][i]:k}
        <input type={i<2?'range':'color'} min={0} max={i?12:22} value={t[k]??preset?.[k]??[a.corners,4,a.accent,'#92bfff'][i]}
          onChange={e=>apply({...t,[k]:i<2?+e.target.value:e.target.value})}/></label>)}</div>
    <button className="settings-link" onClick={()=>apply({})}>{zh?'恢复此主题默认值':'Reset this theme'}</button>
  </details>
}

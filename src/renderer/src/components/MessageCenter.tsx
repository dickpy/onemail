import {useState,useEffect,useRef} from 'react'
import {useTranslation} from 'react-i18next'
import {Search,Send,LockKeyhole} from 'lucide-react'
import {routeAccounts, type Route, type ChatLine} from '../../../shared/automation'
import {useApp} from '../store'
import qq from '../assets/qq.svg'
import wecom from '../assets/wecom.svg'
import feishu from '../assets/mail/feishu.png'

const api=window.onemail.automation
const stamp=(r:Route)=>'onemail.read.'+r.id
export function useChannelInbox(routes?:Route[]){
  const [logs,setLogs]=useState<Record<string,ChatLine[]>>({})
  const [read,mark]=useState<Record<string,number>>({})
  const [error,setError]=useState('')
  useEffect(()=>{
    let live=true
    if(!routes){setLogs({});return}
    void Promise.all(routes.filter(r=>r.private).map(async r=>[r.id,await api.history(r.id)] as const))
      .then(rows=>{if(live){setLogs(Object.fromEntries(rows));setError('')}})
      .catch(e=>{if(live){setLogs({});setError(String(e))}})
    return ()=>{live=false}
  },[routes])
  const time=(r:Route)=>logs[r.id]?.at(-1)?.at||0
  const list=(routes||[]).filter(r=>r.private).sort((a,b)=>time(b)-time(a))
  const count=(r:Route)=>{
    const after=read[r.id]??Number(localStorage.getItem(stamp(r))||0)
    return logs[r.id]?.filter(x=>x.incoming&&x.at>after).length||0
  }
  const seen=(r:Route,at:number)=>{
    localStorage.setItem(stamp(r),String(at))
    mark(old=>({...old,[r.id]:at}))
  }
  return {list,count,logs,seen,error,unread:list.reduce((n,r)=>n+count(r),0)}
}

export function MessageCenter({inbox}:{inbox:ReturnType<typeof useChannelInbox>}){
  const {i18n}=useTranslation()
  const t=(zh:string,en:string)=>i18n.language.startsWith('zh')?zh:en
  const request = useApp(s => s.assistantChannelRequest)
  const accounts = useApp(s => s.accounts)
  const [id,select]=useState(request||inbox.list[0]?.id||'')
  const [q,search]=useState('')
  const r=inbox.list.find(x=>x.id===(request || id))||inbox.list[0]
  const unavailable = r?.remote && !routeAccounts(r, accounts.filter(a=>a.enabled&&!a.hidden).map(a=>a.id)).length
  const [drafts,set]=useState<Record<string,string>>({})
  const [sending,wait]=useState(false)
  const [err,fail]=useState('')
  useEffect(() => {
    if (!request) return
    select(request)
    search('')
    fail('')
    useApp.setState({ assistantChannelRequest: undefined })
  }, [request])
  const log=useRef<HTMLDivElement>(null)
  const rows=inbox.logs[r?.id]||[]
  const last=rows.at(-1)?.at
  const needle=q.trim().toLowerCase()
  const matches=(s:string)=>s.toLowerCase().includes(needle)
  const name=(x:Route)=>x.kind==='qq'?'QQ':x.kind==='feishu'?t('飞书','Feishu'):t('企业微信','WeCom')
  const draft=r?drafts[r.id]||'':''
  useEffect(()=>{
    if(r && r.id!==id)select(r.id)
    if(log.current)log.current.scrollTop=log.current.scrollHeight
    if(r && last && !needle){
      const see=()=>{if(document.visibilityState==='visible' && document.hasFocus())inbox.seen(r,last)}
      see()
      window.addEventListener('focus',see)
      return ()=>window.removeEventListener('focus',see)
    }
  },[r?.id,last,needle])
  return <div className="om-center">
    <aside><h2>{t('消息','Messages')}</h2>
      <label><Search size={15}/><input placeholder={t('搜索会话或消息','Search messages')} value={q} onChange={e=>search(e.target.value)}/></label>
      {inbox.list.map(x=>{
        const history=inbox.logs[x.id]||[]
        const line=history.filter(m=>matches(m.text)).at(-1)
        if(!line&&!matches(name(x)+x.name))return null
        return <button key={x.id} aria-pressed={r?.id===x.id} onClick={()=>{select(x.id);fail('')}}>
          <img src={x.kind==='qq'?qq:x.kind==='feishu'?feishu:wecom}/>
          <span><strong>{x.name}</strong><small>{line?.text||name(x)}</small></span>
          {!!inbox.count(x)&&<em>{inbox.count(x)}</em>}
        </button>
      })}
    </aside>
    {!r?<section><p>{t('在设置 → 消息通道中连接 QQ、飞书或企业微信私聊','Connect a private chat in Settings → Channels')}</p></section>:
    <section>
      <header><strong>{r.name===name(r)?r.name+' · '+t('本人私聊','Private chat'):name(r)+' · '+r.name}</strong><small>{r.state==='ok'?t('● 已连接','● Connected'):r.state}　{unavailable?t('邮箱绑定不可用 · 请在消息通道中重选','Mailbox unavailable · update channel settings'):r.remote?r.assistant?t('AI 私聊已开启','AI chat on'):t('邮件指令已开启','Mail commands on'):t('仅私聊 · 在通道设置开启远程助手','Chat only')}</small></header>
      <div className="om-stream" ref={log} role="log">
        {!rows.length&&<p>{t('从手机给机器人发送一条私聊，消息会出现在这里。','Send a private message to the bot.')}</p>}
        {rows.filter(m=>matches(r.name+name(r))||matches(m.text)).map((m,j)=>
          <article key={j} className={m.incoming?'':'om-self'}>
            <small>{m.incoming?r.name:'onemail'}　{new Date(m.at).toLocaleString()}</small>
            <div>{m.text}</div>
          </article>)}
      </div>
      {(err||inbox.error)&&<p role="alert">{err||inbox.error}</p>}
      <form onSubmit={async e=>{
        e.preventDefault()
        if(!draft.trim()||sending||!r.enabled)return
        wait(true);fail('')
        try{await api.say(r.id,draft);set(old=>({...old,[r.id]:''}));search('')}
        catch(e){fail(String(e))}finally{wait(false)}
      }}>
        <input aria-label={t('回复私聊','Reply')} disabled={sending||!r.enabled} value={draft} maxLength={180} onChange={e=>set({...drafts,[r.id]:e.target.value})} placeholder={t('回复私聊…','Reply…')}/>
        <button disabled={sending||!draft.trim()||!r.enabled} title={t('发送','Send')}><Send size={17}/></button>
      </form>
      <small><LockKeyhole size={12}/> {t('本机加密保存最近 200 条','Last 200 messages encrypted locally')}</small>
    </section>}
  </div>
}

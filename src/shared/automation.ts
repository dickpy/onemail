import type { MessageSummary } from './types'
import { currentText, redactCodes, verificationCodes } from './mailTasks'

export type BotKind = 'feishu' | 'wecom' | 'qq'
export type PairState =
  | { phase: 'starting' | 'failed' | 'expired' }
  | { phase: 'scan'; image: string }
  | { phase: 'verify'; code: string }
  | { phase: 'ready'; appId: string; target: string }

export type ChatLine = { at: number; incoming: boolean; text: string }
export interface AutomationAPI {
  history: (id: string) => Promise<ChatLine[]>
  say: (id: string, text: string) => Promise<void>
  startPair: (kind: BotKind) => Promise<string>
  pairState: (id: string) => Promise<PairState>
  cancelPair: (id: string) => Promise<void>
  savePair: (id: string, name: string, options?: PrivateOptions) => Promise<string>
  saveRoute: (route: Route, secret: string) => Promise<string>
  removeRoute: (id: string) => Promise<void>
  reconnectQQ: (id: string) => Promise<void>
  testRoute: (id: string) => Promise<void>
  parse: (prompt: string) => Promise<{ watch: Watch; name: string; ai: boolean; time?: string; scheduled?: boolean }>
  preview: (
    task: import('./agentSchedule').AgentTaskInput,
    days: number
  ) => Promise<{ hits: Hit[]; count: number; truncated: boolean }>
  retry: (id: string) => Promise<void>
  follow: (id: string, action: 'done' | 'open' | 'later') => Promise<void>
}
export type Trigger = 'mail' | 'change' | 'missing' | 'follow'
export interface Watch {
  kind: Trigger
  from: string
  contains: string
  exclude: string
  dedup: 'message' | 'subject' | 'issue'
  due?: number
  goals: string[]
  filters?: {field:'subject'|'sender'|'snippet'|'content';op:'contains'|'exclude'|'equals'|'starts';value:string}[]
  anyFilter?: boolean
  weekdaysOnly?: boolean
  subject?: string
  all?: boolean
  attachment?: 'any' | 'yes' | 'no'
  analyze?: boolean
}
export type Route = {
  id: string
  kind: BotKind | 'webhook' | 'feishuHook' | 'wecomHook'
  name: string
  appId: string
  target: string
  private: boolean
  assistant?: boolean
  remote: boolean
  accountId: string // Legacy single-mailbox binding
  accountIds?: 'all' | string[]
  summary: boolean
  enabled: boolean
  state?: string
}
export type PrivateOptions = Pick<Route, 'remote' | 'assistant' | 'summary' | 'accountIds'>
export const privateDefaults = {
  remote: true, assistant: true, summary: true, accountIds: 'all'
} as const

export function routeAccounts(route: Route, active: string[]) {
  if (!route.private || !route.remote) return []
  const scope = route.accountIds ?? [route.accountId]
  return scope === 'all' ? active : active.filter(id => scope.includes(id))
}

export interface Hit {
  key: string
  id: string
  accountId: string
  date: number
  subject: string
  snippet: string
  sender: string
  evidence: string[]
  amount?: number
  skip?: string
}
export interface Tracking {
  since: number
  through: number
  seen: string[]
  history: Hit[]
  done?: boolean
  reminded?: number
  amount?: number
}
export function safeMail(m: MessageSummary) {
  return (
    !m.draft &&
    !verificationCodes(m.subject, m.snippet).length &&
    !/验证码|动态口令|密码重置|重置密码|passcode|verification code|password reset|one.time password|sign.in code/i.test(
      m.subject + ' ' + m.snippet
    )
  )
}
export function ruleFromPrompt(prompt: string): Watch {
  const repo = prompt.match(/[\w.-]+\/[\w.-]+|dsh-imagegen/i)?.[0]
  const issue = /github|issue|dsh-imagegen/i.test(prompt)
  const kind = /未收到|收不到|没收到|应收未收|missing/i.test(prompt)
    ? 'missing'
    : /跟进|交期|催办|follow.up/i.test(prompt)
      ? 'follow'
      : /涨价|账单|金额变化|价格变化|price change/i.test(prompt)
        ? 'change'
        : 'mail'
  const from = prompt.match(/[\w.+-]+@[\w.-]+\.\w+/)?.[0] || (issue ? 'notifications@github.com' : '')
  return {
    kind,
    from,
    contains:
      repo ||
      prompt.match(/[“「"]([^”」"]+)[”」"]/)?.[1] ||
      prompt.match(/日报|周报|发票|账单|面试|OpenAI|合同|报价|快递|简历|GitHub|invoice/i)?.[0] ||
      '',
    attachment: /无附件|没有附件|不带附件|不含附件/.test(prompt) ? 'no' : /有附件|带附件|含附件|带有附件/.test(prompt) ? 'yes' : 'any',
    weekdaysOnly:/工作日|周一至周五|weekdays/i.test(prompt),
    exclude: issue ? 'pull request|[pr]|re:|closed #|merged #' : prompt.match(/(?:排除|不包含|忽略)[“「"]?([^，。,；;”」"\s]+)/)?.[1]||'',
    dedup: issue ? 'issue' : 'message',
    goals:
      kind === 'follow'
        ? [/报价/.test(prompt) ? '报价' : '', /交期|交付/.test(prompt) ? '交期' : ''].filter(Boolean)
        : []
  }
}
function terms(value: string) {
  return value
    .toLowerCase()
    .split('|')
    .map((t) => t.trim())
    .filter(Boolean)
}
function proof(goal: string, m: MessageSummary, body: string) {
  const sentences = body
    .split(/[。；;，\n！!?？]|,(?!\d)/)
    .filter(
      (s) =>
        !/(?:待定|待确认|尽快|稍后|明天再|未定|暂无|另行|后续|尚未|再给|再确认|预计提供|请提供|稍晚|确认后|明天提供|届时|will send|pending|tbd)/i.test(
          s
        )
    )
  if (/^(交期|交付周期|发货日期)$/.test(goal))
    return sentences.some(
      (s) =>
        /(?:交期|交付|发货|到货)/.test(s) &&
        /\d+\s*(?:个?工作日|天|周|月|日|[-/.]\d+)|明天发货|周[一二三四五六日]发货/.test(s)
    )
  if (/^(含税)?报价(单)?$/.test(goal))
    return (
      (m.hasAttachments && /报价/.test(m.subject + body) && /附件|附上|详见/.test(body)) ||
      sentences.some((s) => /(报价|含税|单价|合计|价格|[¥￥])/.test(s) && /\d/.test(s))
    )
  return sentences.some(
    (s) =>
      s.toLowerCase().includes(goal.toLowerCase()) &&
      !/^(已?收到|好的|ok)[,， ]*/i.test(s.trim()) &&
      !/将|明天|会发|请|麻烦|稍等/.test(s)
  )
}
export function match(w: Watch, m: MessageSummary): Hit | undefined {
  if (!safeMail(m)) return
  const from = m.from.email.toLowerCase(),
    body = currentText(m.snippet)
  const content = (m.subject + '\n' + body).toLowerCase()
  if (w.from && !terms(w.from).some((addr) => (addr.startsWith('@') ? from.endsWith(addr) : from === addr))) return
  if (w.weekdaysOnly && [0,6].includes(new Date(m.date).getDay())) return
  if (w.filters?.length) {
    const checks=w.filters.map(({field,op,value})=>{
      const source=({sender:from,subject:m.subject,snippet:body,content})[field].toLowerCase()
      const key=value.trim().toLowerCase()
      return op==='equals'?source===key:op==='starts'?source.startsWith(key):op==='exclude'?!source.includes(key):source.includes(key)
    })
    if (!(w.anyFilter ? checks.some(Boolean) : checks.every(Boolean))) return
  }
  if (w.attachment === 'yes' && !m.hasAttachments) return
  if (w.attachment === 'no' && m.hasAttachments) return
  if (w.subject && !terms(w.subject).some(k => m.subject.toLowerCase().includes(k))) return
  const keywords = terms(w.contains)
  if (w.contains && !(w.all ? keywords.every(k => content.includes(k)) : keywords.some(k => content.includes(k)))) return
  if (terms(w.exclude).some((k) => content.includes(k))) return
  if (/^(自动回复|automatic reply|out of office)/i.test(m.subject)) return
  const issue = m.subject.match(/#(\d+)\b/)
  if (w.dedup === 'issue' && (!issue || /^(re|fw|fwd):|pull request|\bPR\s*#|\[PR\]/i.test(m.subject))) return
  const amount = body.match(/(?:[¥￥$]|(?:金额|报价|合计|费用|total|amount)[：:\s]*[¥￥$]?)\s*([\d,]+(?:\.\d+)?)/i)?.[1]
  const key =
    w.dedup === 'issue'
      ? (m.subject.match(/\[([^\]]+)\]/)?.[1] || w.contains) + '#' + issue![1]
      : w.dedup === 'subject'
        ? m.subject.replace(/^((re|fw|回复)[:：]\s*)+/gi, '').toLowerCase()
        : m.messageId || m.id
  return {
    key,
    id: m.id,
    accountId: m.accountId,
    date: m.date,
    subject: redactCodes(m.subject).slice(0, 250),
    sender: from,
    snippet: redactCodes(body).slice(0, 350),
    evidence: w.goals.filter((goal) => proof(goal, m, body)),
    amount: amount ? Number(amount.replaceAll(',', '')) : undefined
  }
}
export function classify(w: Watch, hit: Hit, track: Tracking) {
  if (track.seen.includes(hit.key)) return '重复通知'
  track.seen = [...track.seen.slice(-4999), hit.key]
  if (w.kind === 'change') {
    if (!Number.isFinite(hit.amount)) return '未识别金额'
    const last = track.amount
    track.amount = hit.amount
    if (last === undefined) return '已记录基准金额'
    if (last === hit.amount) return '金额未变化'
    hit.snippet = String(last) + ' → ' + hit.amount + '  ·  ' + hit.snippet
  }
  if (w.kind === 'follow') {
    const before = track.history.flatMap((h) => h.evidence)
    track.history = [...track.history.slice(-99), hit]
    if (!hit.evidence.some((e) => !before.includes(e))) return '已收到回信，仍在等待交付'
  }
  return ''
}
export function newTrack(now = Date.now()): Tracking {
  return { since: now, through: 0, seen: [], history: [] }
}
export function pending(w: Watch, t: Tracking) {
  return w.goals.filter((g) => !t.history.some((h) => h.evidence.includes(g)))
}

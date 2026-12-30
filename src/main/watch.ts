import { z } from 'zod'
import { classify, match, newTrack, pending, ruleFromPrompt, type Hit, type Watch } from '../shared/automation'
import type { AgentTask, AgentTaskInput } from '../shared/agentSchedule'
import { activeAccountIds, agentCanAccess, listMessages } from './db'
import { runAI } from './ai'
import { getSyncStatuses } from './sync'
import { getSettings } from './store'
import { getFolders } from './folders'

export const watchSchema = z.object({
  kind: z.enum(['mail', 'follow', 'missing', 'change']),
  contains: z.string().trim().max(500),
  from: z.string().trim().max(500),
  exclude: z.string().trim().max(500),
  dedup: z.enum(['message', 'issue', 'subject']),
  due: z.number().positive().optional(),
  goals: z.array(z.string().trim().min(1).max(80)).max(12),
  filters:z.array(z.object({field:z.enum(['subject','sender','snippet','content']),op:z.enum(['contains','exclude','equals','starts']),value:z.string().trim().min(1).max(160)})).max(12).optional(),
  anyFilter:z.boolean().optional(),
  weekdaysOnly:z.boolean().optional(),
  subject: z.string().trim().max(500).optional(),
  all: z.boolean().optional(),
  attachment: z.enum(['any','yes','no']).optional(),
  analyze: z.boolean().optional()
})
const schema = z.object({
  watch: watchSchema,
  name: z.string().min(1).max(80),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
  scheduled: z.boolean()
})
export async function parseWatch(prompt: string) {
  if (!prompt.trim() || prompt.length > 2000) throw Error('请填写简短的监控要求')
  const watch = ruleFromPrompt(prompt)
  const fallback = {
    watch,
    name: watch.dedup === 'issue' ? 'GitHub 问题提醒' : prompt.trim().slice(0, 28),
    ai: false,
    scheduled: watch.kind === 'mail' && /简报|早报|定时总结|(?:每天|工作日|每周).*汇总|digest|briefing/i.test(prompt),
    time: (() => {
      const m=prompt.match(/(下午|晚上|上午|早上)?\s*([01]?\d|2[0-3])(?:[:：点时]([0-5]\d)?)/)
      if(!m)return
      return String(+m[2]+(/下午|晚上/.test(m[1]||'')&&+m[2]<12?12:0)).padStart(2,'0')+':'+(m[3]||'00')
    })()
  }
  const ai = getSettings().ai
  if (!ai.channels.length) return fallback
  try {
    const result = await runAI({
      kind: 'ask',
      instruction:
        'Convert this user request to one JSON object only. Use same language for name. No markdown. Format {"name":"short title","time":"08:30","scheduled":false,"watch":{"kind":"mail","from":"","subject":"","contains":"","all":false,"attachment":"any","exclude":"","dedup":"message","goals":[]}}. scheduled=true only for a recurring digest/report. kind mail for new messages, missing for no mail by time, change for changes in money, follow for a specific delivery due. from exact email or @domain only if specified, subject matches subject only, attachment yes with files/no without files/any unrestricted, all=true requires every | separated contains keyword, otherwise any. contains literal substring in subject/snippet, exclude literal substrings, | separates alternatives. For GitHub new issue use notifications@github.com and dedup issue, contains repo name if specified. Other dedup: message or subject. goals are short exact words for follow e.g. 报价,交期. For complex logic use filters:[{"field":"subject","op":"contains","value":"报价"}], field subject/sender/snippet/content, op contains/exclude/equals/starts, anyFilter true for OR, false for AND. Do not duplicate filters in other fields. Set weekdaysOnly true only on weekdays requests. Simple incoming quotes are mail, not follow. Do not invent filters. User: ' +
        prompt
    })
    const out = schema.parse(JSON.parse(result.text.match(/\{[\s\S]*\}/)?.[0] || ''))
    if (watch.dedup === 'issue' && out.watch.kind === 'mail') {
      out.watch.dedup = 'issue'
      out.watch.from = out.watch.from || watch.from
      if (!out.watch.contains || out.watch.contains.toLowerCase() === 'github') out.watch.contains = watch.contains
    }
    return { ...out, time:out.time||fallback.time, ai: true, watch: { ...out.watch, weekdaysOnly:out.watch.weekdaysOnly||watch.weekdaysOnly, due: undefined, analyze: false } }
  } catch {
    return fallback
  }
}
const day = 86400000
function inbox(task: AgentTaskInput, after: number, before: number) {
  return listMessages({ unified: 'inbox', accountId: task.accountId, after, before, limit: 5001, newestFirst: true })
}
export function previewWatch(task: AgentTaskInput, days: number) {
  const now = Date.now(),
    w = task.watch!
  const mails = inbox(task, now - days * day, now + 1)
  const rows = mails
    .slice(0, 5000)
    .reverse()
    .filter(agentCanAccess)
    .map((m) => match(w, m))
    .filter((h): h is Hit => !!h)
  const track = newTrack()
  const hits = rows.filter((h) => !classify(w, h, track))
  if (w.kind === 'missing') {
    const [hour, minute] = task.time.split(':').map(Number)
    hits.length = 0
    for (let i = 0; i < days; i++) {
      const at = new Date(now)
      at.setDate(at.getDate() - i)
      at.setHours(hour, minute, 0, 0)
      const start = new Date(at).setHours(0, 0, 0, 0)
      if (+at > now || !task.days.includes(at.getDay()) || rows.some((h) => h.date >= start && h.date <= +at)) continue
      hits.unshift(missing(task, +at))
    }
  }
  return { count: rows.length, hits: hits.reverse(), truncated: mails.length > 5000 }
}
export function synced(task: AgentTask, at: number) {
  const statuses = getSyncStatuses()
  const ids = activeAccountIds({ accountId: task.accountId })
  return (
    !!ids.length &&
    ids.every(
      (accountId) =>
        statuses.some(
          (s) =>
            s.accountId === accountId &&
            s.state === 'idle' &&
            !!s.lastSyncAt &&
            s.lastSyncAt >= at &&
            Date.now() - s.lastSyncAt < 1800000
        ) && getFolders(accountId).some((f) => f.kind === 'inbox' && agentCanAccess({ accountId, folderPath: f.path }))
    )
  )
}
export function missing(task: AgentTaskInput, date: number): Hit {
  return {
    id: '',
    key: String(date),
    sender: '',
    accountId: task.accountId,
    date,
    subject: task.name,
    snippet: '截至 ' + new Date(date).toLocaleString() + ' 未收到匹配邮件',
    evidence: []
  }
}
export function deadline(task: AgentTask, now: number) {
  const w = task.watch!,
    t = task.track!
  if (w.kind === 'missing' && task.next && task.next <= now) {
    const today = new Date(now).setHours(0, 0, 0, 0)
    if (task.next < today) return { ...missing(task, task.next), skip: '已错过检查日期' }
    if (!synced(task, task.next)) return
    const list = inbox(task, today, now + 1)
    const hit = missing(task, task.next)
    if (list.length > 5000) hit.skip = '邮件数量超过检查范围'
    else if (list.some((m) => agentCanAccess(m) && match(w, m))) hit.skip = '已收到匹配邮件'
    return hit
  }
  if (w.kind === 'follow' && w.due && w.due <= now && !t.reminded && !t.done && synced(task, w.due)) {
    const hit = missing(task, w.due)
    const left = pending(w, t)
    hit.snippet = left.length ? '到期仍在等待：' + left.join('、') : '已找到全部交付线索，请确认完成'
    const last = t.history.at(-1)
    if (last) {
      hit.id = last.id
      hit.accountId = last.accountId
    }
    return hit
  }
}

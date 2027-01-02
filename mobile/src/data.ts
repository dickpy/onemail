export type FileItem = { name: string; path: string; size: number; preview?: string }
export type Letter = {
  thread?: string
  replyTo?: string
  incomplete?: boolean
  id: string
  name: string
  email: string
  subject: string
  body?: string
  html?: string
  inline?: Record<string, string>
  date: number
  unread: boolean
  star: boolean
  files: FileItem[]
  avatar?: string
}
export type Task = {
  id: string
  title: string
  done: boolean
  source?: string
  due?: string
  priority?: boolean
}
export type Rule = {
  id: string
  word: string
  action: 'todo' | 'star' | 'both'
  enabled: boolean
  field?: 'name' | 'subject' | 'all'
  attachments?: boolean
}
export type Channel = {
  id: string
  provider: string
  name: string
  model: string
  base: string
  limit?: number
  temperature?: number
}
export type Settings = {
  accounts: string[]
  model: string
  providers?: Record<string, string>
  active?: string
  channels?: Channel[]
}
export type Attachment = { token?: string; source?: { id: string; path: string }; name: string; size: number }
export type Draft = {
  noSignature?: boolean
  sourceId?: string
  to: string
  cc?: string
  bcc?: string
  subject: string
  body: string
  thread?: string
  attachments?: Attachment[]
}
export type Theme = '云间' | '晨杏' | '松雾'
export const examples =
  import.meta.env.MODE === 'demo' || (import.meta.env.DEV && new URLSearchParams(location.search).has('demo'))
export const DEMO = 'demo@onemail.example'
export const blank: Draft = { to: '', subject: '', body: '' }
export const initialMails = (): Letter[] =>
  [
    [
      '林晓雨',
      '新版首页设计确认',
      '你好，最新的首页设计稿已调整完成，想请你确认。\n\n这次保留了天空背景，缩小了标题和底部图标，增加了橘猫邮差。请在今天 16:00 前确认，方便安排明天的开发。',
      '首页设计说明.txt',
      '本次调整\n\n1. 标题改为 18pt，正文为 14pt。\n2. 橘猫邮差作为助手入口。\n3. 左划退出助手，保留列表位置。',
    ],
    [
      'Rita',
      '品牌拍摄排期',
      '下周二的品牌拍摄时间已确认，上午 10 点在一号摄影棚集合。请带上新的产品样机。',
      '拍摄排期.csv',
      '时间,事项\n10:00,产品静物\n11:00,团队合影\n14:30,外景',
    ],
    ['陈亦', '周五评审会议', '本周五 15:00 进行项目评审，请大家提前整理进度和待决策事项。会议室在三楼。'],
    ['GitHub', 'Pull request #482', 'feat: 优化列表性能并补充单元测试，等待你的审阅。'],
    [
      '王晨',
      '四月报价单',
      '你好，已整理完成本月的项目报价单，详情请查收附件。',
      '四月报价.csv',
      '项目,数量,单价\n印刷,100,12\n快递,2,18',
    ],
    ['Figma', '邀请你查看设计稿', 'Rita 邀请你查看「新版首页 V3.2」的设计，最新改动已在评论中标注。'],
    ['程远', '项目周报', '本周进展如下：完成首页交互，修复移动端显示问题。下周准备首次内部测试。'],
    ['美术馆', '周末预约成功', '您好，您已成功预约本周六 14:00 的展览。请从北门凭预约信息入场。'],
    [
      '周淼',
      '调研访谈纪要',
      '已将昨天的用户反馈整理为三项改进建议。',
      '调研访谈纪要.md',
      '重点反馈\n\n1. 让账号切换更方便。\n2. 可以快速查找最近的文件。\n3. 增加常用回复。',
    ],
    ['顾青', '办公室搬迁安排', '下周一请到新园区办公，门禁将在周日自动开通。'],
    ['罗雨', '合同修订', '修订版本已通过审核，请核对后回复。'],
    [
      '陈亦',
      '产品交流日',
      '本周交流日主题为多邮箱管理，欢迎参加。',
      '交流日议程.txt',
      '14:00 主题分享\n14:40 圆桌讨论\n15:30 茶歇',
    ],
  ].map(([name, subject, body, file, preview], i) => ({
    id: String(i),
    name,
    subject,
    body,
    avatar: i < 8 ? '/face' + i + '.png' : undefined,
    email: 'user' + i + '@example.org',
    date: Date.now() - [3, 31, 53, 83, 180, 255, 300, 455, 1560, 1700, 2600, 3050][i] * 60000,
    unread: i < 3 || i === 4,
    star: i === 5,
    files: file ? [{ name: file, size: new Blob([preview]).size, path: '0', preview }] : [],
  }))

export function dueLabel(time: number) {
  const d = new Date(time)
  const label =
    d.toDateString() === new Date().toDateString() ? '今天' : d.getMonth() + 1 + '月' + d.getDate() + '日'
  return label + ' ' + d.toTimeString().slice(0, 5)
}
export function when(time: number) {
  if (!time) return ''
  const date = new Date(time)
  if (date.toDateString() === new Date().toDateString()) return date.toTimeString().slice(0, 5)
  if (date.getFullYear() !== new Date().getFullYear())
    return date.getFullYear() + '/' + (date.getMonth() + 1) + '/' + date.getDate()
  return date.getMonth() + 1 + '月' + date.getDate() + '日'
}
export function matches(m: Letter, q: string) {
  return [m.name, m.subject, m.email].some((s) => s.toLowerCase().includes(q.trim().toLowerCase()))
}
export function local<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
type Result = { value?: unknown; error?: string }
declare global {
  interface Window {
    Onemail?: { ready?: () => void; request: (seq: number, op: string, raw: string) => void }
    onModelDelta: (seq: number, chunk: string) => void
    onNativeResult: (seq: number, response: Result) => void
    mobileBack?: () => boolean
  }
}
let seq = 0
const callbacks = new Map<number, (r: Result) => void>()
const streams = new Map<number, (v: string) => void>()
window.onModelDelta = (id, chunk) => streams.get(id)?.(chunk)
window.onNativeResult = (id, response) => {
  callbacks.get(id)?.(response)
  callbacks.delete(id)
  streams.delete(id)
}
export function native<T>(op: string, data: object = {}, delta?: (chunk: string) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!window.Onemail) return reject(new Error('请在 Android 安装包内连接真实服务'))
    const id = ++seq
    if (delta) streams.set(id, delta)
    callbacks.set(id, (r) => (r.error ? reject(new Error(r.error)) : resolve(r.value as T)))
    window.Onemail.request(id, op, JSON.stringify(data))
  })
}
export function reply(m: Letter, body = ''): Draft {
  return {
    to: m.replyTo || m.email,
    sourceId: m.id,
    thread: m.thread,
    subject: /^Re:|^回复：/i.test(m.subject) ? m.subject : '回复：' + m.subject,
    body,
  }
}
export function testRule(r: Rule, m: Letter) {
  if (!r.word.trim() || (r.attachments && !m.files.length)) return false
  const fields =
    r.field === 'name'
      ? [m.name, m.email]
      : r.field === 'subject'
        ? [m.subject]
        : [m.name, m.email, m.subject]
  return fields.some((v) => v.toLowerCase().includes(r.word.trim().toLowerCase()))
}
export function day(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function sizeLabel(s: number) {
  if (s < 0) return '大小未知'
  if (s < 1024) return s + ' B'
  if (s < 1024 * 1024) return Math.ceil(s / 1024) + ' KB'
  return (s / 1024 / 1024).toFixed(1) + ' MB'
}

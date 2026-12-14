import type { FlowItem, MessageDetail, MessageSummary } from './types'

export function flowTab(item: FlowItem, now: number) {
  return item.status === 'open' && item.kind === 'waiting' && (!item.dueAt || item.dueAt > now)
    ? 'waiting'
    : item.status
}

const deadline =
  /(?:今天|明天|后天|(?:本|下)?周[一二三四五六日天]|(?:\d{4}年)?\d{1,2}月\d{1,2}日|\d{4}[-/]\d\d?[-/]\d\d?|today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?:\s*(?:上午|下午|晚上|中午|at)?\s*\d{1,2}(?:[:：]\d{2}|点半?|时)(?:\s*[ap]m)?)?|\d{1,2}[:：]\d{2}\s*(?=前|截止)/gi
const automated = /no-?reply|notifications?@|newsletter|mailer-daemon|bounce/i
const request =
  /[?？]|could you|can you|would you|please (?:review|confirm|send|reply|submit|sign)|请.{0,24}(?:确认|回复|答复|提交|签署|审核|选择|告知|发送|告诉我)|能否|麻烦.{0,14}(?:确认|回复|提供)|帮忙|(?:waiting for|awaiting) your (?:reply|response)/i
const action =
  /待付|付款通知|请.{0,36}(?:支付|付款|提交|签署|审批|确认|取件|取书|领取|处理|补交|上传)|截止|即将到期|会议邀请|邀请你|需要.{0,12}操作|action required|payment due|deadline|invitation|please (?:pay|submit|sign|review|complete)|security alert/i
const noReply = /无需回复|不用回复|无须回复|仅供参考|no reply (?:is )?needed|do not reply|for your information only/i
const automaticReply =
  /自动回复|休假通知|外出通知|^automatic reply|out of (?:the )?office|auto.?reply|delivery status notification|read receipt|^已读[:：]/i
const optionalContact =
  /(?:如(?:果)?|若)(?:您|你)?(?:有|需|想|希望|对).{0,46}?(?:请|可|欢迎)(?:直接|随时)?(?:回复|联系|致电|咨询)|\bif you (?:have|need|would like|want).{0,65}?(?:reply|contact|reach out|let us know)\b/i
const codeToken =
  /(?:验证码|安全码|校验码|动态码|确认码|一次性密码|\b(?:verification\s+code|security\s+code|passcode|otp|code)\b)(?:为|是|有效码|is|[\s：:，,。*#【】「」=-]){0,24}(\d{2,4}[ -]\d{2,4}(?:[ -]\d{2})?|[a-z\d]{4,8})(?![a-z\d])|(?<![a-z\d])(\d{3}[ -]\d{3}|\d{4,8})\s*(?:是(?:您|你)的.{0,12}验证码|is (?:your|the) (?:\w+ ){0,4}(?:code|otp|passcode)\b)/gi

export function currentText(value: string) {
  return value
    .split(
      /(?:^|\r?\n)\s*(?:On .+wrote:|在.+写道[:：]|发件人[:：]|From:|>|-{2,}\s*(?:Original Message|原始邮件)|--\s*$)/im
    )[0]
    .trim()
}

export function mailText(mail: Partial<MessageDetail>) {
  return (
    mail.text ||
    mail.html
      ?.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<blockquote\b[\s\S]*?<\/blockquote>/gi, ' ')
      .replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ') ||
    mail.snippet ||
    ''
  ).trim()
}

export function verificationCodes(subject: string, text: string) {
  const source = `${/^(?:re|fwd?|转发|回复)[:：]/i.test(subject) ? '' : subject}\n${currentText(text)}`
  const candidates = new Set<string>()
  for (const match of source.matchAll(codeToken)) {
    if (
      /^code\b/i.test(match[0]) &&
      !/login|sign.in|authenticat|verif|security|one.time|passcode|expires|valid for|your code/i.test(source)
    )
      continue
    const value = (match[1] || match[2]).replace(/[\s-]/g, '')
    if (/\d/.test(value) && value.length <= 8) candidates.add(value)
  }
  return [...candidates]
}

export function redactCodes(text: string) {
  return text.replace(codeToken, (match, direct, reverse) => {
    const code = direct || reverse
    return /\d/.test(code) ? match.replace(code, '••••••') : match
  })
}

export function oneTimeCode(mail: Pick<MessageSummary, 'subject'>, text: string) {
  return verificationCodes(mail.subject, text)[0]
}

export function promiseText(text: string) {
  return currentText(text)
    .split(/[\n。！!？?]/)
    .find((line) =>
      /(?:我(?:们)?(?:会|将|来)|稍后|明天|本周内|下班前).{0,28}(?:发给|发送|提供|整理|交付|处理|回复|补交|提交)|\b(?:I|we)(?:'ll| will) (?:send|follow up|get back|provide|deliver|submit)/i.test(
        line
      )
    )
    ?.trim()
    .slice(0, 120)
}

export function isAutomatic(mail: Pick<MessageSummary, 'subject' | 'from'>) {
  return automated.test(mail.from.email) || automaticReply.test(mail.subject)
}

export function expectsResponse(subject: string, text: string) {
  const content = `${subject} ${actionableText(text)}`
  return (
    !noReply.test(content) && (request.test(content) || /报价确认|等待答复|请审阅|feedback requested/i.test(subject))
  )
}

function actionableText(text: string) {
  return currentText(text)
    .split(/(?<=[。！？!?；;]|\.\s)|\n/)
    .filter((line) => !optionalContact.test(line))
    .join('\n')
}

export function parseMailDate(value: string, sentAt: number) {
  const when = new Date(sentAt)
  const iso = value.match(/(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?/)
  const monthDay = value.match(/(\d{1,2})月(\d{1,2})日/)
  const day = value.match(/(下|本)?周([一二三四五六日天])|monday|tuesday|wednesday|thursday|friday|saturday|sunday/i)
  if (iso || monthDay) {
    const year = iso ? Number(iso[1]) : when.getFullYear()
    const month = Number(iso?.[2] ?? monthDay?.[1])
    const date = Number(iso?.[3] ?? monthDay?.[2])
    const rollover = !iso && when.getMonth() === 11 && month === 1
    when.setFullYear(year + Number(rollover), month - 1, date)
    if (when.getDate() !== date || when.getMonth() !== month - 1) return undefined
  } else if (day) {
    const target = day[2]
      ? '日一二三四五六'.indexOf(day[2].replace('天', '日'))
      : ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(day[0].slice(0, 3).toLowerCase())
    const difference = ((target + 6) % 7) - ((when.getDay() + 6) % 7)
    when.setDate(when.getDate() + difference + (day[1] === '下' || (!day[1] && difference < 0) ? 7 : 0))
  } else if (/后天/.test(value)) when.setDate(when.getDate() + 2)
  else if (/明天|tomorrow/i.test(value)) when.setDate(when.getDate() + 1)
  const clock = value.match(/(\d{1,2})(?:[:：](\d{2})|点(半)?|时)\s*(?:[ap]m)?/i)
  let hour = Number(clock?.[1] ?? 23)
  const minute = clock ? Number(clock[2] ?? (clock[3] ? 30 : 0)) : 59
  if (/下午|晚上|中午|pm/i.test(value) && hour < 12) hour += 12
  if (/上午|am/i.test(value) && hour === 12) hour = 0
  if (hour > 23 || minute > 59) return undefined
  when.setHours(hour, minute, 0, 0)
  return Number.isFinite(when.getTime()) ? when.getTime() : undefined
}

export function mailTasks(mail: MessageSummary, body?: string) {
  const latest = actionableText(body || mail.snippet || '')
  const content = `${mail.subject} ${latest}`.slice(0, 6000)
  const quote = [...content.matchAll(deadline)].find(
    (match) =>
      /^\s*(?:之?前|截止|以前|到期|为止)/.test(content.slice(match.index + match[0].length)) ||
      /(?:截止(?:时间)?|最晚|不晚于|due|by)\s*[:：]?\s*$/i.test(
        content.slice(Math.max(0, match.index - 15), match.index)
      )
  )?.[0]
  const dueAt = quote && parseMailDate(quote, mail.date)
  const due = dueAt
    ? new Date(dueAt).toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      })
    : undefined
  const passive =
    mail.draft ||
    /无需操作|no action (?:is )?required|仅供参考|无需处理/i.test(content) ||
    automaticReply.test(mail.subject) ||
    Boolean(oneTimeCode(mail, latest))
  const reply =
    !passive &&
    !mail.answered &&
    !isAutomatic(mail) &&
    !/退订|unsubscribe|取件码|取书|凭.{1,8}领取/i.test(content) &&
    expectsResponse(mail.subject, latest)
  const requiresAction = !passive && (action.test(content) || /取件码|取货码/.test(content))
  return { due, dueAt: dueAt || undefined, quote, reply, requiresAction }
}

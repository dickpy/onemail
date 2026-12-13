import type { MessageDetail, MessageSummary } from './types'

const deadline = /(?:今天|明天|后天|本周[一二三四五六日]|(?:下)?周[一二三四五六日]|\d{1,2}月\d{1,2}日|\d{4}[-/]\d\d?[-/]\d\d?|today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?:\s*(?:上午|下午|晚上|at)?\s*\d{1,2}(?:[:：]\d{2}|点半?|时)(?:\s*[ap]m)?)?|\d{1,2}[:：]\d{2}\s*(?=前|截止)/i
const automated = /no-?reply|notifications?@|newsletter|mailer-daemon|bounce/i
const request = /[?？]|could you|can you|would you|please (?:review|confirm|send|reply|submit|sign)|请.{0,20}(?:确认|回复|答复|提交|签署|审核|选择)|能否|麻烦|帮忙|waiting for your (?:reply|response)|awaiting your (?:reply|response)/i
const action = /待付|付款通知|请.*(?:支付|付款|提交|签署|审批|确认|取件|处理)|截止|到期|会议邀请|邀请你|需要.*操作|action required|payment due|deadline|invitation|please (?:pay|submit|sign|review|complete)|security alert/i

function withoutQuotedReply(value: string): string {
  return value.split(/\n\s*(?:On .+wrote:|在.+写道[:：]|发件人[:：]|From:)/i)[0]
}

function absoluteDeadline(match: string, reference: Date): string {
  const time = match.match(/(?:上午|下午|晚上|at)?\s*(\d{1,2})(?:[:：](\d{2})|点半?|时)?(?:\s*([ap]m))?/i)
  let hour = time ? Number(time[1]) : undefined
  const minute = Number(time?.[2] ?? 0)
  if (hour != null) {
    if (/下午|晚上|pm/i.test(match) && hour < 12) hour += 12
    if (/上午|am/i.test(match) && hour === 12) hour = 0
  }
  const stamp = `${hour == null ? '' : ` ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`}`
  const date = new Date(reference)
  date.setHours(0, 0, 0, 0)
  if (/后天/.test(match)) date.setDate(date.getDate() + 2)
  else if (/明天|tomorrow/i.test(match)) date.setDate(date.getDate() + 1)
  else if (!/今天|today/i.test(match)) {
    const monthDay = match.match(/(\d{1,2})\s*月\s*(\d{1,2})/i)
    const iso = match.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/i)
    if (iso) date.setFullYear(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
    else if (monthDay) date.setMonth(Number(monthDay[1]) - 1, Number(monthDay[2]))
    else return match
  }
  return `${date.getMonth() + 1}月${date.getDate()}日${stamp}`
}

export function mailTasks(mail: MessageSummary, body?: string) {
  const content = withoutQuotedReply(`${mail.subject} ${body || mail.snippet}`).slice(0, 3000)
  const dates = [...content.matchAll(new RegExp(deadline,'gi'))]
  const dueMatch = dates.find(match => /^\s*(?:之?前|截止|以前|到期|为止)/.test(content.slice(match.index! + match[0].length)) ||
    /(?:截止(?:时间)?|最晚|不晚于|due|by)\s*[:：]?\s*$/i.test(content.slice(Math.max(0,match.index! - 15),match.index)))?.[0]
  const reference = new Date(Number.isFinite(mail.date) ? mail.date : Date.now())
  const due = dueMatch ? absoluteDeadline(dueMatch, reference) : undefined
  const explicitlyNoReply = /无需回复|不用回复|无须回复|仅供参考|无需操作|no reply (?:is )?needed|for your information only|no action (?:is )?required/i.test(content)
  const reply = !mail.answered && !mail.draft && !automated.test(mail.from.email) &&
    !explicitlyNoReply && !/unsubscribe|退订|发送成功|验证码|login code|verification code/i.test(content) && request.test(content)
  const requiresAction = !mail.draft && !explicitlyNoReply && action.test(content)
  return { due, reply, requiresAction }
}

export function mailText(mail: Partial<MessageDetail>) {
  return (mail.text || mail.html?.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ') || mail.snippet || '').trim()
}

export function oneTimeCode(mail: MessageSummary, text: string) {
  return `${mail.subject} ${withoutQuotedReply(text)}`.match(/(?:code|验证码|verification|passcode|otp|动态码)[^A-Z0-9]{0,20}([A-Z0-9](?:[A-Z0-9 -]{2,10}[A-Z0-9]))(?![A-Z0-9])/i)?.[1]?.replace(/[\s-]/g, '')
}

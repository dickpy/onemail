import type { MessageDetail, MessageSummary } from './types'

const deadline = /(?:今天|明天|后天|本周[一二三四五六日]|(?:下)?周[一二三四五六日]|\d{1,2}月\d{1,2}日|\d{4}[-/]\d\d?[-/]\d\d?|today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?:\s*(?:上午|下午|晚上|at)?\s*\d{1,2}(?:[:：]\d{2}|点半?|时)(?:\s*[ap]m)?)?|\d{1,2}[:：]\d{2}\s*(?=前|截止)/i
const automated = /no-?reply|notifications?@|newsletter|mailer-daemon|bounce/i
const request = /[?？]|could you|can you|would you|please|kindly|请|能否|麻烦|帮忙|确认|回复我/i
const action = /待付|付款通知|请.*(?:支付|付款|提交|签署|审批|确认|取件|处理)|截止|到期|会议邀请|邀请你|需要.*操作|action required|payment due|deadline|invitation|please (?:pay|submit|sign|review|complete)|security alert/i

export function mailTasks(mail: MessageSummary, body?: string) {
  const content = `${mail.subject} ${body || mail.snippet}`.slice(0, 3000).split(/\n(?:On .+wrote:|发件人[：:]|>)/i)[0]
  const dates = [...content.matchAll(new RegExp(deadline,'gi'))]
  const due = dates.find(match => /^\s*(?:之?前|截止|以前|到期|为止)/.test(content.slice(match.index! + match[0].length)) ||
    /(?:截止(?:时间)?|最晚|不晚于|due|by)\s*[:：]?\s*$/i.test(content.slice(Math.max(0,match.index! - 15),match.index)))?.[0]
  const reply = !mail.answered && !mail.draft && !automated.test(mail.from.email) &&
    !/无需回复|不用回复|no reply (?:is )?needed/i.test(content) && request.test(content)
  const requiresAction = !mail.draft && action.test(content)
  return { due, reply, requiresAction }
}

export function mailText(mail: Partial<MessageDetail>) {
  return (mail.text || mail.html?.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ') || mail.snippet || '').trim()
}

export function oneTimeCode(mail: MessageSummary, text: string) {
  return `${mail.subject} ${text}`.match(/(?:code|验证码|verification|passcode|otp|动态码)[^\d]{0,20}(\d{4,8})\b/i)?.[1]
}

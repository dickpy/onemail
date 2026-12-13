import type { Address, CoreInfoData, MessageDetail, MessageSummary } from './types'
import { mailTasks, mailText } from './mailTasks'

const otpPattern = /(?:验证码|校验码|动态码|确认码|code|passcode|verification|otp)[^A-Z0-9]{0,24}([A-Z0-9](?:[A-Z0-9 -]{2,10}[A-Z0-9]))(?![A-Z0-9])/gi
const amountPattern = /(?:[¥￥]\s*[\d,]+(?:\.\d{1,2})?|\$\s*[\d,]+(?:\.\d{1,2})?|€\s*[\d,]+(?:\.\d{1,2})?|\d[\d,.]*\s*(?:元|人民币|美元|USD|EUR|CNY))/gi
const invoicePattern = /(电子发票|发票|收据|账单|invoice|receipt|billing|payment|amount due)/i
const contractPattern = /(合同|协议|contract|agreement|proposal|报价|quotation)/i
const parcelPattern = /(取件码|取货码|快递|包裹|驿站|丰巢|菜鸟|pickup code|parcel|package|parcel locker)/i
const parcelCodePattern = /(?:取件码|取货码|提货码|pickup code)[：:\s]*([A-Za-z0-9][A-Za-z0-9 -]{2,18})/i
const meetingPattern = /(会议|评审|邀请|meeting|invite|conference|calendar|预约)/i
const urlPattern = /https?:\/\/[^\s<>"']+/gi

function clean(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function normalizedCode(value: string): string {
  return value.replace(/[\s-]/g, '')
}

function visibleBody(mail: Partial<MessageDetail | MessageSummary>): string {
  if ('text' in mail || 'html' in mail) {
    return mailText(mail as Partial<MessageDetail>)
  }
  return `${mail.subject ?? ''}\n${mail.snippet ?? ''}`
}

function withoutQuotedReply(value: string): string {
  return value
    .split(/\n\s*(?:On .+wrote:|在.+写道[:：]|发件人[:：]|From:)/i)[0]
    .replace(/<blockquote\b[\s\S]*?<\/blockquote>/gi, ' ')
}

function detectOtp(body: string, subject: string): string | undefined {
  const content = `${subject}\n${body.slice(0, 12_000)}`
  const candidates: { value: string; index: number }[] = []
  for (const match of content.matchAll(otpPattern)) {
    const raw = normalizedCode(match[1] ?? '')
    if (raw.length < 4 || raw.length > 8 || !/\d/.test(raw) || /^(?:19|20)\d{2}$/.test(raw)) continue
    candidates.push({ value: raw, index: match.index ?? 0 })
  }
  const unique = [...new Map(candidates.map((item) => [item.value, item])).values()]
  if (unique.length !== 1) return undefined
  return unique[0].value
}

function detectAmount(body: string): string | undefined {
  const values = [...body.matchAll(amountPattern)].map((match) => clean(match[0]))
  return [...new Set(values)].length === 1 ? values[0] : undefined
}

function detectInvoiceNumber(body: string): string | undefined {
  return body.match(/(?:发票号码|发票号|invoice\s*(?:no|number|#))\s*[:：#]?\s*([A-Z0-9-]{6,24})/i)?.[1]
}

function detectInvoiceDate(body: string): string | undefined {
  return body.match(/(?:开票日期|invoice date)\s*[:：]?\s*((?:19|20)\d{2}[-/.年]\d{1,2}[-/.月]\d{1,2}日?)/i)?.[1]
}

function parseIcsEvent(text: string, organizer?: Address): CoreInfoData['event'] | undefined {
  const unfolded = text.replace(/\r?\n[ \t]/g, '')
  const event = unfolded.match(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/i)?.[1]
  if (!event) return undefined
  const field = (name: string) => {
    const match = event.match(new RegExp(`^${name}((?:;[^:]*)?):(.*)$`, 'mi'))
    return match ? { params: match[1], value: match[2].trim() } : undefined
  }
  const timeZoneFor = (name: 'DTSTART' | 'DTEND') => field(name)?.params.match(/TZID=([^;:]+)/i)?.[1]
  const zonedTime = (parts: number[], timeZone?: string): number => {
    const [year, month, day, hour, minute, second] = parts
    const guess = Date.UTC(year, month - 1, day, hour, minute, second)
    if (!timeZone) return guess
    const offset = (instant: number) => {
      const values = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
      }).formatToParts(new Date(instant)).map((item) => [item.type, item.value]))
      return Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day),
        Number(values.hour), Number(values.minute), Number(values.second)) - instant
    }
    let result = guess - offset(guess)
    result = guess - offset(result)
    return result
  }
  const parseDate = (name: 'DTSTART' | 'DTEND'): number | undefined => {
    const value = field(name)?.value
    if (!value) return undefined
    const match = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/)
    if (!match) return undefined
    const [, year, month, day, hour = '0', minute = '0', second = '0', zulu] = match
    return zulu
      ? Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second))
      : zonedTime([Number(year), Number(month), Number(day), Number(hour), Number(minute), Number(second)], timeZoneFor(name))
  }
  const start = parseDate('DTSTART')
  if (!start) return undefined
  const timeZone = timeZoneFor('DTSTART')
  return {
    title: field('SUMMARY')?.value || '',
    start,
    end: parseDate('DTEND') ?? start + 60 * 60_000,
    location: field('LOCATION')?.value,
    organizer,
    invitationId: field('UID')?.value || field('RECURRENCE-ID')?.value,
    timeZone,
    cancelled: /(?:^STATUS:CANCELLED$|^METHOD:CANCEL$)/im.test(unfolded)
  }
}

function isForeign(mail: Partial<MessageDetail | MessageSummary>, body: string): boolean {
  const text = `${mail.subject ?? ''} ${body}`.slice(0, 4_000)
  const han = (text.match(/[\u3400-\u9fff]/g) ?? []).length
  const latin = (text.match(/[A-Za-z]/g) ?? []).length
  return latin >= 48 && han < latin * 0.18
}

function attachmentMatches(mail: Partial<MessageDetail>, pattern: RegExp): string[] {
  return (mail.attachments ?? []).filter((item) => pattern.test(`${item.filename} ${item.contentType}`)).map((item) => item.id)
}

export function coreInfo(mail: Partial<MessageDetail | MessageSummary>): CoreInfoData | undefined {
  const subject = mail.subject ?? ''
  const body = withoutQuotedReply(visibleBody(mail))
  const detail = mail as Partial<MessageDetail>
  const attachments = detail.attachments ?? []
  const ics = detail.calendarText
  if (ics) {
    const event = parseIcsEvent(ics, 'from' in mail ? mail.from as Address : undefined)
    if (event) {
      return {
        kind: 'meeting',
        value: event.title || subject,
        details: [event.timeZone].filter((item): item is string => Boolean(item)),
        attachmentIds: [],
        links: [],
        event,
        confidence: 1
      }
    }
  }

  const otp = detectOtp(body, subject)
  if (otp) {
    const expiry = body.match(/(?:有效(?:期|时间)?|expires?(?:\s+in)?)[^\d]{0,16}(\d{1,3}\s*(?:分钟|小时|min(?:ute)?s?|hours?))/i)?.[1]
    return {
      kind: 'otp',
      value: otp.replace(/(\d{3})(\d{3})/, '$1 $2'),
      copyValue: otp,
      details: expiry ? [clean(expiry)] : [],
      attachmentIds: [],
      links: [],
      confidence: 0.98
    }
  }

  const invoiceAttachments = attachmentMatches(detail, /invoice|receipt|发票|收据/i)
  const invoiceFiles = attachments.filter((item) => /\.(?:pdf|ofd|xml)$/i.test(item.filename) || /pdf|ofd|xml/.test(item.contentType))
  if (invoicePattern.test(`${subject}\n${body}`) || invoiceAttachments.length) {
    const amount = detectAmount(body)
    const invoiceNumber = detectInvoiceNumber(body)
    const invoiceDate = detectInvoiceDate(body)
    const ids = [...new Set([...invoiceAttachments, ...invoiceFiles.map((item) => item.id)])].slice(0, 12)
    return {
      kind: 'invoice',
      value: amount || invoiceNumber || '',
      details: [invoiceNumber, invoiceDate].filter((item): item is string => Boolean(item)),
      attachmentIds: ids,
      links: [...body.matchAll(urlPattern)].map((match) => match[0]).slice(0, 3),
      confidence: amount && ids.length ? 0.98 : 0.84
    }
  }

  if (parcelPattern.test(`${subject}\n${body}`)) {
    const code = body.match(parcelCodePattern)?.[1]?.trim()
    const pickup = body.match(/(?:驿站|门店|服务中心)[：:\s]*([^\n，。]{2,30})/i)?.[1]
    return {
      kind: 'parcel',
      value: code || '',
      copyValue: code ? normalizedCode(code) : undefined,
      details: pickup ? [clean(pickup)] : [],
      attachmentIds: [],
      links: [...body.matchAll(urlPattern)].map((match) => match[0]).slice(0, 1),
      confidence: code ? 0.97 : 0.8
    }
  }

  if (meetingPattern.test(`${subject}\n${body}`) && mailTasks(mail as MessageSummary, body).due) {
    const due = mailTasks(mail as MessageSummary, body).due
    return {
      kind: 'meeting',
      value: due || subject,
      details: [],
      attachmentIds: [],
      links: [...body.matchAll(urlPattern)].map((match) => match[0]).slice(0, 2),
      confidence: 0.66
    }
  }

  const contractAttachments = attachmentMatches(detail, /contract|agreement|合同|协议|报价/i)
  if (contractPattern.test(subject) || contractAttachments.length) {
    const ids = contractAttachments.length ? contractAttachments : attachments
      .filter((item) => /\.(?:pdf|docx?|odt)$/i.test(item.filename))
      .map((item) => item.id)
    return {
      kind: 'contract',
      value: contractAttachments.map((id) => attachments.find((item) => item.id === id)?.filename).filter(Boolean)[0]
        || subject || '',
      details: ids.map((id) => attachments.find((item) => item.id === id)?.filename).filter((item): item is string => Boolean(item)).slice(0, 2),
      attachmentIds: ids.slice(0, 8),
      links: [],
      confidence: 0.88
    }
  }

  const task = mailTasks(mail as MessageSummary, body)
  if (task.reply || task.requiresAction) {
    return {
      kind: 'request',
      value: task.due || subject || '',
      details: task.due ? [mail.from?.name || mail.from?.email || ''] : [],
      attachmentIds: [],
      links: [],
      confidence: task.due ? 0.85 : 0.7
    }
  }

  if (mail.category === 'Newsletters' || mail.listUnsubscribe) {
    return {
      kind: 'digest',
      value: mail.from?.name || subject,
      details: [],
      attachmentIds: [],
      links: [],
      confidence: 0.8
    }
  }

  if (isForeign(mail, body)) {
    return {
      kind: 'foreign',
      value: subject || mail.from?.email || '',
      details: [],
      attachmentIds: [],
      links: [],
      confidence: 0.72
    }
  }
  return undefined
}

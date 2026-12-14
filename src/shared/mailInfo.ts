import type { Attachment, CoreInfoData, MessageDetail, MessageSummary } from './types'
import { currentText, mailTasks, mailText, parseMailDate, verificationCodes } from './mailTasks'
import { parseInvitation } from './invitation'

const invoiceTerm = /发票|电子票据|收据|账单|\b(?:invoice|receipt|billing statement)s?\b/i
const agreement = /合同|协议|签约|\b(?:contract|agreement|nda)\b/i
const invoiceFormat = /\.(?:pdf|ofd|xml)$/i
const money =
  /(?:[¥￥$€£]|USD|EUR|CNY|RMB|人民币)\s*[\d,]+(?:\.\d{1,2})?|\d[\d,]*(?:\.\d{1,2})?\s*(?:元|人民币|美元|USD|EUR|CNY)/gi

export function displayAmount(value: string) {
  return value.replace(/^(?:人民币|CNY|RMB|￥)\s*/i, '¥').replace(/^([\d,.]+)\s*元$/, '¥$1')
}

function evidenceLinks(mail: Partial<MessageDetail>, body: string, match: RegExp) {
  const candidates: string[] = []
  const html = (mail.html || '').split(/<blockquote/i)[0]
  for (const link of html.matchAll(/<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = link[2].replace(/<[^>]+>/g, ' ').trim()
    if (match.test(label) || match.test(link[1])) candidates.push(link[1].replace(/&amp;/g, '&'))
  }
  for (const link of body.matchAll(/https?:\/\/[^\s<>"'。；，）]+/gi)) {
    const prefix =
      body
        .slice(Math.max(0, link.index - 30), link.index)
        .split(/[\n。;；，]/)
        .pop() || ''
    if (match.test(prefix) || match.test(link[0])) candidates.push(link[0].replace(/[.,;)]$/, ''))
  }
  return [...new Set(candidates)].filter(
    (link) => URL.canParse(link) && !new URL(link).username && !/unsubscribe|退订|privacy|preferences/i.test(link)
  )
}

function invoiceInfo(mail: MessageSummary, body: string, files: Attachment[]): CoreInfoData | undefined {
  const exact = files.filter(
    (file) => invoiceFormat.test(file.filename) && /发票|收据|票据|invoice|receipt|fapiao|^dzfp/i.test(file.filename)
  )
  const explicit =
    invoiceTerm.test(mail.subject) || /(?:电子发票|开票日期|价税合计|invoice (?:number|total)|your invoice)/i.test(body)
  if (!exact.length && !explicit) return
  const possible = files.filter((file) => invoiceFormat.test(file.filename) && !agreement.test(file.filename))
  const targets = exact.length
    ? exact
    : possible.length === 1 || possible.every((file) => /^\d+[.]/.test(file.filename))
      ? possible
      : []
  const urls = evidenceLinks(
    mail,
    body,
    /(?:领取|下载|查收|查看|获取)(?:电子|数电)?(?:发票|票据|收据)|(?:发票|票据|收据)(?:链接|下载|查看)|(?:view|download|get)\s+(?:your\s+)?(?:invoice|receipt)|\/(?:invoices?|receipts?|fapiao)(?:[/?#._-]|$)/i
  )
  const total = body.match(
    /(?:价税合计|含税金额|发票金额|实付金额|合计金额|grand total|amount due|total)[^\d\n]{0,15}[\d,]+(?:\.\d{1,2})?\s*(?:元|美元|USD|EUR|CNY)?/i
  )?.[0]
  const amounts = [...new Set((total || body).match(money)?.map((value) => value.trim()) || [])]
  const value = amounts.length === 1 ? amounts[0] : ''
  const invoiceNumber = body.match(
    /(?:发票号码|发票号|invoice\s*(?:no\.?|number|#))\s*[:：#]?\s*([A-Z0-9-]{6,30})/i
  )?.[1]
  const invoiceDate = body
    .match(/(?:开票日期|invoice date)\s*[:：]?\s*(\d{4}\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}\s*日?)/i)?.[1]
    ?.replace(/\s/g, '')
  const issuer = body.match(/(?:销售方(?:名称)?|开票方|开票单位|issued by)\s*[:：]\s*([^，。\n]{2,64})/i)?.[1]
  if (!targets.length && !urls.length && !value && !invoiceNumber) return
  return {
    kind: 'invoice',
    value,
    quote: value || invoiceNumber,
    invoiceDate,
    invoiceNumber,
    details: [issuer || mail.from.name || mail.from.email],
    attachmentIds: targets.map((file) => file.id),
    links: urls,
    confidence: 0.96
  }
}

export function* cardCandidates(mail: MessageSummary): Generator<CoreInfoData> {
  const detail = mail as Partial<MessageDetail>
  const body = currentText(mailText(detail)).slice(0, 24000)
  const subject = mail.subject || ''
  const files = (detail.attachments || []).filter((file) => !file.inline)
  const empty = { attachmentIds: [], details: [], links: [], confidence: 1 }
  const event = detail.calendarText && parseInvitation(detail.calendarText, mail.from)
  if (event) {
    const links = evidenceLinks(
      mail,
      `${event.location || ''}\n${body}\n${detail.calendarText}`,
      /入会|参会|加入会议|会议链接|join|meet\.google|zoom\.|teams\.|meeting\.tencent|webex/i
    )
    yield { ...empty, kind: 'meeting', value: event.title || subject, links, event }
  }
  const pickup = body.match(
    /(?:取件码|取货码|提货码|pickup code)\s*(?:为|是|is)?\s*[:：]?\s*([A-Za-z0-9]+(?:[- ][A-Za-z0-9]+){0,3})/i
  )?.[1]
  if (pickup && /\d/.test(pickup) && pickup.length >= 3 && pickup.length <= 20) {
    const site = body.match(
      /(?:送达|到达|存放在|已放在|位于)\s*([^，。\n]{2,32}(?:驿站|快递柜|服务台|自提点|门店))/
    )?.[1]
    yield {
      ...empty,
      kind: 'parcel',
      value: pickup,
      quote: pickup,
      copyValue: pickup,
      details: [site || mail.from.name || mail.from.email]
    }
  }
  const codes = verificationCodes(subject, body)
  if (codes.length) {
    const minutes = Number(
      body
        .match(
          /(\d{1,3})\s*(?:分钟|min(?:ute)?s?\b)(?:之?内)?(?:有效|后过期)|(?:有效期(?:为)?|valid for|expires? in)\s*(\d{1,3})\s*(?:分钟|min(?:ute)?s?\b)/i
        )
        ?.slice(1)
        .find(Boolean)
    )
    const code = codes.length === 1 ? codes[0] : undefined
    yield {
      ...empty,
      kind: 'otp',
      value: code?.replace(/^(\d{3})(\d{3})$/, '$1 $2') || '',
      copyValue: code,
      codes,
      details: [mail.from.name || mail.from.email].filter(Boolean),
      expiresAt: minutes && /有效|过期|valid|expires?/i.test(body) ? mail.date + minutes * 60000 : undefined
    }
  }
  const invoice = invoiceInfo(mail, body, files)
  if (invoice) yield invoice
  const task = mailTasks(mail, body)
  const invite = /(?:会议邀请|邀请.{0,10}参[加会]|meeting invitation|invitation to|会议时间)/i.test(
    `${subject} ${body}`
  )
  if (invite && !event) {
    const quote = body.match(
      /(?:今天|明天|后天|(?:本|下)?周[一二三四五六日]|(?:\d{4}年)?\d{1,2}月\d{1,2}日|\d{4}-\d{1,2}-\d{1,2}|today|tomorrow)\s*(?:周[一二三四五六日])?\s*(?:上午|下午|晚上|at)?\s*(?:\d{1,2}(?:[:：]\d{2}|点半?)|[一二三四五六七八九十两]{1,2}点半?)(?:\s*[ap]m)?/i
    )?.[0]
    const time = quote?.replace(/(十一|十二|[一二三四五六七八九十两])点/, (_, number: string) => {
      const hour = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'].indexOf(
        number.replace('两', '二')
      )
      return `${hour}点`
    })
    const place = body.match(/(?:会议地点|地点|位置|location)\s*(?:是|为|[:：])\s*([^，。\n;；]{2,80})/i)?.[1]
    if (time && parseMailDate(time, mail.date))
      yield {
        ...empty,
        kind: 'meeting',
        value: time,
        quote,
        confidence: 0.75,
        details: place && !/^http/i.test(place) ? [place] : [],
        links: evidenceLinks(
          mail,
          body,
          /入会|参会|加入会议|会议链接|join meeting|meet\.google|zoom\.|teams\.|meeting\.tencent|webex/i
        )
      }
  }
  const named = files.filter((file) => agreement.test(file.filename))
  const contracts = named.length
    ? named
    : agreement.test(subject)
      ? files.filter((file) => /\.(?:pdf|docx?|odt|txt)$/i.test(file.filename))
      : []
  const preferContract = agreement.test(subject) || !task.reply
  if (contracts.length && preferContract) {
    yield { ...empty, kind: 'contract', value: contracts[0].filename, attachmentIds: contracts.map((file) => file.id) }
  }
  if (mail.category === 'Newsletters' || mail.listUnsubscribe)
    yield { ...empty, kind: 'digest', value: mail.from.name || mail.from.email }
  if (/(取件|签收|已送达|派送中|待领取)/.test(body) && /快递|包裹|驿站|丰巢/.test(subject + body)) {
    const value = body.match(/[^，。\n]{0,20}(?:已签收|已送达|派送中|待领取)[^，。\n]{0,20}/)?.[0]
    if (value) yield { ...empty, kind: 'parcel', value, quote: value }
  }
  if (!mail.completed && !mail.answered && (task.dueAt || task.reply || task.requiresAction)) {
    const ask = body
      .split(/[\n。！？!?]/)
      .find((line) => /请|麻烦|需要|能否|could you|please|can you/i.test(line))
      ?.trim()
    if (task.dueAt || ask)
      yield {
        ...empty,
        kind: 'request',
        value: task.due || ask?.slice(0, 80) || '',
        quote: task.quote || ask,
        details: ask && task.due ? [ask.slice(0, 90)] : []
      }
  }
  if (contracts.length && !preferContract) {
    yield { ...empty, kind: 'contract', value: contracts[0].filename, attachmentIds: contracts.map((file) => file.id) }
  }
  const latin = (body.match(/[A-Za-z]/g) || []).length
  if (!codes.length && latin >= 48 && (body.match(/[\u3400-\u9fff]/g) || []).length < latin * 0.18) {
    yield { ...empty, kind: 'foreign', value: 'English', confidence: 0.8 }
  }
}

export function coreInfo(mail: MessageSummary): CoreInfoData | undefined {
  if (mail.cardPreference === 'none') return
  let first: CoreInfoData | undefined
  for (const info of cardCandidates(mail)) {
    first ??= info
    if (!mail.cardPreference || info.kind === mail.cardPreference) return info
  }
  return first
}

export function invoiceFor(mail: MessageSummary) {
  const body = currentText(mailText(mail)).slice(0, 24000)
  return invoiceInfo(
    mail,
    body,
    (mail.attachments || []).filter((file) => !file.inline)
  )
}

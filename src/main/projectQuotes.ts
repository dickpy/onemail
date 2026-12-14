import type { MailRange, ProjectQuote } from '../shared/types'
import { currentText, mailText, redactCodes } from '../shared/mailTasks'
import { activeAccountIds, getMessage } from './db'

const price =
  /(?:含税(?:总价|报价|合计|金额|价)|价税合计|total (?:including|incl\.?) (?:tax|vat)|tax[- ]inclusive (?:total|price))\s*[:：为]?\s*((?:[¥￥$€£]|USD|EUR|CNY|RMB|人民币)\s*[\d,]+(?:\.\d{1,2})?|\d[\d,]*(?:\.\d{1,2})?\s*(?:元|人民币|美元|USD|EUR|CNY))/gi
const delivery =
  /(?:交付(?:日期|时间|周期)?|交期|预计交货|delivery(?: date)?|deliver by)\s*[:：为]?\s*((?:\d{4}[-/.年])?\d{1,2}[-/.月]\d{1,2}日?|\d+\s*(?:个?工作日|天|周|(?:business )?days?|weeks?))/gi
const terms = /(?:付款(?:条件|方式|条款|周期)|账期|payment terms?)\s*[:：为]\s*([^\r\n。；;]{1,90})/gi

function unique(body: string, pattern: RegExp) {
  const values = [...new Set(Array.from(body.matchAll(pattern), (match) => match[1].trim()))]
  return values.length === 1 ? values[0] : undefined
}

export function projectQuotes(scope: MailRange, ids: string[]): ProjectQuote[] {
  const allowed = new Set(activeAccountIds(scope))
  const result: ProjectQuote[] = []
  for (const id of new Set(ids)) {
    const mail = getMessage(id)
    if (!mail || !allowed.has(mail.accountId) || mail.draft) continue
    const body = redactCodes(currentText(mailText(mail))).slice(0, 60000)
    if (!/报价|询价|quotation|\bquote\b|proposal/i.test(`${mail.subject} ${body}`)) continue
    const amount = unique(body, price)
    const due = unique(body, delivery)
    const payment = unique(body, terms)
    if (!amount && !due && !payment && !/报价单|供应商报价|quotation|\bquote\b/i.test(mail.subject)) continue
    result.push({
      messageId: id,
      sender: mail.from.name || mail.from.email,
      subject: redactCodes(mail.subject),
      amount,
      delivery: due,
      terms: payment
    })
  }
  return result
}

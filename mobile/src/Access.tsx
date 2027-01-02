import { type Letter } from './data'
import { page, readBody, cached } from './sync'
export type Hit = { account: string; mail: Letter }
export type Access = 'all' | 'current' | 'none'
export function searchHits(rows: Hit[], question: string) {
  const q = question
    .toLowerCase()
    .replace(
      /帮我|请问|请帮忙|查找|搜索|总结|查看|汇总|找一下|发来的|有哪些|有没有|收到|邮件|邮箱|关于|今天|最近|最新|哪些|什么|内容|所有|未读|星标|重要|有附件|我|的|了|吗|一下|看看/g,
      ' ',
    )
  const terms = q.split(/[\s，。？！、,:：?]+/).filter(Boolean)
  const today = new Date().setHours(0, 0, 0, 0)
  const scored = rows
    .filter(
      ({ mail: m }) =>
        (!question.includes('未读') || m.unread) &&
        (!question.includes('星标') || m.star) &&
        (!question.includes('今天') || m.date >= today) &&
        (!question.includes('有附件') || m.files.length),
    )
    .map((r) => {
      const m = r.mail
      const haystack = [m.name, m.email, m.subject, ...m.files.map((f) => f.name), m.body?.slice(0, 1200)]
        .join(' ')
        .toLowerCase()
      let score = 0
      for (const term of terms) {
        if (haystack.includes(term)) score += 10
        else if (term.length > 2)
          for (let i = 0; i < Math.min(term.length - 1, 50); i++)
            if (haystack.includes(term.slice(i, i + 2))) score++
      }
      return { r, score }
    })
    .sort((a, b) => b.score - a.score || b.r.mail.date - a.r.mail.date)
  const broad = /今天|近期|最近|最新|总结|汇总|未读|星标|重点|待办|重要|全部|所有|几封|多少|有附件/.test(
    question,
  )
  return scored.filter(({ score }) => score || (broad && !scored[0]?.score)).map((x) => x.r)
}
export async function catalog(
  accounts: string[],
  email: string,
  mails: Letter[],
  days: number,
  current: () => boolean,
  attachments: boolean,
) {
  const failed: string[] = []
  const groups = await Promise.all(
    accounts.map(async (a) => {
      const rows = new Map<string, Letter>()
      let cursor = ''
      try {
        do {
          const result = await page('overview', {
            email: a,
            days,
            cursor,
            limit: 100,
            headersOnly: !attachments,
          })
          for (const m of result.list) rows.set(m.id, m)
          if (!result.cursor || cursor === result.cursor) break
          cursor = result.cursor
        } while (current())
      } catch {
        failed.push(a)
      }
      if (a === email) for (const m of mails) if (rows.has(m.id) || failed.includes(a)) rows.set(m.id, m)
      return [...rows.values()].map((mail) => ({ account: a, mail }))
    }),
  )
  const rows = accounts.length ? groups.flat() : mails.map((mail) => ({ account: email, mail }))
  return { rows: rows.sort((a, b) => b.mail.date - a.mail.date), failed }
}
export async function references(hits: Hit[], allowRead: boolean) {
  return Promise.all(
    hits.slice(0, 8).map(async ({ mail, account }, i) => {
      let body = mail.body || cached(account, mail)?.body
      if (!body && i < 3 && allowRead)
        try {
          body = (await readBody(account, mail)).body
        } catch {}
      return {
        序号: i + 1,
        邮箱: account,
        发件人: mail.name,
        地址: mail.email,
        标题: mail.subject,
        时间: new Date(mail.date).toLocaleString(),
        未读: mail.unread,
        摘录: body?.slice(0, 2200),
      }
    }),
  )
}

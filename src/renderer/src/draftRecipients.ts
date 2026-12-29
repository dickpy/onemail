import type { Address, Draft } from '../../shared/types'

const EMAIL_PATTERN = /^[^@\s<>(),;{}[\]]+@[^@\s<>(),;{}[\]]+\.[^@\s<>(),;{}[\]]+$/

export function cleanAddressList(value: string | undefined): string {
  return parseAddressText(value ?? '').map(item => item.name && item.name !== item.email ? `${item.name} <${item.email}>` : item.email).join(', ')
}

export function parseAddressText(value: string): Address[] {
  const result: Address[] = []
  let current = ''
  let quote = false
  let angle = 0
  const flush = () => {
    const part = current.trim()
    current = ''
    if (!part) return
    const match = /^(?:"?([^"<]*)"?\s*)?<([^<>]+)>$/.exec(part)
    const name = (match?.[1] ?? '').trim()
    const email = (match?.[2] ?? part).trim()
    if (EMAIL_PATTERN.test(email)) result.push({ name, email })
  }
  for (const char of value) {
    if (char === '"') quote = !quote
    if (char === '<') angle += 1
    if (char === '>') angle = Math.max(0, angle - 1)
    if (!quote && angle === 0 && (char === ',' || char === ';' || char === '\n' || char === '，' || char === '；')) flush()
    else current += char
  }
  flush()
  return result
}

export function validAddressText(value: string): boolean {
  if (!value.trim()) return true
  const normalized = value.replace(/，/g, ', ').replace(/；/g, '; ')
  const parts = normalized.split(/[,;\n]/).map(item => item.trim()).filter(Boolean)
  return parseAddressText(normalized).length === parts.length
}

export function uniqueAddresses(items: Array<Address | undefined>, excluded: Set<string>): Address[] {
  const seen = new Set(excluded)
  const out: Address[] = []
  for (const item of items) {
    const email = item?.email?.trim()
    if (!email || !EMAIL_PATTERN.test(email)) continue
    const key = email.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ name: item?.name?.trim() || '', email })
  }
  return out
}

export function ownAddresses(accounts: Array<{ id: string; email: string; aliases?: string[] }>, accountId?: string): Set<string> {
  const chosen = accountId ? accounts.filter(item => item.id === accountId) : accounts
  return new Set(chosen.flatMap(item => [item.email, ...(item.aliases || [])]).map(email => email.toLowerCase()))
}

export function addressesFromPrompt(text: string): Address[] {
  const found: Address[] = []
  const re = /(?:[A-Za-z0-9._%+-]+\s*)?<([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})>/g
  const plain = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
  const withAngle = new Set<string>()
  for (const match of text.matchAll(re)) {
    withAngle.add(match[1].toLowerCase())
  }
  for (const match of text.matchAll(plain)) {
    if (withAngle.has(match[0].toLowerCase())) continue
    const before = text.slice(Math.max(0, match.index - 6), match.index)
    if (/<$/.test(before)) continue
    found.push({ name: '', email: match[0] })
  }
  return uniqueAddresses(found, new Set())
}

export function parseCcFromPrompt(text: string): { cc: Address[]; to: Address[] } {
  const ccMatches = [...text.matchAll(/(?:抄送|抄送给|cc|cc'd|cc to|bcc)[:：]?\s*([^\n。；;]{3,120})/gi)]
  const cc = uniqueAddresses(ccMatches.flatMap(m => parseAddressText(m[1])), new Set())
  const ccKeys = new Set(cc.map(item => item.email.toLowerCase()))
  return { cc, to: addressesFromPrompt(text).filter(item => !ccKeys.has(item.email.toLowerCase())) }
}

export async function inferRecipientsForDraft(
  options: {
    subject: string
    text: string
    explicitTo?: string
    explicitCc?: string
    candidateIds: string[]
    prompt?: string
    accounts: Array<{ id: string; email: string; aliases?: string[] }>
    defaultAccountId: string
  }
): Promise<{ accountId: string; to: string; cc: string; reply?: Partial<Draft> }> {
  const { accounts } = options
  const ownAll = new Set(accounts.flatMap(item => [item.email, ...(item.aliases || [])]).map(email => email.toLowerCase()))
  const explicitTo = uniqueAddresses(parseAddressText(options.explicitTo || ''), ownAll)
  const explicitCc = uniqueAddresses(parseAddressText(options.explicitCc || ''), ownAll)

  const details: Array<NonNullable<Awaited<ReturnType<typeof window.onemail.getMessage>> | null>> = []
  for (const id of [...new Set(options.candidateIds)].slice(0, 6)) {
    try {
      const message = await window.onemail.getMessage(id)
      if (message) details.push(message)
    } catch {
      // Skip messages no longer available.
    }
  }
  const primary = details[0]
  const accountId = options.defaultAccountId || primary?.accountId || accounts[0]?.id || ''
  const ownSelf = ownAddresses(accounts, accountId)
  const external = (items?: Address[]) => (items || []).filter(item => item?.email && !ownSelf.has(item.email.toLowerCase()))

  let to: Address[] = explicitTo
  let cc: Address[] = explicitCc
  const promptInfo = parseCcFromPrompt(options.prompt || `${options.subject}\n${options.text}`)
  if (!to.length && promptInfo.to.length) to = promptInfo.to.filter(item => !ownSelf.has(item.email.toLowerCase()))
  if (!cc.length && promptInfo.cc.length) cc = promptInfo.cc.filter(item => !ownSelf.has(item.email.toLowerCase()))

  if (primary) {
    if (!to.length) {
      const replyTargets = primary.replyTo?.length ? external(primary.replyTo) : external([primary.from])
      to = replyTargets.length ? replyTargets : external(primary.to)
    }
    const mentionedNames = new Set(to.map(item => (item.name || '').toLowerCase()))
    if (!cc.length) {
      const toKeys = new Set(to.map(item => item.email.toLowerCase()))
      const fromCc = external(primary.cc).filter(item => !toKeys.has(item.email.toLowerCase()))
      // When the original message was addressed to several external people and the user
      // asked to cc/reply all, carry those into cc too; otherwise keep only original cc.
      const includeOthers = /抄送|全部|reply[- ]?all|cc\b/i.test(options.prompt || '')
      const fromTo = includeOthers
        ? external(primary.to).filter(item => !toKeys.has(item.email.toLowerCase()) && !mentionedNames.has((item.name || '').toLowerCase()))
        : []
      cc = uniqueAddresses([...fromCc, ...fromTo], new Set([...ownSelf, ...toKeys]))
    }
  }
  if (!to.length) {
    const bodyMentioned = addressesFromPrompt(`${options.prompt || ''}\n${options.subject}\n${options.text}`)
      .filter(item => !ownAll.has(item.email.toLowerCase()))
    to = bodyMentioned.slice(0, 5)
  }

  const format = (list: Address[]) => list.map(item => item.name && item.name !== item.email ? `${item.name} <${item.email}>` : item.email).join(', ')
  const reply: Partial<Draft> | undefined = primary && (!to.length || !options.explicitTo) ? {
    mode: cc.length ? 'replyAll' : 'reply',
    accountId: primary.accountId,
    sourceId: primary.id,
    to,
    cc,
    inReplyTo: primary.messageId,
    references: [...(primary.references ?? []), primary.messageId].filter(Boolean)
  } : undefined

  return { accountId, to: format(to), cc: format(cc), reply }
}

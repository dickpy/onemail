import type { Address, MessageSummary } from '../shared/types'

const social = /(facebook|instagram|linkedin|x\.com|twitter|threads|discord|tiktok|snapchat|pinterest|reddit|mastodon)/i
const receipt = /(receipt|invoice|order|paid|payment|billing|subscription|refund|purchase|发票|收据|付款|订单|账单)/i
const newsletter = /(newsletter|digest|weekly|daily|roundup|briefing|update from|what'?s new|news from|订阅|周刊|日报|简报)/i
const promotion = /(sale|deal|offer|coupon|discount|% off|save \$|limited time|black friday|promo|优惠|促销|折扣|限时)/i
const forum = /(github|gitlab|jira|linear|notion|slack|discourse|forum|community|pull request|issue #|comment on)/i
const update = /(no-?reply|notification|alert|security|verify|confirm|status|build|deploy|failed|success)/i

export function categoryFor(
  subject: string,
  from: Address,
  labels: string[] = [],
  hasUnsubscribe = false
): string {
  const haystack = `${subject} ${from.name} ${from.email} ${labels.join(' ')}`
  if (receipt.test(haystack)) return 'Receipts'
  if (social.test(haystack)) return 'Social'
  if (promotion.test(haystack)) return 'Promotions'
  if (hasUnsubscribe || newsletter.test(haystack)) return 'Newsletters'
  if (forum.test(haystack)) return 'Forums'
  if (update.test(haystack)) return 'Updates'
  return 'Primary'
}

export function applyCategory(message: MessageSummary): MessageSummary {
  if (!message.category) {
    message.category = categoryFor(message.subject, message.from, message.labels, Boolean(message.listUnsubscribe))
  }
  return message
}

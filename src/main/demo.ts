import type { Account, MessageDetail } from '../shared/types'
import { getAccounts, persistAccount } from './accounts'
import { messageCount, upsertMessage } from './db'
import { getFolders, saveFolders, saveLabel } from './folders'

const senders = [
  ['Marta Chen', 'marta@example.com', '#4b6bfb'],
  ['The CodeRabbit Team', 'team@coderabbit.example', '#f97316'],
  ['INMerge', 'hello@inmerge.example', '#7c3aed'],
  ['Hetzner', 'billing@hetzner.example', '#ef4444'],
  ['Linear', 'updates@linear.example', '#5e6ad2'],
  ['Stripe', 'receipts@stripe.example', '#635bff'],
  ['Aria from Notion', 'aria@notion.example', '#111827'],
  ['GitHub', 'noreply@github.com', '#24292f']
]

const samples = [
  {
    subject: 'Re: Q1 launch — final copy and screenshots',
    snippet: 'The new onboarding copy is in the doc. I tightened the first two paragraphs and added the pricing line.',
    body: `<p>Hi,</p><p>The new onboarding copy is in the doc. I tightened the first two paragraphs and added the pricing line.</p><p>Could you check the screenshots on page 4? The sidebar spacing looks off in the second one.</p><p>Thanks,<br>Marta</p>`,
    label: 'Work',
    category: 'Primary',
    unread: true,
    starred: true
  },
  {
    subject: 'Your weekly code review digest',
    snippet: '12 pull requests reviewed, 3 waiting on you. The oldest is 4 days old.',
    body: `<h2>Your week in review</h2><p>12 pull requests reviewed, 3 waiting on you. The oldest is 4 days old.</p><ul><li>api-gateway: bump timeout to 30s</li><li>web: fix empty state on mobile</li><li>desktop: cache account avatars</li></ul>`,
    label: 'Work',
    category: 'Updates',
    unread: true,
    starred: false
  },
  {
    subject: 'INMerge Innovation Summit — speaker announcement',
    snippet: 'Meet our headline speaker: Mari...',
    body: `<p>Meet our headline speaker: Marina Bell, VP of Product at Northstar.</p><p>Join 2,400 product leaders in Berlin on March 18.</p>`,
    label: 'Newsletters',
    category: 'Newsletters',
    unread: true,
    starred: false
  },
  {
    subject: 'Invoice 2026-0412 paid',
    snippet: 'Your payment of €49.00 was received. Thank you.',
    body: `<p>Your payment of €49.00 was received. Thank you.</p><p>Invoice 2026-0412 · Hetzner Cloud · €49.00</p>`,
    label: 'Receipts',
    category: 'Receipts',
    unread: false,
    starred: false
  },
  {
    subject: 'Linear · 8 issues moved to Done',
    snippet: 'Desktop 1.6.2 is ready for release. 8 issues moved to Done this week.',
    body: `<p>Desktop 1.6.2 is ready for release. 8 issues moved to Done this week.</p><ul><li>Fix tray badge count</li><li>Add keyboard shortcuts</li><li>Improve IMAP reconnect</li></ul>`,
    label: 'Work',
    category: 'Updates',
    unread: false,
    starred: true
  },
  {
    subject: 'Your receipt from Stripe',
  snippet: 'Receipt for your payment to onemail.',
  body: `<p>Receipt for your payment to onemail.</p><p>Amount: $6.58 · Billing period: yearly</p>`,
    label: 'Receipts',
    category: 'Receipts',
    unread: false,
    starred: false
  },
  {
    subject: 'A calmer inbox is possible',
    snippet: 'Three small changes that make email feel lighter.',
    body: `<p>Three small changes that make email feel lighter:</p><ol><li>Turn off badges for accounts that can wait.</li><li>Use VIP notifications.</li><li>Archive with one key.</li></ol>`,
    label: 'Newsletters',
    category: 'Promotions',
    unread: false,
    starred: false
  },
  {
    subject: '[GitHub] Security alert for your repository',
    snippet: 'A dependency in your repository has a known vulnerability.',
    body: `<p>A dependency in your repository has a known vulnerability.</p><p><a href="https://github.com/security">Review the alert</a></p>`,
    label: 'Work',
    category: 'Updates',
    unread: true,
    starred: false
  }
]

export function seedDemo(): void {
  if (messageCount() > 0) return
let account = getAccounts().find((item) => item.email === 'demo@onemail.local')
  if (!account) {
    account = {
      id: 'demo-account',
    email: 'demo@onemail.local',
      displayName: '演示账户',
    fullName: 'onemail Demo',
      provider: 'imap',
      color: '#f59e0b',
      auth: 'password',
      sync: 'imap',
    imap: { host: 'demo.invalid', port: 993, secure: true, username: 'demo@onemail.local' },
    smtp: { host: 'demo.invalid', port: 465, secure: true, username: 'demo@onemail.local' },
      signature: '',
      aliases: [],
      enabled: false,
      hidden: false,
      notifications: false,
      createdAt: Date.now()
    }
    persistAccount(account)
    for (const label of [
      { name: 'Work', color: '#4b6bfb' },
      { name: 'Newsletters', color: '#7c5cff' },
      { name: 'Receipts', color: '#f59e0b' }
    ]) {
      saveLabel({
        id: `${account.id}-${label.name}`,
        accountId: account.id,
        name: label.name,
        color: label.color,
    serverName: `$onemail_${Buffer.from(label.name, 'utf8').toString('hex')}`,
        kind: 'label'
      })
    }
  }
  seedFolders(account)
  const now = Date.now()
  samples.forEach((sample, index) => {
    const [name, email, color] = senders[index % senders.length]
    const date = now - index * 1000 * 60 * (index < 3 ? 37 : 190)
    const id = `${account.id}|INBOX|${9000 + index}`
    const detail: MessageDetail = {
      id,
      accountId: account.id,
      folderPath: 'INBOX',
      uid: 9000 + index,
    messageId: `<demo-${index}@onemail.local>`,
      threadId: index < 2 ? 'demo-thread-1' : undefined,
      subject: sample.subject,
      from: { name, email },
      to: [{ name: account.displayName, email: account.email }],
      cc: [],
      bcc: [],
      replyTo: [],
      date,
      snippet: sample.snippet,
      unread: sample.unread,
      starred: sample.starred,
      answered: false,
      draft: false,
      hasAttachments: index === 0,
      labels: [sample.label],
      category: sample.category,
      text: sample.body.replace(/<[^>]+>/g, ' '),
      html: `<div style="font-family:Segoe UI,sans-serif;font-size:15px;line-height:1.6;color:#202024">${sample.body}</div>${index === 0 ? '<img src="https://tracker.example.com/open.gif" width="1" height="1">' : ''}`,
      rawHeaders: {},
      attachments: index === 0 ? [{
        id: 'demo-attachment',
        filename: 'launch-copy.pdf',
        contentType: 'application/pdf',
        size: 284_000
      }] : [],
      references: [],
      listUnsubscribe: index === 2 ? '<https://example.com/unsubscribe>' : undefined,
      remoteImagesBlocked: true,
      accountColor: color,
      accountEmail: account.email,
      size: 18_000 + index * 1200
    }
    upsertMessage(detail, detail)
  })
}

function seedFolders(account: Account): void {
  if (getFolders(account.id).length) return
  saveFolders(account.id, [
    { accountId: account.id, path: 'INBOX', name: 'Inbox', delimiter: '/', kind: 'inbox', total: 8, unread: 4 },
    { accountId: account.id, path: 'Sent', name: 'Sent', delimiter: '/', kind: 'sent', total: 0, unread: 0 },
    { accountId: account.id, path: 'Drafts', name: 'Drafts', delimiter: '/', kind: 'drafts', total: 0, unread: 0 },
    { accountId: account.id, path: 'Junk', name: 'Spam', delimiter: '/', kind: 'spam', total: 0, unread: 0 },
    { accountId: account.id, path: 'Trash', name: 'Trash', delimiter: '/', kind: 'trash', total: 0, unread: 0 },
    { accountId: account.id, path: 'Archive', name: 'Archive', delimiter: '/', kind: 'archive', total: 0, unread: 0 }
  ])
}

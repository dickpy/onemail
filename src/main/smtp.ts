import { socketProxy } from './mailRoute'
import * as socks from 'socks'
import crypto from 'node:crypto'
import nodemailer from 'nodemailer'
import MailComposer from 'nodemailer/lib/mail-composer'
import type { Account, Draft, DraftAttachment, SendRequest } from '../shared/types'
import { imapOAuthSecret } from './imapOAuth'
import { connectMailServer } from './gmailLogin'
import { accountSecret } from './accounts'
import { getSettings } from './store'
import { appendMessage } from './imap'

function textToHtml(text: string): string {
  return `<div style="white-space:pre-wrap;word-break:break-word;font-family:inherit;font-size:inherit">${text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')}</div>`
}

function addTracking(html: string, messageKey: string): string {
  const settings = getSettings()
  const base = settings.privacy.trackingBaseUrl.replace(/\/+$/, '')
  if (!base) return html
  let output = html
  if (settings.privacy.proxyLinks) {
    output = output.replace(/<a\b([^>]*?)href="([^"]+)"/gi, (_match, attrs: string, href: string) => {
      if (!/^https?:/i.test(href)) return _match
      return `<a${attrs}href="${base}/l?m=${encodeURIComponent(messageKey)}&u=${encodeURIComponent(href)}"`
    })
  }
  const pixel = `<img src="${base}/t?m=${encodeURIComponent(messageKey)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0" />`
  return `${output}${pixel}`
}

export async function sendMail(
  account: Account,
  request: SendRequest,
  sentFolder?: string,
  calendar?: string
): Promise<{ ok: boolean; messageId: string }> {
  const settings = getSettings()
  const secret = account.oauth?.mailProvider ? await imapOAuthSecret(account) : accountSecret(account)
  const auth = typeof secret === 'string'
    ? secret
      ? { user: account.smtp.username ?? account.email, pass: secret }
      : undefined
    : { type: 'OAuth2' as const, user: account.email, accessToken: secret.accessToken }
  const transport = nodemailer.createTransport({
    ...{proxy: await socketProxy(account.mailProxy, account.smtp.host, account.smtp.port)},
    host: account.smtp.host,
    port: account.smtp.port,
    secure: account.smtp.secure,
    requireTLS: account.smtp.starttls || (!account.smtp.secure && account.smtp.port === 587),
    auth,
    connectionTimeout: 30_000,
    greetingTimeout: 20_000,
    socketTimeout: 120_000
  })

  transport.set('proxy_socks_module', socks)
  const messageKey = crypto.randomUUID()
  let html = request.html || textToHtml(request.text)
  if (request.trackOpens && settings.privacy.trackingBaseUrl) html = addTracking(html, messageKey)

  const attachments = request.attachments.map((attachment: DraftAttachment) => ({
    filename: attachment.filename,
    path: attachment.path,
    contentType: attachment.contentType,
    cid: attachment.contentId,
    contentDisposition: attachment.contentId ? 'inline' as const : undefined
  }))

  const mail = {
    messageId: `<${messageKey}@${account.email.split('@').pop()}>`,
    from: request.from ?? `${account.fullName || account.displayName} <${account.email}>`,
    to: request.to.map((item) => (item.name ? `${item.name} <${item.email}>` : item.email)).join(', '),
    cc: request.cc.map((item) => (item.name ? `${item.name} <${item.email}>` : item.email)).join(', ') || undefined,
    bcc: request.bcc.map((item) => (item.name ? `${item.name} <${item.email}>` : item.email)).join(', ') || undefined,
    subject: request.subject,
    text: request.text,
    html,
    inReplyTo: request.inReplyTo,
    references: request.references.length ? request.references : undefined,
    attachments,
    icalEvent:calendar ? {method:'REPLY',content:calendar}:undefined,
    headers: settings.privacy.sendReadReceipts ? { 'Disposition-Notification-To': account.email } : undefined
  }

  const info = await transport.sendMail(mail).finally(() => transport.close())
  if (sentFolder) {
    try {
      const raw = await buildRaw(mail)
      await appendMessage(account, sentFolder, raw, ['\\Seen'])
    } catch (error) {
      console.error('[append sent]', error)
    }
  }
  return { ok: true, messageId: info.messageId }
}

export async function buildRaw(mail: Record<string, unknown>): Promise<Buffer> {
  const composer = new MailComposer(mail)
  return await composer.compile().build()
}

export async function buildDraftRaw(account: Account, draft: Draft): Promise<Buffer> {
  return await buildRaw({
    from: draft.from
      ? `${account.fullName || account.displayName} <${draft.from}>`
      : `${account.fullName || account.displayName} <${account.email}>`,
    to: draft.to.map((item) => (item.name ? `${item.name} <${item.email}>` : item.email)).join(', ') || undefined,
    cc: draft.cc.map((item) => (item.name ? `${item.name} <${item.email}>` : item.email)).join(', ') || undefined,
    bcc: draft.bcc.map((item) => (item.name ? `${item.name} <${item.email}>` : item.email)).join(', ') || undefined,
    subject: draft.subject,
    text: draft.text,
    html: draft.html,
    inReplyTo: draft.inReplyTo,
    references: draft.references.length ? draft.references : undefined,
    attachments: draft.attachments.map((attachment) => ({
      filename: attachment.filename,
      path: attachment.path,
      contentType: attachment.contentType,
      cid: attachment.contentId
    })),
    headers: { 'X-onemail-Draft-Id': draft.id }
  })
}

export async function testSmtp(account: Account, secret = accountSecret(account)): Promise<void> {
  if (account.oauth?.mailProvider) secret = await imapOAuthSecret(account)
  const auth = typeof secret === 'string'
    ? secret
      ? { user: account.smtp.username ?? account.email, pass: secret }
      : undefined
    : { type: 'OAuth2' as const, user: account.email, accessToken: secret.accessToken }
  await connectMailServer(account, async connectionTimeout => {
    const transport = nodemailer.createTransport({
      ...{proxy: await socketProxy(account.mailProxy, account.smtp.host, account.smtp.port)},
      host: account.smtp.host,
      port: account.smtp.port,
      secure: account.smtp.secure,
      requireTLS: account.smtp.starttls || (!account.smtp.secure && account.smtp.port === 587),
      auth,
      connectionTimeout,
      greetingTimeout: 15_000
    })
    try {
      transport.set('proxy_socks_module', socks)
      await transport.verify()
    } finally {
      transport.close()
    }
  })
}

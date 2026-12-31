import { routeValue } from './mailRoute'
import crypto from 'node:crypto'
import type { Account, AccountInput, DetectedConfig } from '../shared/types'
import { cloudOrigin } from './cloudMail'
import { detectAccount } from './autoconfig'
import { compactGooglePassword } from '../shared/gmailLogin'
import { loadAccounts, readSecret, saveAccounts, writeSecret } from './store'

const colors = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16']

export function getAccounts(): Account[] {
  return loadAccounts()
}

export function getAccount(id: string): Account | undefined {
  return loadAccounts().find((account) => account.id === id)
}

export function getPassword(accountId: string): string | undefined {
  return readSecret(`account-${accountId}`)
}

export async function buildAccount(input: AccountInput): Promise<{ account: Account; config: DetectedConfig }> {
  const email = input.email.trim()
  const domain = email.split('@')[1]?.toLowerCase() ?? 'example.com'
  const ews = input.ews?.url
    ? {
        url: input.ews.url.trim(),
        fallbackUrls: input.ews.fallbackUrls,
        auth: input.ews.auth ?? 'basic',
        username: input.ews.username?.trim() || undefined,
        insecureTls: input.ews.insecureTls === true
      }
    : undefined
  const isCloud = input.provider === 'cloudmail' || input.sync === 'cloudmail'
  const cloudUrl = isCloud ? cloudOrigin(input.cloudUrl ?? '') : undefined
  if (cloudUrl) {
    const server = { host: new URL(cloudUrl).host, port: 443, secure: true, username: email }
    input = { ...input, provider: 'cloudmail', sync: 'cloudmail', auth: 'password', oauth: undefined, imap: server, smtp: server }
  }
  const useEws = !isCloud && Boolean(ews) && (input.sync === 'ews' || !(input.imap?.host && input.smtp?.host))
  const config = useEws && ews
    ? {
        provider: input.provider ?? 'exchange',
        source: 'known' as const,
        imap: {
          host: input.imap?.host?.trim() || `imap.${domain}`,
          port: input.imap?.port ?? 993,
          secure: input.imap?.secure ?? true,
          starttls: input.imap?.starttls,
          username: input.imap?.username?.trim() ?? email
        },
        smtp: {
          host: input.smtp?.host?.trim() || `smtp.${domain}`,
          port: input.smtp?.port ?? 587,
          secure: input.smtp?.secure ?? false,
          starttls: input.smtp?.starttls ?? true,
          username: input.smtp?.username?.trim() ?? email
        },
        ews,
        auth: input.auth ?? 'password',
        sync: 'ews' as const
      }
    : input.imap?.host && input.smtp?.host
    ? {
        provider: input.provider ?? 'imap',
        source: 'known' as const,
        imap: {
          host: input.imap.host,
          port: input.imap.port ?? 993,
          secure: input.imap.secure ?? true,
          starttls: input.imap.starttls,
          username: input.imap.username?.trim() ?? email
        },
        smtp: {
          host: input.smtp.host,
          port: input.smtp.port ?? 465,
          secure: input.smtp.secure ?? true,
          starttls: input.smtp.starttls,
          username: input.smtp.username?.trim() ?? email
        },
        auth: input.auth ?? 'password',
        sync: input.sync ?? 'imap'
      }
    : await detectAccount(email)
  const provider = input.provider ?? config.provider
  const account: Account = {
    id: crypto.randomUUID(),
    mailProxy: isCloud || useEws ? undefined : routeValue(input.mailProxy),
    email,
    displayName: input.displayName?.trim() || email,
    fullName: input.fullName ?? '',
    provider,
    cloudUrl,
    color: colors[loadAccounts().length % colors.length],
    auth: input.oauth ? 'oauth' : input.auth ?? config.auth,
    sync: input.sync ?? (input.oauth
      ? provider === 'outlook' || provider === 'exchange' ? 'graph' : provider === 'gmail' ? 'gmail' : config.sync
      : config.sync),
    imap: { ...config.imap, host: config.imap.host.trim(), username: config.imap.username?.trim() ?? email },
    smtp: { ...config.smtp, host: config.smtp.host.trim(), username: config.smtp.username?.trim() ?? email },
    ews: isCloud ? undefined : ews ?? config.ews,
    oauth: input.oauth,
    signature: input.signature ?? '',
    aliases: input.aliases ?? [],
    enabled: true,
    hidden: false,
    notifications: true,
    createdAt: Date.now()
  }
  return { account, config }
}

export function persistAccount(account: Account, password?: string): void {
  const accounts = loadAccounts()
  const index = accounts.findIndex((item) => item.id === account.id)
  if (index >= 0) accounts[index] = account
  else accounts.push(account)
  saveAccounts(accounts)
  if (password !== undefined) writeSecret(`account-${account.id}`, password)
}

export function removeAccount(accountId: string): void {
  saveAccounts(loadAccounts().filter((account) => account.id !== accountId))
  writeSecret(`account-${accountId}`, undefined)
}

export function updateAccount(account: Account): void {
  persistAccount(account)
}

export function accountSecret(account: Account): string | { user: string; accessToken: string } {
  if (account.sync === 'cloudmail') throw new Error('Cloud Mail requires HTTPS')
  if (account.provider === 'gmail' && account.sync === 'imap' && account.auth === 'password') {
    return compactGooglePassword(getPassword(account.id) ?? '')
  }
  if (account.oauth?.mailProvider) return ''
  if (account.oauth?.accessToken) {
    return { user: account.email, accessToken: account.oauth.accessToken }
  }
  return getPassword(account.id) ?? ''
}

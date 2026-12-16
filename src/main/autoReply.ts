import type { Account, AutoReplySettings } from '../shared/types'
import { getAccount } from './accounts'
import { graphGetAutoReply, graphSetAutoReply } from './graph'
import { ewsGetAutoReply, ewsSetAutoReply } from './ews'
import { validAccessToken } from './oauth'
import { getSettings, saveSettings } from './store'
import { emit } from './events'
import { mainT } from './i18n'

const GMAIL_VACATION = 'https://gmail.googleapis.com/gmail/v1/users/me/settings/vacation'

function cached(accountId: string): AutoReplySettings {
  return getSettings().autoReplies?.[accountId] || {
    status: 'disabled', externalAudience: 'none', internalReplyMessage: '', externalReplyMessage: ''
  }
}

async function gmailRequest(account: Account, init?: RequestInit): Promise<Record<string, unknown>> {
  const token = await validAccessToken(account)
  const response = await fetch(GMAIL_VACATION, {
    ...init,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init?.headers || {}) }
  })
  if (!response.ok) throw new Error(mainT('autoreply.providerError', { status: response.status, detail: (await response.text()).slice(0, 220) }))
  return await response.json() as Record<string, unknown>
}

async function gmailRead(account: Account): Promise<AutoReplySettings> {
  const json = await gmailRequest(account)
  const start = Number(json.startTime) || undefined
  const end = Number(json.endTime) || undefined
  const enabled = json.enableAutoReply === true
  const body = String(json.responseBodyPlainText || '')
  return {
    status: !enabled ? 'disabled' : start || end ? 'scheduled' : 'alwaysEnabled',
    externalAudience: json.restrictToContacts === true ? 'contactsOnly' : 'all',
    internalReplyMessage: body,
    externalReplyMessage: body,
    scheduledStartDateTime: start ? new Date(start).toISOString() : undefined,
    scheduledEndDateTime: end ? new Date(end).toISOString() : undefined
  }
}

async function gmailWrite(account: Account, config: AutoReplySettings): Promise<AutoReplySettings> {
  await gmailRequest(account, {
    method: 'PUT',
    body: JSON.stringify({
      enableAutoReply: config.status !== 'disabled',
      responseBodyPlainText: config.externalReplyMessage || config.internalReplyMessage,
      restrictToContacts: config.externalAudience === 'contactsOnly',
      restrictToDomain: false,
      ...(config.status === 'scheduled' ? {
        startTime: config.scheduledStartDateTime ? String(Date.parse(config.scheduledStartDateTime)) : undefined,
        endTime: config.scheduledEndDateTime ? String(Date.parse(config.scheduledEndDateTime)) : undefined
      } : {})
    })
  })
  return config
}

function cache(accountId: string, config: AutoReplySettings): AutoReplySettings {
  const settings = getSettings()
  const saved = saveSettings({ ...settings, autoReplies: { ...(settings.autoReplies || {}), [accountId]: config } })
  emit({ type: 'settings', payload: saved })
  return config
}

export function listAutoReplies(): Record<string, AutoReplySettings> {
  return getSettings().autoReplies || {}
}

export async function getAutoReply(accountId: string): Promise<AutoReplySettings> {
  const account = getAccount(accountId)
  if (!account) throw new Error(mainT('account.missing'))
  if (account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId)) {
    return cache(accountId, await graphGetAutoReply(account))
  }
  if (account.sync === 'gmail' && account.oauth) {
    return cache(accountId, await gmailRead(account))
  }
  if (account.sync === 'ews') {
    return cache(accountId, await ewsGetAutoReply(account))
  }
  return cached(accountId)
}

export async function setAutoReply(accountId: string, config: AutoReplySettings): Promise<AutoReplySettings> {
  const account = getAccount(accountId)
  if (!account) throw new Error(mainT('account.missing'))
  const next: AutoReplySettings = {
    ...config,
    status: ['disabled', 'alwaysEnabled', 'scheduled'].includes(config.status) ? config.status : 'disabled',
    externalAudience: ['none', 'contactsOnly', 'all'].includes(config.externalAudience) ? config.externalAudience : 'none',
    internalReplyMessage: String(config.internalReplyMessage || '').slice(0, 12000),
    externalReplyMessage: String(config.externalReplyMessage || '').slice(0, 12000)
  }
  if (next.status === 'alwaysEnabled' && !next.internalReplyMessage.trim() && !next.externalReplyMessage.trim()) {
    throw new Error(mainT('autoreply.messageRequired'))
  }
  if (next.status === 'scheduled') {
    const start = Date.parse(next.scheduledStartDateTime || '')
    const end = Date.parse(next.scheduledEndDateTime || '')
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) throw new Error(mainT('autoreply.invalidSchedule'))
  }
  if (account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId)) {
    return cache(accountId, await graphSetAutoReply(account, next))
  }
  if (account.sync === 'gmail' && account.oauth) {
    return cache(accountId, await gmailWrite(account, next))
  }
  if (account.sync === 'ews') {
    return cache(accountId, await ewsSetAutoReply(account, next))
  }
  throw new Error(mainT('autoreply.unsupported'))
}

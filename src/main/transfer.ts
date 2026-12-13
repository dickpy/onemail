import crypto from 'node:crypto'
import { mainT } from './i18n'
import type { Account, CalendarEvent, Contact, Folder, Label, Note, Rule, Settings } from '../shared/types'
import {
  loadAccounts,
  loadLabels,
  loadRules,
  getSettings,
  readJson,
  readSecret,
  saveAccounts,
  saveLabels,
  saveRules,
  saveSettings,
  writeJson,
  writeSecret
} from './store'
import { getFolders, saveFolders } from './folders'

interface TransferData {
  version: 1
  createdAt: number
  accounts: Account[]
  settings: Settings
  labels: Label[]
  folders: Folder[]
  rules: Rule[]
  contacts: Contact[]
  calendar: CalendarEvent[]
  notes: Note[]
  secrets: Record<string, string>
}

function keyFor(code: string, salt: Buffer): Buffer {
  return crypto.scryptSync(code, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 })
}

export function createTransfer(): { code: string; payload: string } {
  const code = crypto.randomBytes(9).toString('base64url').match(/.{1,4}/g)?.join('-') ?? crypto.randomUUID()
  return { code, payload: exportTransfer(code) }
}

export function exportTransfer(code: string): string {
  const data: TransferData = {
    version: 1,
    createdAt: Date.now(),
    accounts: loadAccounts(),
    settings: getSettings(),
    labels: loadLabels(),
    folders: getFolders(),
    rules: loadRules(),
    contacts: readJson<Contact[]>('contacts', []),
    calendar: readJson<CalendarEvent[]>('calendar', []),
    notes: readJson<Note[]>('notes', []),
    secrets: {}
  }
  for (const account of data.accounts) {
    const secret = readSecret(`account-${account.id}`)
    if (secret) data.secrets[account.id] = secret
  }
  const salt = crypto.randomBytes(16)
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', keyFor(code, salt), iv)
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return Buffer.concat([salt, iv, tag, encrypted]).toString('base64')
}

export function importTransfer(code: string, payload: string): { accounts: number; settings: boolean } {
  const raw = Buffer.from(payload.trim(), 'base64')
  if (raw.length < 45) throw new Error(mainT('err.transferInvalid'))
  const salt = raw.subarray(0, 16)
  const iv = raw.subarray(16, 28)
  const tag = raw.subarray(28, 44)
  const encrypted = raw.subarray(44)
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyFor(code.trim(), salt), iv)
  decipher.setAuthTag(tag)
  const json = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
  const data = JSON.parse(json) as TransferData
  if (data.version !== 1) throw new Error(mainT('err.transferVersion'))
  const localLan = getSettings().sync.lan
  saveAccounts(data.accounts)
  data.settings.sync.lan = localLan
  saveSettings(data.settings)
  saveLabels(data.labels)
  saveRules(data.rules)
  writeJson('contacts', data.contacts)
  writeJson('calendar', data.calendar)
  writeJson('notes', data.notes)
  const grouped = new Map<string, Folder[]>()
  for (const folder of data.folders) {
    const list = grouped.get(folder.accountId) ?? []
    list.push(folder)
    grouped.set(folder.accountId, list)
  }
  for (const [accountId, folders] of grouped) saveFolders(accountId, folders)
  for (const [accountId, secret] of Object.entries(data.secrets)) writeSecret(`account-${accountId}`, secret)
  return { accounts: data.accounts.length, settings: true }
}

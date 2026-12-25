import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { dialog, ipcMain } from 'electron'
import type { Account, MessageDetail, MessageSummary, Rule, RuleAction, RuleMatch, RuleResult } from '../shared/types'
import { exactAddress, manualRule, normalizeRule, ruleSchema, senderList } from '../shared/ruleSchema'
import { invoiceFor } from '../shared/mailInfo'
import { mailText, redactCodes } from '../shared/mailTasks'
import { getAccount } from './accounts'
import { getFolders, getLabels, saveFolders, saveLabel } from './folders'
import { loadRules, saveRules } from './store'
import {
  getMessage,
  getMeta,
  setMeta,
  listMessages,
  ruleHistory,
  ruleResult,
  saveRuleResult,
  setMessageLabels,
  setMessagePinned,
  setMessageCategory
} from './db'
import { availableDestination, prepare, copyUnique } from './attachments'
import { moveMail, updateFlags } from './mailActions'
import { addKeywords, removeKeywords } from './imap'
import { gmailCreateLabel, gmailModify } from './gmail'
import { emit } from './events'
import { mainT } from './i18n'

const chosenFolders = new Set<string>()
const running = new Set<string>()
const pendingFiles = new Map<string, Promise<string>>()

function validate(input: Rule): Rule {
  const parsed = ruleSchema.safeParse(input)
  if (!parsed.success) throw new Error(mainT('err.rule'))
  const rule = parsed.data
  for (const action of rule.actions) {
    if (action.type !== 'saveInvoice') continue
    const saved = loadRules().find((item) => item.id === rule.id)
    if (
      !chosenFolders.has(action.value!) &&
      !saved?.actions.some((step) => step.type === action.type && step.value === action.value)
    ) {
      throw new Error(mainT('err.rule'))
    }
  }
  return rule
}

function matches(rule: Rule, mail: MessageSummary, account: Account) {
  if (!account.enabled || account.hidden || mail.draft || (rule.accountIds && !rule.accountIds.includes(account.id)))
    return false
  if (rule.actions.some((step) => step.type === 'saveInvoice') && !mail.hasAttachments) return false
  const check = (condition: Rule['conditions'][number]) => {
    const { operator, field } = condition
    const value = condition.value.toLowerCase()
    const compare = (fields: string[]) => {
      const match = fields.some((text) =>
        operator === 'is' ? text.toLowerCase() === value : text.toLowerCase().includes(value)
      )
      return operator === 'notContains' ? !match : match
    }
    switch (field) {
      case 'from':
        if (operator === 'oneOf') return senderList(value).includes(mail.from.email.toLowerCase())
        if (operator === 'is' && exactAddress(value)) return mail.from.email.toLowerCase() === value
        return compare([mail.from.name, mail.from.email])
      case 'to':
        return compare(mail.to.flatMap((item) => [item.name, item.email]))
      case 'account':
        return compare([account.id, account.email])
      case 'subject':
        return compare([mail.subject])
      case 'label':
        return compare(mail.labels)
      case 'body': {
        const detail = getMessage(mail.id)
        if (!detail?.text && !detail?.html && operator !== 'contains') return false
        return compare([mailText(detail || mail)])
      }
      case 'hasAttachment':
        return mail.hasAttachments === (value === 'true')
      case 'unread':
        return mail.unread === (value === 'true')
      case 'starred':
        return mail.starred === (value === 'true')
      case 'date': {
        const midnight = Date.parse(`${value}T00:00:00`)
        return operator === 'before' ? mail.date < midnight : mail.date >= midnight
      }
    }
  }
  return rule.match === 'any' ? rule.conditions.some(check) : rule.conditions.every(check)
}

function resultId(rule: Rule, mail: MessageSummary) {
  return createHash('sha256')
    .update(JSON.stringify([rule.id, rule.actions, mail.accountId, mail.id, mail.messageId]))
    .digest('hex')
}

function invoicePlan(mail: MessageDetail, action: RuleAction) {
  const info = invoiceFor(mail)
  const files = mail.attachments?.filter((file) => info?.attachmentIds.includes(file.id)) || []
  if (!info || !files.length) return { skip: 'missingFile' } as const
  let directory = action.value!
  if (action.groupByMonth) {
    const parts = info.invoiceDate?.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/)
    const stems = new Set(files.map((file) => path.parse(file.filename).name.toLowerCase()))
    if (!parts || stems.size !== 1) return { skip: 'missingDate' } as const
    const [, year, month, day] = parts
    const date = new Date(+year, +month - 1, +day)
    if (date.getMonth() !== +month - 1 || date.getDate() !== +day) return { skip: 'missingDate' } as const
    directory = path.join(directory, `${year}-${month.padStart(2, '0')}`)
  }
  return {
    directory,
    files: files.map((file) => {
      const ext = path.extname(file.filename).toLowerCase()
      const uniqueFormat = files.filter((other) => path.extname(other.filename).toLowerCase() === ext).length === 1
      const fingerprint =
        uniqueFormat && info.invoiceNumber
          ? createHash('sha256')
              .update(
                JSON.stringify([
                  mail.accountId,
                  mail.from.email.toLowerCase(),
                  directory.toLowerCase(),
                  info.invoiceNumber,
                  ext
                ])
              )
              .digest('hex')
          : undefined
      return { file, key: fingerprint && `invoice-file:${fingerprint}` }
    })
  }
}

function alreadyFiled(key: string | undefined) {
  const saved = key && getMeta(key)
  return !!saved && fs.existsSync(saved)
}

async function storeInvoiceFile(key: string | undefined, source: string, directory: string) {
  if (!key) return copyUnique(source, directory)
  const pending = pendingFiles.get(key)
  if (pending) return pending
  const saved = getMeta(key)
  if (saved && fs.existsSync(saved)) return saved
  const copy = copyUnique(source, directory)
  pendingFiles.set(key, copy)
  try {
    const target = await copy
    setMeta(key, target)
    return target
  } finally {
    pendingFiles.delete(key)
  }
}

function preview(rule: Rule): RuleMatch[] {
  const after = Date.now() - 30 * 86400000
  const accounts = new Map<string, Account>()
  const save = rule.actions.find((action) => action.type === 'saveInvoice')
  const reserved = new Set<string>()
  const seen = new Set<string>()
  return listMessages({ accountIds: rule.accountIds, unified: 'inbox', after, limit: -1, newestFirst: true })
    .filter((mail) => {
      const account = accounts.get(mail.accountId) || getAccount(mail.accountId)
      if (!account) return false
      accounts.set(account.id, account)
      return matches(rule, mail, account)
    })
    .map((summary): RuleMatch => {
      const previous = ruleResult(resultId(rule, summary))
      if (previous && previous.status !== 'failed')
        return { ...summary, skip: 'done', destinations: previous.destinations }
      if (!save) return summary
      const mail = getMessage(summary.id)
      if (!mail) return { ...summary, skip: 'missingFile' }
      const plan = invoicePlan(mail, save)
      if (plan.skip) return { ...summary, skip: plan.skip }
      const destinations: string[] = []
      for (const { file, key } of plan.files) {
        if (key && (seen.has(key) || alreadyFiled(key))) continue
        if (key) seen.add(key)
        const target = availableDestination(plan.directory, file.filename, reserved)
        reserved.add(target.toLowerCase())
        destinations.push(target)
      }
      return { ...summary, destinations, skip: destinations.length ? undefined : 'duplicateInvoice' }
    })
}

async function labelMail(account: Account, mail: MessageDetail, name: string, add: boolean) {
  if (mail.labels.includes(name) === add) return
  let label = getLabels(account.id).find((item) => item.name === name)
  if (!label && add) {
    const serverName =
      account.sync === 'gmail' ? await gmailCreateLabel(account, name) : `$onemail_${Buffer.from(name).toString('hex')}`
    label = saveLabel({ id: randomUUID(), accountId: account.id, name, color: '#2f72d6', serverName, kind: 'label' })
    emit({ type: 'labels', payload: getLabels() })
  }
  if (account.imap.host !== 'demo.invalid' && label) {
    if (account.sync === 'imap')
      await (add ? addKeywords : removeKeywords)(account, mail.folderPath, [mail.uid], [label.serverName])
    if (account.sync === 'gmail' && mail.remoteId)
      await gmailModify(account, [mail.remoteId], add ? [label.serverName] : [], add ? [] : [label.serverName])
  }
  setMessageLabels([mail.id], add ? [...mail.labels, name] : mail.labels.filter((value) => value !== name))
}

async function runAction(action: RuleAction, account: Account, mail: MessageDetail, run: RuleResult) {
  switch (action.type) {
    case 'markRead':
      return updateFlags([mail.id], { seen: true })
    case 'star':
      return updateFlags([mail.id], { flagged: true })
    case 'pin':
      return setMessagePinned([mail.id], true)
    case 'notify':
      return emit({ type: 'new-mail', payload: mail })
    case 'label':
      return labelMail(account, mail, action.value!, true)
    case 'category':
      return setMessageCategory([mail.id], action.value as import('../shared/types').MailCategory, 'user')
    case 'saveInvoice': {
      const plan = invoicePlan(mail, action)
      if (plan.skip) throw new Error(mainT(plan.skip === 'missingDate' ? 'err.invoiceDate' : 'err.attachmentNotFound'))
      if (action.groupByMonth) {
        await fs.promises.mkdir(plan.directory).catch((error) => {
          if (error.code !== 'EEXIST') throw error
        })
        const stat = await fs.promises.lstat(plan.directory)
        if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error(mainT('err.rule'))
      }
      for (const { file, key } of plan.files) {
        const partKey = JSON.stringify([action.value, file.id])
        if (run.files.includes(partKey) || alreadyFiled(key)) continue
        const source = await prepare(mail.id, file.id)
        const target = await storeInvoiceFile(key, source, plan.directory)
        run.files.push(partKey)
        run.destinations ??= []
        run.destinations.push(target)
        saveRuleResult(run)
      }
      return
    }
    case 'move': {
      let folder = getFolders(account.id).find((item) => item.name === action.value || item.path === action.value)
      if (!folder) {
        const name = (action.value || '').trim()
        if (!name) throw new Error(mainT('err.missingTarget', { email: account.email }))
        if (account.sync === 'imap') {
          const { connect } = await import('./imap')
          const client = await connect(account)
          await client.mailboxCreate(name)
          folder = {
            accountId: account.id, path: name, name: name.split('/').pop() || name,
            delimiter: '/', kind: 'custom', total: 0, unread: 0
          }
          saveFolders(account.id, [...getFolders(account.id), folder])
        } else if (account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId)) {
          const { graphCreateFolder, listGraphFolders } = await import('./graph')
          await graphCreateFolder(account, name)
          const list = await listGraphFolders(account)
          saveFolders(account.id, list)
          folder = list.find((item) => item.path === name || item.name === name)
        } else if (account.sync === 'ews') {
          const { ewsCreateFolder, listEwsFolders } = await import('./ews')
          await ewsCreateFolder(account, name)
          const list = await listEwsFolders(account)
          saveFolders(account.id, list)
          folder = list.find((item) => item.path === name || item.name === name)
        } else if (account.sync === 'gmail' && account.oauth) {
          const { listGmailFolders } = await import('./gmail')
          await gmailCreateLabel(account, name)
          const list = await listGmailFolders(account)
          saveFolders(account.id, list)
          folder = list.find((item) => item.path === name || item.name === name)
        }
        if (!folder) {
          folder = getFolders(account.id).find((item) => item.name === name || item.path === name)
          if (!folder) throw new Error(mainT('err.missingTarget', { email: account.email }))
        }
        emit({ type: 'folders', payload: getFolders() })
      }
      return moveMail([mail.id], 'move', folder.path)
    }
    default:
      return moveMail([mail.id], action.type)
  }
}

async function runOne(rule: Rule, summary: MessageSummary, retry: boolean) {
  const account = getAccount(summary.accountId)
  const mail = getMessage(summary.id)
  if (!account?.enabled || account.hidden || !mail || mail.messageId !== summary.messageId)
    throw new Error(mainT('err.mailChanged'))
  const id = resultId(rule, mail)
  if (running.has(mail.id)) throw new Error(mainT('err.mailChanged'))
  const previous = ruleResult(id)
  if (previous && (!retry || previous.status !== 'failed')) return previous
  if (!previous && !matches(rule, mail, account)) throw new Error(mainT('err.mailChanged'))
  const run: RuleResult = previous || {
    id,
    ruleId: rule.id,
    messageId: mail.id,
    internetId: mail.messageId,
    subject: redactCodes(mail.subject),
    time: Date.now(),
    status: 'failed',
    files: [],
    actions: rule.actions,
    completed: 0,
    previous: { unread: mail.unread, starred: mail.starred, pinned: !!mail.pinned, labels: mail.labels }
  }
  running.add(mail.id)
  try {
    for (const step of rule.actions.slice(run.completed)) {
      const current = getMessage(mail.id)
      if (!current || current.messageId !== mail.messageId) throw new Error(mainT('err.mailChanged'))
      await runAction(step, account, current, run)
      run.completed++
      saveRuleResult(run)
    }
    run.status = 'done'
    run.canUndo = rule.actions.every((action) => ['pin', 'star', 'markRead', 'label'].includes(action.type))
    delete run.error
  } catch (error) {
    run.error = error instanceof Error ? error.message : String(error)
  } finally {
    running.delete(mail.id)
    run.time = Date.now()
    saveRuleResult(run)
    emit({ type: 'mail-changed' })
  }
  return run
}

async function undo(id: string) {
  const run = ruleResult(id)
  const mail = run && getMessage(run.messageId)
  const account = mail && getAccount(mail.accountId)
  if (
    !run?.canUndo ||
    !run.previous ||
    !mail ||
    mail.messageId !== run.internetId ||
    !account?.enabled ||
    account.hidden ||
    running.has(mail.id)
  ) {
    throw new Error(mainT('err.mailChanged'))
  }
  running.add(mail.id)
  try {
    const before = run.previous
    for (const step of run.actions) {
      if (step.type === 'pin' && !before.pinned) setMessagePinned([mail.id], false)
      if (step.type === 'markRead' && before.unread) await updateFlags([mail.id], { seen: false })
      if (step.type === 'star' && !before.starred) await updateFlags([mail.id], { flagged: false })
      if (step.type === 'label' && !before.labels.includes(step.value!))
        await labelMail(account, getMessage(mail.id)!, step.value!, false)
    }
    saveRuleResult({ ...run, status: 'undone', canUndo: false })
    emit({ type: 'mail-changed' })
  } finally {
    running.delete(mail.id)
  }
}

export async function applyRules(account: Account, messages: MessageSummary[]) {
  for (const saved of loadRules()) {
    if (!saved.enabled || manualRule(saved) || (saved.accountIds && !saved.accountIds.includes(account.id))) continue
    const parsed = ruleSchema.safeParse(normalizeRule(saved))
    if (!parsed.success) continue
    const rule = parsed.data
    for (const mail of messages) {
      if (mail.date < (saved.enabledAt ?? 0) || !matches(rule, mail, account)) continue
      await runOne(rule, mail, false).catch((error) => console.error('[rule]', error))
    }
  }
}

export function registerRules() {
  ipcMain.handle('rules:list', () => loadRules().map(normalizeRule))
  ipcMain.handle('rules:folder', async () => {
    const result = await dialog.showOpenDialog({
      title: mainT('dialog.attachmentDir'),
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return
    chosenFolders.add(result.filePaths[0])
    return result.filePaths[0]
  })
  ipcMain.handle('rules:save', (_event, input: Rule) => {
    const rules = loadRules()
    const rule: Rule = validate(input)
    rule.enabled = rule.enabled && !manualRule(rule)
    rule.enabledAt = Date.now()
    saveRules([...rules.filter((item) => item.id !== rule.id), rule])
    return rule
  })
  ipcMain.handle('rules:delete', (_event, id: string) => saveRules(loadRules().filter((rule) => rule.id !== id)))
  ipcMain.handle('rules:history', (_event, id: string) => ruleHistory(id))
  ipcMain.handle('rules:undo', (_event, id: string) => undo(id))
  ipcMain.handle('rules:retry', async (_event, id: string) => {
    const run = ruleResult(id)
    const saved = run && loadRules().find((item) => item.id === run.ruleId)
    const mail = run && getMessage(run.messageId)
    if (
      run?.status !== 'failed' ||
      !mail ||
      mail.messageId !== run.internetId ||
      !saved ||
      (saved.accountIds && !saved.accountIds.includes(mail.accountId)) ||
      JSON.stringify(saved.actions) !== JSON.stringify(run.actions)
    )
      throw new Error(mainT('err.mailChanged'))
    return runOne(validate(saved), mail, true)
  })
  ipcMain.handle('rules:preview', (_event, input: Rule) => preview(validate(input)))
  ipcMain.handle('rules:apply', async (_event, input: Rule, ids: string[]) => {
    const rule = validate(input)
    const selected = new Set(ids)
    const matches = preview(rule).filter((mail) => selected.has(mail.id) && (!mail.skip || mail.skip === 'done'))
    const results: RuleResult[] = []
    for (const mail of matches) results.push(await runOne(rule, mail, true))
    return results
  })
}

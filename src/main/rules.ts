import type { Account, MessageSummary, Rule } from '../shared/types'
import { loadRules } from './store'
import { getFolders, getLabels } from './folders'
import { getMessage, setMessageFlags, setMessageLabels, setMessagePinned, upsertMessage } from './db'
import { addKeywords, moveMessages as imapMove } from './imap'
import { gmailModify } from './gmail'
import { graphMove } from './graph'
import { emit } from './events'

function matches(rule: Rule, message: MessageSummary, account: Account): boolean {
  const checks = rule.conditions.map((condition) => {
    const value = condition.value.toLowerCase()
    switch (condition.field) {
      case 'from':
        return `${message.from.name} ${message.from.email}`.toLowerCase().includes(value)
      case 'to':
        return message.to.some((item) => `${item.name} ${item.email}`.toLowerCase().includes(value))
      case 'subject':
        return message.subject.toLowerCase().includes(value)
      case 'body':
        return message.snippet.toLowerCase().includes(value)
      case 'account':
        return account.id === condition.value || account.email.toLowerCase() === value
      case 'hasAttachment':
        return message.hasAttachments === (condition.value !== 'false')
      case 'label':
        return message.labels.some((label) => label.toLowerCase() === value)
      case 'unread':
        return message.unread === (condition.value !== 'false')
      case 'starred':
        return message.starred === (condition.value !== 'false')
      case 'date':
        return condition.operator === 'before' ? message.date < Date.parse(condition.value) : message.date > Date.parse(condition.value)
      default:
        return false
    }
  })
  if (!checks.length) return false
  return rule.match === 'any' ? checks.some(Boolean) : checks.every(Boolean)
}

export async function applyRules(account: Account, messages: MessageSummary[]): Promise<void> {
  const rules = loadRules().filter((rule) => rule.enabled)
  if (!rules.length) return
  for (const message of messages) {
    for (const rule of rules) {
      if (!matches(rule, message, account)) continue
      for (const action of rule.actions) {
        if (action.type === 'markRead') {
          message.unread = false
          setMessageFlags([message.id], { seen: true })
        } else if (action.type === 'star') {
          message.starred = true
          setMessageFlags([message.id], { flagged: true })
        } else if (action.type === 'pin') {
          message.pinned = true
          setMessagePinned([message.id], true)
        } else if (action.type === 'label' && action.value) {
          const labels = [...new Set([...message.labels, action.value])]
          message.labels = labels
          setMessageLabels([message.id], labels)
          const label = getLabels(account.id).find((item) => item.name === action.value)
          if (account.sync === 'imap' && label) await addKeywords(account, message.folderPath, [message.uid], [label.serverName])
        } else if (action.type === 'notify') {
          emit({ type: 'new-mail', payload: message })
        } else if (['move', 'archive', 'delete', 'spam'].includes(action.type)) {
          const folders = getFolders(account.id)
          const targetName = action.value
          const target = action.type === 'archive' ? folders.find((folder) => folder.kind === 'archive')
            : action.type === 'delete' ? folders.find((folder) => folder.kind === 'trash')
              : action.type === 'spam' ? folders.find((folder) => folder.kind === 'spam')
                : folders.find((folder) => folder.name === targetName || folder.path === targetName)
          if (!target) continue
          if (account.sync === 'imap') await imapMove(account, message.folderPath, [message.uid], target.path)
          else if (account.sync === 'gmail') {
            const remoteId = getMessage(message.id)?.remoteId
            if (remoteId) await gmailModify(account, [remoteId], [target.path], [message.folderPath])
          } else if (account.sync === 'graph') {
            const remoteId = getMessage(message.id)?.remoteId
            if (remoteId) await graphMove(account, [remoteId], target.path)
          }
        }
      }
      upsertMessage(message)
    }
  }
}

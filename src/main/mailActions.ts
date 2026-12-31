import { cloudFlags, trashCloud } from './cloudMail'
import { getAccount } from './accounts'
import { getFolders } from './folders'
import { messageRoutes, deleteMessages, getMessage, setMessageFlags, upsertMessage } from './db'
import { gmailModify, gmailSetFlags } from './gmail'
import { graphCopy, graphMove, graphSetFlags } from './graph'
import { ewsCopy, ewsMove, ewsSetFlags } from './ews'
import { copyMessages, messageKey, moveMessages, setFlags } from './imap'
import { emit } from './events'
import { mainT } from './i18n'
import type { MessageDetail } from '../shared/types'

type Move = 'archive' | 'delete' | 'spam' | 'move' | 'copy'
const changing = new Set<string>()

export async function moveMail(ids: string[], operation: Move, targetPath?: string) {
  const unique = [...new Set(ids)]
  const copy = operation === 'copy'
  const groups = new Map<string, MessageDetail[]>()
  for (const id of unique) {
    const message = getMessage(id)
    if (!message || changing.has(id)) throw new Error(mainT('err.mailChanged'))
    const key = JSON.stringify([message.accountId,message.folderPath])
    const batch = groups.get(key) ?? []
    batch.push(message)
    groups.set(key,batch)
  }
  const plans = [...groups.values()].map(batch => {
    const first = batch[0]
    const account = getAccount(first.accountId)
    if (!account?.enabled || account.hidden) throw new Error(mainT('err.accountUnavailable'))
    const folders = getFolders(account.id)
    const kind = operation === 'delete' ? 'trash' : operation
    if (account.sync === 'cloudmail' && operation !== 'delete') throw new Error(mainT('cloud.unsupported'))
    const target = account.sync === 'cloudmail' ? {path: 'TRASH'} : operation === 'move' || copy ? folders.find(item => item.path === targetPath)
      : folders.find(item => item.kind === kind) ?? (operation === 'archive' ? folders.find(item => item.kind === 'all') : undefined)
    if (!target) throw new Error(mainT('err.missingTarget', { email: account.email }))
    if (!copy && first.folderPath === target.path) throw new Error(mainT('err.alreadyInFolder'))
    if (account.sync !== 'imap' && batch.some(item => !item.remoteId)) throw new Error(mainT('err.missingRemoteId'))
    return { account, target, source:first.folderPath, batch }
  })
  unique.forEach(id => changing.add(id))
  let moved = 0
  try {
    for (const { account,target,source,batch } of plans) {
      const remoteIds = batch.map(item => item.remoteId!)
      if (account.imap.host === 'demo.invalid') {
        for (const item of batch) {
          const nextMail = { ...item, id:messageKey(account.id,target.path,item.uid), folderPath:target.path }
          if (nextMail.id !== item.id) upsertMessage(nextMail,nextMail)
        }
      } else if (account.sync === 'cloudmail') {
        await trashCloud(account, remoteIds)
      } else if (account.sync === 'graph') {
        for (const item of batch) {
          if (copy) {
            await graphCopy(account,[item.remoteId!],target.path)
          } else {
            await graphMove(account,[item.remoteId!],target.path)
            deleteMessages([item.id])
          }
          moved++
        }
        continue
      } else if (account.sync === 'ews') {
        for (const item of batch) {
          if (copy) {
            await ewsCopy(account,[item.remoteId!],target.path)
          } else {
            await ewsMove(account,[item.remoteId!],target.path)
            deleteMessages([item.id])
          }
          moved++
        }
        continue
      } else if (account.sync === 'gmail') {
        if (copy) await gmailModify(account,remoteIds,[target.path],[])
        else if (operation === 'archive') await gmailModify(account,remoteIds,[],['INBOX'])
        else await gmailModify(account,remoteIds,[target.path],[source])
      } else {
        if (copy) await copyMessages(account,source,batch.map(item => item.uid),target.path)
        else await moveMessages(account,source,batch.map(item => item.uid),target.path)
      }
      if (!copy) deleteMessages(batch.map(item => item.id))
      moved += batch.length
    }
  } catch (error) {
    throw new Error(mainT('err.partialMoved', { moved, total: ids.length, error: error instanceof Error ? error.message : String(error) }))
  } finally {
    unique.forEach(id => changing.delete(id))
    emit({type:'mail-changed'})
  }
}

export async function updateFlags(ids: string[], flags: { seen?: boolean; flagged?: boolean; answered?: boolean }) {
  const routes = messageRoutes(ids)
  const batches = new Map<string, Pick<MessageDetail, 'accountId' | 'folderPath' | 'remoteId' | 'uid' | 'id'>[]>()
  for (const id of ids) {
    const mail = routes.get(id)
    if (!mail) continue
    const key = JSON.stringify([mail.accountId,mail.folderPath])
    const group = batches.get(key) ?? []
    group.push(mail)
    batches.set(key,group)
  }
  for (const batch of batches.values()) {
    const account = getAccount(batch[0].accountId)
    if (!account?.enabled || account.hidden) throw new Error(mainT('err.accountUnavailable'))
    const path = batch[0].folderPath
    if (account.imap.host !== 'demo.invalid') {
      const remoteIds = batch.map(item => item.remoteId!)
      if (account.sync === 'cloudmail') await cloudFlags(account, remoteIds, flags)
      else if (account.sync === 'graph') await graphSetFlags(account,remoteIds,flags)
      else if (account.sync === 'ews') await ewsSetFlags(account,remoteIds,flags)
      else if (account.sync === 'gmail') await gmailSetFlags(account,path,remoteIds,flags)
      else await setFlags(account,path,batch.map(item => item.uid),flags)
    }
    setMessageFlags(batch.map(item => item.id),flags)
  }
}

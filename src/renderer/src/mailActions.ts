import type { Draft, MessageDetail, SendRequest } from '../../shared/types'
import { cancelMarkRead, positionKey, useApp, visibleAccounts } from './store'
import { escapeHtml, playNotificationSound } from './utils'
import i18n from './i18n'
import { currentText } from '../../shared/mailTasks'

export function deliveryWarnings(accountId:string,from:string,recipients:Draft['to'],subject:string,text:string,sourceId?:string) {
  const warnings:string[]=[]
  const state=useApp.getState()
  const account=state.accounts.find(item=>item.id===accountId)
  const source=state.selectedMessage?.id===sourceId ? state.selectedMessage : undefined
  const allowed=[account?.email,...account?.aliases || []].some(address=>address?.toLowerCase()===from.toLowerCase())
  if (!allowed || source && source.accountId!==accountId) warnings.push(i18n.t('work.checkSender'))
  const people=recipients.map(person=>person.email.trim().toLowerCase())
  if (new Set(people).size!==people.length) warnings.push(i18n.t('work.duplicatePeople'))
  if (people.length>=10) warnings.push(i18n.t('work.visiblePeople',{count:people.length}))
  const message=currentText(text)
  const totals=[...`${subject}\n${message}`.matchAll(/(?:含税总价|含税报价|价税合计|应付总额|报价总计|total due|grand total)\s*[:：为]?\s*(人民币|¥|￥|CNY|USD|\$|€|EUR)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(元|美元|USD|EUR|CNY)?/gi)]
  const amounts=new Set(totals.map(match=>{
    const unit=(match[1] || match[3] || '').toUpperCase().replace(/^(?:人民币|￥|元|CNY)$/,'¥').replace(/^(?:美元|USD)$/,'$').replace('EUR','€')
    return `${unit}${Number(match[2].replaceAll(',',''))}`
  }))
  if (amounts.size>1) warnings.push(i18n.t('work.differentTotals',{values:[...amounts].join(' / ')}))
  const schedule=message.match(/(?:会议时间|时间|meeting time)\s*[:：]?\s*(\d{1,2})[:：](\d{2})\s*(?:-|至|–|到)\s*(\d{1,2})[:：](\d{2})/i)
  if (schedule && Number(schedule[1])*60+Number(schedule[2]) >= Number(schedule[3])*60+Number(schedule[4])) warnings.push(i18n.t('work.checkTimes'))
  return warnings
}

export function replyDraft(message: MessageDetail, mode: Draft['mode'], text?: string): Partial<Draft> {
  const own = new Set(useApp.getState().accounts.flatMap(account => [account.email,...account.aliases]).map(email => email.toLowerCase()))
  const forward = mode === 'forward'
  const external = (items: Array<{ name: string; email: string }>) =>
    items.filter(item => item.email && !own.has(item.email.toLowerCase()))
  const sentLike = own.has(message.from.email.toLowerCase())
  const replyTargets = external(message.replyTo ?? [])
  const candidates = sentLike ? external([...message.to, ...message.cc]) :
    replyTargets.length ? replyTargets : [message.from]
  const unique = [...new Map(candidates.map(target => [target.email.toLowerCase(),target])).values()]
  const dedupe = (items: Array<{ name: string; email: string }>) => {
    const seen = new Set<string>()
    return items.filter(item => {
      const key = item.email?.trim().toLowerCase()
      if (!key || own.has(key) || seen.has(key)) return false
      seen.add(key)
      return true
    })
  }
  const to = forward ? [] : mode === 'replyAll'
    ? dedupe(sentLike ? message.to : [...(replyTargets.length ? replyTargets : [message.from]), ...message.to])
    : unique.length > 1 ? [] : unique
  const toEmails = new Set(to.map(item => item.email.toLowerCase()))
  const cc = mode === 'replyAll'
    ? dedupe(message.cc).filter(item => !toEmails.has(item.email.toLowerCase()))
    : []
  const account = useApp.getState().accounts.find(item => item.id === message.accountId)
  const identities = new Set(account && [account.email,...account.aliases].map(email => email.toLowerCase()))
  const original = [message.from,...message.to,...message.cc].find(item => identities.has(item.email.toLowerCase()))
  const quoted = message.text || message.html?.replace(/<[^>]+>/g,' ').slice(0,8000) || message.snippet
  const quote = `<blockquote type="cite">${escapeHtml(quoted).replace(/\n/g,'<br>')}</blockquote>`
  return {
    mode, accountId:message.accountId, sourceId:message.id, to, cc,
    from: original?.email || account?.email,
    subject: forward ? `Fwd: ${message.subject}` : /^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`,
    text:text ?? `\n\n${quoted}`,
    html:text == null ? `<div><br></div>${quote}` : `<div>${escapeHtml(text).replace(/\n/g,'<br>')}</div>`,
    inReplyTo:forward ? undefined : message.messageId,
    references:forward ? [] : [...(message.references ?? []),message.messageId].filter(Boolean),
    attachments:forward ? (message.attachments || []).filter(item => item.path).map(item => ({...item,path:item.path!})) : []
  }
}

export async function submitMessage(request: SendRequest, draftId: string) {
  const state = useApp.getState()
  const seconds = Math.min(30, Math.max(0, state.settings?.general.sendUndoSeconds ?? 0))
  if (request.sendAt || seconds) {
    const queued = await window.onemail.scheduleMail({
      ...request, draftId, sendAt: request.sendAt || Date.now() + seconds * 1000
    })
    const cancel = async () => {
      const draft = await window.onemail.cancelScheduled(queued.id)
      const current = useApp.getState()
      if (current.composer || current.replyId || !visibleAccounts(current).some(account => account.id === draft.accountId)) {
        current.toast('success',i18n.t('compose.draft.savedToast'))
      } else current.openComposer(draft)
    }
    const text = request.sendAt
      ? i18n.t('compose.send.scheduled',{date:new Date(queued.sendAt).toLocaleString(i18n.language)})
      : i18n.t('compose.send.undoWindow',{seconds})
    state.toast('info',text,() => void cancel().catch(report),Math.min(30000,Math.max(0,queued.sendAt-Date.now())))
  } else {
    const result = await window.onemail.sendMail(request)
    if (!result.ok) throw new Error(i18n.t('mail.reply.sendFailed'))
    await window.onemail.deleteDraft(draftId).catch(report)
    state.toast('success',i18n.t('mail.toast.sent'))
    if (state.settings?.sounds.sent) playNotificationSound('sent',state.settings.sounds.volume)
  }
  window.dispatchEvent(new Event("onemail:outgoing"))
  void state.loadMail()
}

export function visibleRows() {
  const state = useApp.getState()
  const hidden = new Set(state.hiddenIds)
  const list = state.messages.filter(item => !hidden.has(item.id))
  if (!state.settings?.reading.conversationView) return list
  const groups = new Map<string,typeof list[number]>()
  for (const item of list) {
    const key = `${item.accountId}:${item.threadId || item.messageId || item.id}`
    const previous = groups.get(key)
    if (!previous) groups.set(key,{...item,threadCount:1})
    else groups.set(key,{...(item.date > previous.date ? item : previous),threadCount:(previous.threadCount ?? 1)+1})
  }
  return [...groups.values()]
}

export function navigate(step: number) {
  const {selectedMessage,openMessage} = useApp.getState()
  const list = visibleRows()
  const index = list.findIndex(item => item.id === selectedMessage?.id)
  const next = list[Math.max(0,index+step)]
  if (next) void openMessage(next.id)
}

export function report(error: unknown) {
  const text = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'') : String(error)
  if (/已停止|aborted|abort/i.test(text)) return
  useApp.getState().toast('error',text)
}

// Keep find's first-match semantics without retaining an index across mailbox updates.
function batchLookup<T extends { id: string }>(messages: T[], ids: string[]) {
  if (ids.length < 8) return (id: string) => messages.find(item => item.id === id)
  const wanted = new Set(ids)
  const matches = new Map<string, T>()
  for (const message of messages) {
    if (wanted.delete(message.id)) matches.set(message.id, message)
    if (!wanted.size) break
  }
  return (id: string) => matches.get(id)
}

export async function changeFlags(ids:string[],flags:{seen?:boolean;flagged?:boolean}) {
  const state = useApp.getState()
  const lookup = batchLookup(state.messages, ids)
  const before = new Map(ids.map(id => {
    const mail = lookup(id) || (state.selectedMessage?.id === id ? state.selectedMessage : undefined)
    return [id, { unread: mail?.unread, starred: mail?.starred }]
  }))
  if (flags.seen !== undefined && ids.includes(state.selectedMessage?.id ?? '')) cancelMarkRead()
  await window.onemail.setFlags(ids,flags)
  await state.loadMail()
  if (flags.seen === undefined && flags.flagged === undefined) return
  state.toast('info', i18n.t('common.action.updated', { count: ids.length }), () => {
    const restore = async () => {
      const unreadIds = ids.filter(id => before.get(id)?.unread !== undefined)
      const starredIds = ids.filter(id => before.get(id)?.starred !== undefined)
      if (flags.seen !== undefined && unreadIds.length) {
        const unread = unreadIds.filter(id => before.get(id)?.unread)
        const read = unreadIds.filter(id => !before.get(id)?.unread)
        if (unread.length) await window.onemail.setFlags(unread, { seen: false })
        if (read.length) await window.onemail.setFlags(read, { seen: true })
      }
      if (flags.flagged !== undefined && starredIds.length) {
        const starred = starredIds.filter(id => before.get(id)?.starred)
        const unstarred = starredIds.filter(id => !before.get(id)?.starred)
        if (starred.length) await window.onemail.setFlags(starred, { flagged: true })
        if (unstarred.length) await window.onemail.setFlags(unstarred, { flagged: false })
      }
      await useApp.getState().loadMail()
    }
    void restore().catch(report)
  })
}

export async function changePinned(ids: string[], pinned: boolean) {
  const state = useApp.getState()
  const lookup = batchLookup(state.messages, ids)
  const previous = new Map(ids.map(id => {
    const mail = lookup(id) || (state.selectedMessage?.id === id ? state.selectedMessage : undefined)
    return [id, !!mail?.pinned]
  }))
  await window.onemail.pinMessages(ids, pinned)
  await state.loadMail()
  state.toast('info', i18n.t('common.action.updated', { count: ids.length }), () => {
    const restore = async () => {
      const toPin = ids.filter(id => previous.get(id))
      const toUnpin = ids.filter(id => !previous.get(id))
      if (toPin.length) await window.onemail.pinMessages(toPin, true)
      if (toUnpin.length) await window.onemail.pinMessages(toUnpin, false)
      await useApp.getState().loadMail()
    }
    void restore().catch(report)
  })
}

export function moveOut(ids: string[], action:'archive'|'delete'|'move'|'spam'|'snooze', value?: string | number) {
  const state = useApp.getState()
  const hidden = new Set(state.hiddenIds)
  const targets = [...new Set(ids)].filter(id => !hidden.has(id) && !id.startsWith('draft:'))
  if (!targets.length) return
  const moving = new Set(targets)
  const before = positionKey(state)
  const current = state.selectedMessage
  const list = visibleRows()
  const index = list.findIndex(item => item.id === current?.id)
  const next = list.slice(index+1).find(item => !moving.has(item.id)) ??
    list.slice(0,index).reverse().find(item => !moving.has(item.id))
  const moveReader = current && moving.has(current.id)
  useApp.setState({hiddenIds:[...state.hiddenIds,...targets],selectedIds:[]})
  if (moveReader) {
    state.closeMessage()
    if (next) void state.openMessage(next.id,true)
  }
  const unhide = () => useApp.setState(now => ({hiddenIds:now.hiddenIds.filter(id => !moving.has(id))}))
  const perform = async () => {
    try {
      if (action === 'snooze') await window.onemail.snoozeMessages(targets,Number(value))
      else if (action === 'move') await window.onemail.moveMessages(targets,String(value))
      else if (action === 'spam') await window.onemail.spamMessages(targets)
      else if (action === 'archive') await window.onemail.archiveMessages(targets)
      else await window.onemail.deleteMessages(targets)
      if (action === 'move') {
        const groups = new Map<string, string[]>()
        const lookup = batchLookup(state.messages, targets)
        for (const id of targets) {
          const folderPath = lookup(id)?.folderPath
          if (!folderPath) continue
          const group = groups.get(folderPath)
          if (group) group.push(id)
          else groups.set(folderPath, [id])
        }
        if (groups.size) state.toast('info', i18n.t('common.action.updated', { count: targets.length }), () => {
          void Promise.all([...groups].map(([folderPath, ids]) => window.onemail.moveMessages(ids, folderPath)))
            .then(() => useApp.getState().loadMail()).catch(report)
        })
      }
    } catch (error) {
      report(error)
    } finally {
      await useApp.getState().loadMail()
      unhide()
    }
  }
  if (action === 'archive' || action === 'delete') {
    const timer = window.setTimeout(perform,7000)
    state.toast('info', i18n.t(action === 'archive' ? 'common.action.archiveLater' : 'common.action.trashLater', { count: targets.length }),() => {
      window.clearTimeout(timer)
      unhide()
      if (moveReader && positionKey(useApp.getState()) === before) void state.openMessage(current.id,true)
    })
  } else void perform()
}

export const dragType = 'application/x-onemail-ids'

export async function copyOut(ids: string[], target?: string) {
  const state = useApp.getState()
  const targets = [...new Set(ids)].filter(id => !id.startsWith('draft:'))
  if (!targets.length || !target) return
  try {
    await window.onemail.copyMessages(targets, target)
    const lookup = batchLookup(state.messages, targets)
    const first = lookup(targets[0])
    const folder = state.folders.find(item => item.accountId === first?.accountId && item.path === target)
    if (folder) state.toast('success', i18n.t('mail.toast.copiedToFolder', { count: targets.length, folder: folder.name || target }))
    else state.toast('info', i18n.t('common.action.updated', { count: targets.length }))
    void state.loadMail()
  } catch (error) {
    report(error)
  }
}

export function handleDrop(event: React.DragEvent, kind:'label'|'folder'|'archive'|'delete', target?:string, accountId?:string) {
  if (!event.dataTransfer.types.includes(dragType)) return
  event.preventDefault()
  event.stopPropagation()
  const state = useApp.getState()
  const idsFromDrag = JSON.parse(event.dataTransfer.getData(dragType)) as string[]
  // A full-list drag in display order needs no membership index.
  const all = idsFromDrag.length === state.messages.length &&
    state.messages.every((item, index) => item.id === idsFromDrag[index])
  const requested = all ? null : new Set(idsFromDrag)
  const selected = state.messages.filter(item => !item.localDraftId && (!requested || requested.has(item.id)))
  if (!selected.length) return
  if (accountId && selected.some(item => item.accountId !== accountId)) {
    state.toast('info', i18n.t('common.action.sameAccount'))
    return
  }
  const ids = selected.map(item => item.id)
  if (kind === 'label' && target) {
    void window.onemail.setLabels(ids,[target],true).then(() => state.loadMail()).catch(report)
  } else if (kind === 'folder') moveOut(ids,'move',target)
  else if (kind === 'archive' || kind === 'delete') moveOut(ids,kind)
}

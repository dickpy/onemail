import type { Draft, MessageDetail } from '../../shared/types'
import { cancelMarkRead, positionKey, useApp } from './store'
import { escapeHtml } from './utils'
import i18n from './i18n'

export function replyDraft(message: MessageDetail, mode: Draft['mode'], text?: string): Partial<Draft> {
  const own = new Set(useApp.getState().accounts.flatMap(account => [account.email,...account.aliases]).map(email => email.toLowerCase()))
  const forward = mode === 'forward'
  const external = (items: Array<{ name: string; email: string }>) =>
    items.filter(item => item.email && !own.has(item.email.toLowerCase()))
  const sentLike = own.has(message.from.email.toLowerCase())
  const to = forward ? [] :
    external(message.replyTo ?? []).length ? external(message.replyTo ?? []).slice(0, 1) :
    sentLike ? external([...message.to, ...message.cc]).slice(0, 1) :
    [message.from]
  const cc = mode === 'replyAll' ? [...message.to,...message.cc].filter(item => {
    if (own.has(item.email.toLowerCase())) return false
    if (to.some(target => target.email.toLowerCase() === item.email.toLowerCase())) return false
    own.add(item.email.toLowerCase())
    return true
  }) : []
  const quoted = message.text || message.html.replace(/<[^>]+>/g,' ').slice(0,8000)
  const quote = `<blockquote type="cite">${escapeHtml(quoted).replace(/\n/g,'<br>')}</blockquote>`
  return {
    mode, accountId:message.accountId, sourceId:message.id, to, cc,
    from: sentLike ? message.from.email : undefined,
    subject: forward ? `Fwd: ${message.subject}` : /^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`,
    text:text ?? `\n\n${quoted}`,
    html:text == null ? `<div><br></div>${quote}` : `<div>${escapeHtml(text).replace(/\n/g,'<br>')}</div>`,
    inReplyTo:forward ? undefined : message.messageId,
    references:forward ? [] : [...(message.references ?? []),message.messageId].filter(Boolean),
    attachments:forward ? message.attachments.filter(item => item.path).map(item => ({...item,path:item.path!})) : []
  }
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

export async function changeFlags(ids:string[],flags:{seen?:boolean;flagged?:boolean}) {
  if (flags.seen !== undefined && ids.includes(useApp.getState().selectedMessage?.id ?? '')) cancelMarkRead()
  await window.onemail.setFlags(ids,flags)
  await useApp.getState().loadMail()
}

export function moveOut(ids: string[], action:'archive'|'delete'|'move'|'spam'|'snooze', value?: string | number) {
  const state = useApp.getState()
  const targets = [...new Set(ids)].filter(id => !state.hiddenIds.includes(id) && !id.startsWith('draft:'))
  if (!targets.length) return
  const before = positionKey(state)
  const current = state.selectedMessage
  const list = visibleRows()
  const index = list.findIndex(item => item.id === current?.id)
  const next = list.slice(index+1).find(item => !targets.includes(item.id)) ??
    list.slice(0,index).reverse().find(item => !targets.includes(item.id))
  const moveReader = current && targets.includes(current.id)
  useApp.setState({hiddenIds:[...state.hiddenIds,...targets],selectedIds:[]})
  if (moveReader) {
    state.closeMessage()
    if (next) void state.openMessage(next.id)
  }
  const unhide = () => useApp.setState(now => ({hiddenIds:now.hiddenIds.filter(id => !targets.includes(id))}))
  const perform = async () => {
    try {
      if (action === 'snooze') await window.onemail.snoozeMessages(targets,Number(value))
      else if (action === 'move') await window.onemail.moveMessages(targets,String(value))
      else if (action === 'spam') await window.onemail.spamMessages(targets)
      else if (action === 'archive') await window.onemail.archiveMessages(targets)
      else await window.onemail.deleteMessages(targets)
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
      if (moveReader && positionKey(useApp.getState()) === before) void state.openMessage(current.id)
    })
  } else void perform()
}

export const dragType = 'application/x-onemail-ids'

export function handleDrop(event: React.DragEvent, kind:'label'|'folder'|'archive'|'delete', target?:string, accountId?:string) {
  if (!event.dataTransfer.types.includes(dragType)) return
  event.preventDefault()
  event.stopPropagation()
  const state = useApp.getState()
  const requested = JSON.parse(event.dataTransfer.getData(dragType)) as string[]
  const selected = state.messages.filter(item => requested.includes(item.id) && !item.localDraftId)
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

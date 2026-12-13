import crypto from 'node:crypto'
import type { McpApproval } from '../shared/types'
import { getSettings } from './store'
import { emit } from './events'
import { getMessageSummary } from './db'
import { getAccount } from './accounts'
import { currentJob } from './aiRuntime'
import { mainT } from './i18n'

const pending = new Map<string, (approved: boolean, selected?: string[]) => void>()

export async function requestApproval(tool: string, args: Record<string, unknown>, summary: string): Promise<boolean> {
  const settings = getSettings()
  if (settings.mcp.readOnly) return false
  const ids = Array.isArray(args.ids) ? [...new Set(args.ids.map(String))] : []
  if (!settings.mcp.requireApproval) return true
  const job = currentJob()
  job?.signal.throwIfAborted()
  const id = crypto.randomUUID()
  const items = ids.map(messageId => {
    const message = getMessageSummary(messageId)
    if (!message) throw new Error(mainT('err.pendingMailChanged'))
    return { id:messageId, subject:message.subject, sender:message.from.name || message.from.email, account:getAccount(message.accountId)?.email || '' }
  })
  const approval: McpApproval = { id, tool, summary, args, items, sessionId:job?.sessionId }
  return await new Promise<boolean>((resolve) => {
    const cancel = () => resolveApproval(id,false)
    const timer = setTimeout(cancel,300_000)
    pending.set(id, (approved, selected) => {
      clearTimeout(timer)
      job?.signal.removeEventListener('abort',cancel)
      emit({ type:'approval-ended',payload:id })
      if (approved && ids.length) {
        const allowed = selected ? ids.filter(item => selected.includes(item)) : ids
        args.ids = allowed
        if (!allowed.length) return resolve(false)
      }
      resolve(approved && !job?.signal.aborted && !getSettings().mcp.readOnly)
    })
    job?.signal.addEventListener('abort',cancel,{once:true})
    emit({ type: 'mcp-approval', payload: approval })
  })
}

export function resolveApproval(id: string, approved: boolean, selected?: string[]): void {
  const resolve = pending.get(id)
  if (!resolve) return
  pending.delete(id)
  resolve(approved, selected)
}

import crypto from 'node:crypto'
import type { McpApproval } from '../shared/types'
import { getSettings } from './store'
import { emit } from './events'

const pending = new Map<string, (approved: boolean) => void>()

export async function requestApproval(tool: string, args: Record<string, unknown>, summary: string): Promise<boolean> {
  const settings = getSettings()
  if (settings.mcp.readOnly) return false
  if (!settings.mcp.requireApproval) return true
  const id = crypto.randomUUID()
  const approval: McpApproval = { id, tool, summary, args }
  return await new Promise<boolean>((resolve) => {
    pending.set(id, resolve)
    emit({ type: 'mcp-approval', payload: approval })
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id)
        resolve(false)
      }
    }, 300_000)
  })
}

export function resolveApproval(id: string, approved: boolean): void {
  const resolve = pending.get(id)
  if (!resolve) return
  pending.delete(id)
  resolve(approved)
}

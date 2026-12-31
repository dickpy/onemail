import type { AgentEffort, ModelProfile } from '../shared/types'

export function requestBody(body: Record<string, unknown>, profile?: ModelProfile, effort?: AgentEffort) {
  if (profile?.context) {
    // Estimate serialized messages and tool schemas, including non-ASCII text.
    const text = JSON.stringify(body)
    const ascii = text.match(/[\x00-\x7f]/g)?.length ?? 0
    const remaining = profile.context - Math.ceil(text.length - ascii * 0.75)
    if (remaining < 1) throw new Error('Context window exceeded / 超出模型上下文窗口，请缩短输入或新建对话')
    body.max_tokens = Math.min(remaining, profile.output ?? Number(body.max_tokens ?? remaining))
  } else if (profile?.output) body.max_tokens = profile.output
  const level = effort ?? profile?.effort
  if (profile?.nativeEffort && level && !('system' in body)) body.reasoning_effort = level
  return JSON.stringify(body)
}

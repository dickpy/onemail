import type { AIChannel, AISettings } from './types'
import { isMagpieUrl } from './aiProviders'

// A provider login may use the same bridge. Keep those channels independent.
export function isMagpieImport(c: AIChannel) {
  return !c.loginProvider && !c.apiKey && /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/v1)?\/?$/i.test(c.baseUrl) && (c.preset === 'magpie' ||
    (!c.preset && c.name === 'Magpie' && isMagpieUrl(c.baseUrl)))
}

export function mergeMagpie(ai: AISettings, protectedIds: Record<string,string> = {}): AISettings {
  const imports = ai.channels.filter(c => isMagpieImport(c) && !protectedIds[c.id])
  if (imports.length < 2) return ai
  const keep = imports.find(c => c.id === ai.activeChannelId) ??
    imports.find(c => c.id === ai.modelRefs?.default?.channelId) ?? imports[0]
  const ids = new Set(imports.map(c => c.id))
  const manualModels = [...new Set(imports.flatMap(c => c.manualModels ?? []))]
  const models = [...new Set([...imports.flatMap(c => c.models), ...manualModels])]
  const merged = {...keep, models, manualModels, preset:'magpie'}
  const modelRefs = {...ai.modelRefs}
  for (const role of Object.keys(modelRefs) as (keyof typeof modelRefs)[]) {
    const ref = modelRefs[role]
    if (ref && ids.has(ref.channelId)) modelRefs[role] = {...ref, channelId:keep.id}
  }
  const accountChannels = Object.fromEntries(Object.entries(ai.accountChannels ?? {}).map(
    ([account,id]) => [account,ids.has(id) ? keep.id : id]))
  return {...ai, channels:ai.channels.filter(c => !ids.has(c.id) || c === keep).map(c => c === keep ? merged : c),
    activeChannelId:ids.has(ai.activeChannelId) ? keep.id : ai.activeChannelId, modelRefs:ai.modelRefs ? modelRefs : undefined, accountChannels}
}

export function syncMagpie(ai: AISettings, incoming: AIChannel): AISettings {
  const existing = ai.channels.find(isMagpieImport)
  const models = [...new Set([...incoming.models,...(existing?.manualModels ?? [])])]
  if (!models.length) return ai
  const imported = existing ? {...existing, baseUrl:incoming.baseUrl, models, preset:'magpie'} : {...incoming,models}
  const channels = existing ? ai.channels.map(c => c === existing ? imported : c) : [...ai.channels,imported]
  const modelRefs = {...ai.modelRefs}
  for (const role of Object.keys(modelRefs) as (keyof typeof modelRefs)[]) {
    const ref = modelRefs[role]
    if (ref?.channelId === imported.id && !models.includes(ref.model)) {
      modelRefs[role] = {channelId:imported.id, model:models[0]}
    }
  }
  modelRefs.default ??= {channelId:imported.id, model:models[0]}
  return {...ai, channels, modelRefs, activeChannelId:ai.activeChannelId || imported.id}
}

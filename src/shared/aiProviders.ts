export const loginProviders = {
  openai: 'codex',
  anthropic: 'claude',
  gemini: 'gemini',
  copilot: 'copilot',
  workbuddy: 'workbuddy',
  'workbuddy-ai': 'workbuddy-ai',
  qoder: 'qoder',
  'qoder-cn': 'qoder-cn',
  'qoder-team': 'qoder-team',
  qwenwork: 'qwenwork',
  'qwenwork-enterprise': 'qwenwork-enterprise',
  'qwenwork-intl': 'qwenwork-intl',
  'opencode-zen': 'opencode-zen-free'
} as const

export type LoginProvider = typeof loginProviders[keyof typeof loginProviders]

export const nativeLoginSites: Record<string, string> = {
  workbuddy: 'https://www.workbuddy.cn',
  'workbuddy-ai': 'https://www.workbuddy.ai',
  qoder: 'https://qoder.com',
  'qoder-cn': 'https://qoder.cn',
  'qoder-team': 'https://qoder.com.cn',
  qwenwork: 'https://qwenwork.cn',
  'qwenwork-enterprise': 'https://qwenwork.cn',
  'qwenwork-intl': 'https://qwenwork.ai'
}

export function isNativeLogin(provider: string | undefined) {
  return Boolean(provider && Object.hasOwn(nativeLoginSites, provider))
}

export function isLocalModelChannel(channel: { baseUrl: string; preset?: string; loginProvider?: LoginProvider }) {
  if (channel.loginProvider || channel.preset === 'magpie' || isMagpieUrl(channel.baseUrl)) return false
  return /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(channel.baseUrl)
}

export function isMagpieUrl(url: string) {
  return /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):3425(?:\/|$)/i.test(url)
}

export function providerModels(models: string[], login?: LoginProvider) {
  if (!login) return models
  return models.filter(model => model.startsWith(login + '/'))
}

export function inferPresetId(channel: { preset?: string; baseUrl: string }): string {
  if (channel.preset && channel.preset !== 'custom') return channel.preset
  if (isMagpieUrl(channel.baseUrl)) return 'magpie'
  const url = channel.baseUrl.toLowerCase()
  if (url.includes('deepseek')) return 'deepseek'
  if (url.includes('dashscope')) return 'qwen'
  if (url.includes('anthropic')) return 'anthropic'
  if (url.includes('generativelanguage')) return 'gemini'
  if (url.includes('z.ai') || url.includes('zhipu')) return 'zai'
  if (url.includes('moonshot')) return 'kimi'
  if (url.includes('minimax')) return 'minimax'
  if (url.includes('siliconflow')) return 'siliconflow'
  if (url.includes('openrouter')) return 'openrouter'
  if (url.includes('volces') || url.includes('ark.cn')) return 'doubao'
  if (url.includes('hunyuan')) return 'hunyuan'
  if (url.includes('qianfan') || url.includes('baidubce')) return 'wenxin'
  if (url.includes('xf-yun')) return 'spark'
  if (url.includes('stepfun')) return 'stepfun'
  if (url.includes('baichuan')) return 'baichuan'
  if (url.includes('lingyiwanwu')) return 'yi'
  if (url.includes('bigmodel')) return 'bigmodel'
  if (url.includes('groq')) return 'groq'
  if (url.includes('mistral')) return 'mistral'
  if (url.includes('x.ai')) return 'grok'
  if (url.includes('together')) return 'together'
  if (url.includes('perplexity')) return 'perplexity'
  if (url.includes('nvidia')) return 'nvidia'
  if (url.includes(':11434')) return 'ollama'
  if (url.includes('openai')) return 'openai'
  return 'custom'
}

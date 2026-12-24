export interface AIPreset {
  id: string
  name: string
  short: string
  baseUrl: string
  models: string[]
  needsKey: boolean
  loginOnly?: boolean
}

export const AI_PRESETS: AIPreset[] = [
  {
    id: 'deepseek', name: 'DeepSeek', short: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', needsKey: true,
    models: ['deepseek-chat', 'deepseek-reasoner']
  },
  {
    id: 'qwen', name: 'Qwen · 通义千问', short: 'Qwen', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', needsKey: true,
    models: ['qwen-plus', 'qwen-max', 'qwen-turbo', 'qwen3-max', 'qwen3-coder-plus']
  },
  {
    id: 'openai', name: 'ChatGPT · OpenAI', short: 'ChatGPT', baseUrl: 'https://api.openai.com/v1', needsKey: true,
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'gpt-5-mini', 'gpt-5']
  },
  {
    id: 'anthropic', name: 'Claude · Anthropic', short: 'Claude', baseUrl: 'https://api.anthropic.com/v1', needsKey: true,
    models: ['claude-sonnet-4-5', 'claude-opus-4-1', 'claude-haiku-4-5', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest']
  },
  {
    id: 'gemini', name: 'Gemini · Google', short: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', needsKey: true,
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash']
  },
  {
    id: 'zai', name: 'z.ai Coding Plan', short: 'z.ai', baseUrl: 'https://api.z.ai/api/coding/paas/v4', needsKey: true,
    models: ['glm-4.6', 'glm-4.5', 'glm-4.5-air']
  },
  {
    id: 'kimi', name: 'Kimi · Moonshot', short: 'Kimi', baseUrl: 'https://api.moonshot.cn/v1', needsKey: true,
    models: ['kimi-k2-0905-preview', 'kimi-k2-turbo-preview', 'moonshot-v1-32k', 'moonshot-v1-8k']
  },
  {
    id: 'minimax', name: 'MiniMax', short: 'MiniMax', baseUrl: 'https://api.minimaxi.com/v1', needsKey: true,
    models: ['MiniMax-M2', 'MiniMax-Text-01']
  },
  {
    id: 'siliconflow', name: 'SiliconFlow · 硅基流动', short: 'SiliconFlow', baseUrl: 'https://api.siliconflow.cn/v1', needsKey: true,
    models: ['deepseek-ai/DeepSeek-V3.2', 'Qwen/Qwen3-235B-A22B-Instruct-2507', 'deepseek-ai/DeepSeek-V3.1']
  },
  {
    id: 'openrouter', name: 'OpenRouter', short: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', needsKey: true,
    models: ['openai/gpt-4o-mini', 'anthropic/claude-sonnet-4.5', 'google/gemini-2.5-flash', 'deepseek/deepseek-chat']
  },
  {
    id: 'magpie', name: 'Magpie', short: 'Magpie', baseUrl: 'http://127.0.0.1:3425/v1', needsKey: false,
    models: []
  },
  {
    id: 'copilot', name: 'GitHub Copilot', short: 'Copilot', baseUrl: '', needsKey: false, loginOnly: true,
    models: []
  },
  {
    id: 'workbuddy', name: 'WorkBuddy', short: 'WorkBuddy', baseUrl: '', needsKey: false, loginOnly: true,
    models: []
  },
  {
    id: 'workbuddy-ai', name: 'WorkBuddy AI', short: 'WorkBuddy AI', baseUrl: '', needsKey: false, loginOnly: true,
    models: []
  },
  {
    id: 'qoder', name: 'Qoder', short: 'Qoder', baseUrl: '', needsKey: false, loginOnly: true,
    models: []
  },
  {
    id: 'qoder-cn', name: 'Qoder CN', short: 'Qoder CN', baseUrl: '', needsKey: false, loginOnly: true,
    models: []
  },
  {
    id: 'qoder-team', name: 'Qoder Teams', short: 'Qoder Teams', baseUrl: '', needsKey: false, loginOnly: true,
    models: []
  },
  {
    id: 'qwenwork', name: 'QwenWork', short: 'QwenWork', baseUrl: '', needsKey: false, loginOnly: true,
    models: []
  },
  {
    id: 'qwenwork-enterprise', name: 'QwenWork 企业版', short: 'QwenWork 企业版', baseUrl: '', needsKey: false, loginOnly: true,
    models: []
  },
  {
    id: 'qwenwork-intl', name: 'QwenWork Intl', short: 'QwenWork Intl', baseUrl: '', needsKey: false, loginOnly: true,
    models: []
  },
  {
    id: 'opencode-zen', name: 'OpenCode Zen Free', short: 'OpenCode Zen', baseUrl: '', needsKey: false, loginOnly: true,
    models: []
  },
  {
    id: 'ollama', name: 'Ollama（本地）', short: 'Ollama', baseUrl: 'http://127.0.0.1:11434/v1', needsKey: false,
    models: []
  },
  {
    id: 'doubao', name: '豆包 · 火山方舟', short: 'Doubao', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', needsKey: true,
    models: ['doubao-seed-1-6-250615', 'doubao-seed-1-6-flash-250615', 'doubao-1-5-pro-32k-250115']
  },
  {
    id: 'hunyuan', name: '腾讯混元', short: 'Hunyuan', baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1', needsKey: true,
    models: ['hunyuan-turbos-latest', 'hunyuan-t1-latest', 'hunyuan-large', 'hunyuan-standard']
  },
  {
    id: 'wenxin', name: '文心 · 百度千帆', short: 'ERNIE', baseUrl: 'https://qianfan.baidubce.com/v2', needsKey: true,
    models: ['ernie-4.5-turbo-128k', 'ernie-4.5-8k-preview', 'ernie-x1-turbo-32k', 'ernie-4.0-turbo-8k']
  },
  {
    id: 'spark', name: '讯飞星火', short: 'Spark', baseUrl: 'https://spark-api-open.xf-yun.com/v1', needsKey: true,
    models: ['4.0Ultra', 'generalv3.5', 'max-32k', 'lite']
  },
  {
    id: 'stepfun', name: '阶跃星辰', short: 'StepFun', baseUrl: 'https://api.stepfun.com/v1', needsKey: true,
    models: ['step-2-16k', 'step-2-mini', 'step-1-8k', 'step-1-flash']
  },
  {
    id: 'baichuan', name: '百川智能', short: 'Baichuan', baseUrl: 'https://api.baichuan-ai.com/v1', needsKey: true,
    models: ['Baichuan4', 'Baichuan3-Turbo', 'Baichuan3-Turbo-128k']
  },
  {
    id: 'yi', name: '零一万物', short: 'Yi', baseUrl: 'https://api.lingyiwanwu.com/v1', needsKey: true,
    models: ['yi-lightning', 'yi-large', 'yi-medium', 'yi-vision']
  },
  {
    id: 'bigmodel', name: '智谱 GLM · 开放平台', short: 'GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', needsKey: true,
    models: ['glm-4.5', 'glm-4.5-air', 'glm-4-plus', 'glm-4-flash']
  },
  {
    id: 'groq', name: 'Groq', short: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', needsKey: true,
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'moonshotai/kimi-k2-instruct']
  },
  {
    id: 'mistral', name: 'Mistral', short: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', needsKey: true,
    models: ['mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest', 'codestral-latest']
  },
  {
    id: 'grok', name: 'xAI Grok', short: 'Grok', baseUrl: 'https://api.x.ai/v1', needsKey: true,
    models: ['grok-4', 'grok-3', 'grok-3-mini', 'grok-4-fast-reasoning']
  },
  {
    id: 'together', name: 'Together AI', short: 'Together', baseUrl: 'https://api.together.xyz/v1', needsKey: true,
    models: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-72B-Instruct-Turbo', 'openai/gpt-oss-120b']
  },
  {
    id: 'perplexity', name: 'Perplexity', short: 'Perplexity', baseUrl: 'https://api.perplexity.ai', needsKey: true,
    models: ['sonar', 'sonar-pro', 'sonar-reasoning', 'sonar-reasoning-pro']
  },
  {
    id: 'nvidia', name: 'NVIDIA NIM', short: 'NVIDIA', baseUrl: 'https://integrate.api.nvidia.com/v1', needsKey: true,
    models: ['deepseek-ai/deepseek-r1', 'meta/llama-3.3-70b-instruct', 'qwen/qwen2.5-coder-32b-instruct', 'nvidia/llama-3.1-nemotron-70b-instruct']
  },
  {
    id: 'custom', name: '自定义渠道', short: '自定义', baseUrl: '', needsKey: false,
    models: []
  }
]

export function presetById(id: string | undefined): AIPreset | undefined {
  return AI_PRESETS.find(item => item.id === id)
}

export { inferPresetId } from '../../../shared/aiProviders'

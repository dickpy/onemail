import { Bird, Box, Server } from 'lucide-react'
import { cn } from '../utils'
import deepseek from '../assets/ai/deepseek.svg'
import qwen from '../assets/ai/qwen.svg'
import openai from '../assets/ai/openai.svg'
import claude from '../assets/ai/claude.svg'
import gemini from '../assets/ai/gemini.svg'
import zhipu from '../assets/ai/zhipu.svg'
import kimi from '../assets/ai/kimi.svg'
import minimax from '../assets/ai/minimax.svg'
import siliconflow from '../assets/ai/siliconflow.svg'
import openrouter from '../assets/ai/openrouter.svg'
import ollama from '../assets/ai/ollama.svg'
import doubao from '../assets/ai/doubao.svg'
import hunyuan from '../assets/ai/hunyuan.svg'
import wenxin from '../assets/ai/wenxin.svg'
import spark from '../assets/ai/spark.svg'
import stepfun from '../assets/ai/stepfun.svg'
import baichuan from '../assets/ai/baichuan.svg'
import yi from '../assets/ai/yi.svg'
import groq from '../assets/ai/groq.svg'
import mistral from '../assets/ai/mistral.svg'
import grok from '../assets/ai/grok.svg'
import together from '../assets/ai/together.svg'
import perplexity from '../assets/ai/perplexity.svg'
import nvidia from '../assets/ai/nvidia.svg'
import copilot from '../assets/ai/copilot.svg'
import magpie from '../assets/ai/magpie.svg'
import workbuddy from '../assets/ai/workbuddy.svg'
import qoder from '../assets/ai/qoder.svg'
import qwenwork from '../assets/ai/qwenwork.png'
import opencode from '../assets/ai/opencode.png'

const icons: Record<string, string> = {
  deepseek, qwen, openai, anthropic: claude, gemini, zai: zhipu, bigmodel: zhipu, kimi, minimax, siliconflow,
  openrouter, ollama, doubao, hunyuan, wenxin, spark, stepfun, baichuan, yi, groq, mistral, grok, together,
  perplexity, nvidia, copilot, magpie, workbuddy, 'workbuddy-ai': workbuddy, qoder, 'qoder-cn': qoder,
  'qoder-team': qoder, qwenwork, 'qwenwork-enterprise': qwenwork, 'qwenwork-intl': qwenwork, 'opencode-zen': opencode
}

const appIcons = new Set([
  'qoder', 'qoder-cn', 'qoder-team', 'qwenwork', 'qwenwork-enterprise', 'qwenwork-intl',
  'workbuddy', 'workbuddy-ai', 'opencode-zen'
])

export function AIProviderIcon({ preset, size = 28, className }: { preset?: string; size?: number; className?: string }) {
  const icon = preset ? icons[preset] : undefined
  const ratio = preset && appIcons.has(preset) ? 0.92 : 0.62
  const Fallback = preset === 'magpie' ? Bird : preset === 'model' ? Box : Server
  return <span
    className={cn('ai-provider-icon', !icon && 'is-custom', className)}
    data-preset={preset}
    style={{ width: size, height: size, borderRadius: Math.max(8, Math.round(size * 0.27)) }}
    aria-hidden="true"
  >
    {icon
      ? <img src={icon} alt="" width={Math.round(size * ratio)} height={Math.round(size * ratio)} draggable={false} />
      : <Fallback size={Math.round(size * 0.74)} />}
  </span>
}

const families: [RegExp, string][] = [
  [/deepseek|^ds[-_]/, 'deepseek'],
  [/^gpt|^o[134]($|-)|codex|chatgpt/, 'openai'],
  [/claude|^(sonnet|opus|haiku)/, 'anthropic'],
  [/gemini|gemma/, 'gemini'],
  [/qwen|qwq/, 'qwen'],
  [/kimi|moonshot/, 'kimi'],
  [/glm|zhipu/, 'zai'],
  [/minimax/, 'minimax'],
  [/hunyuan|^hy[0-9]/, 'hunyuan'],
  [/doubao|seedance/, 'doubao'],
  [/grok/, 'grok'],
  [/mistral|codestral|mixtral/, 'mistral'],
  [/ernie/, 'wenxin'],
  [/^step-/, 'stepfun'],
  [/sonar/, 'perplexity']
]

export function ModelIcon({ model, preset, size = 20 }: { model: string; preset?: string; size?: number }) {
  const parts = model.toLowerCase().split('/')
  const name = parts.at(-1) || ''
  const family = families.find(([pattern]) => pattern.test(name))?.[1]
  const owner = parts.length > 1 ? parts[0] : ''
  const provider = family || (icons[owner] ? owner : preset)
  return <AIProviderIcon preset={provider && (icons[provider] || provider === 'magpie') ? provider : 'model'} size={size}/>
}

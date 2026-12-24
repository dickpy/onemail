import { Server } from 'lucide-react'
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

const icons: Record<string, string> = {
  deepseek, qwen, openai, anthropic: claude, gemini, zai: zhipu, bigmodel: zhipu, kimi, minimax, siliconflow,
  openrouter, ollama, doubao, hunyuan, wenxin, spark, stepfun, baichuan, yi, groq, mistral, grok, together,
  perplexity, nvidia
}

export function AIProviderIcon({ preset, size = 28, className }: { preset?: string; size?: number; className?: string }) {
  const icon = preset ? icons[preset] : undefined
  return <span
    className={cn('ai-provider-icon', !icon && 'is-custom', className)}
    data-preset={preset}
    style={{ width: size, height: size, borderRadius: Math.max(8, Math.round(size * 0.27)) }}
    aria-hidden="true"
  >
    {icon
      ? <img src={icon} alt="" width={Math.round(size * 0.62)} height={Math.round(size * 0.62)} draggable={false} />
      : <Server size={Math.round(size * 0.48)} />}
  </span>
}

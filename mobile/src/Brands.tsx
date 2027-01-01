import { createContext, useContext } from 'react'
import { AtSign, Blocks, ArrowUpRight } from 'lucide-react'
import qq from '../../src/renderer/src/assets/qqmail.png'
import netease from '../../src/renderer/src/assets/netease-mail.png'
import feishu from '../../src/renderer/src/assets/mail/feishu.png'
import aliyun from '../../src/renderer/src/assets/mail/aliyun.png'
import qiye from '../../src/renderer/src/assets/mail/netease-qiye.png'
import exmail from '../../src/renderer/src/assets/mail/exmail.png'
import mail189 from '../../src/renderer/src/assets/mail/mail189.png'
import outlook from '../../src/renderer/src/assets/mail/outlook-official.png'
import { examples, DEMO, native } from './data'
import links from './links.json'

export const mailServices = [
  ['qq', 'QQ 邮箱', 'qq.com', 'foxmail.com', 'vip.qq.com', 'vip.foxmail.com'],
  ['netease', '网易 163', '163.com'],
  ['gmail', 'Gmail', 'gmail.com', 'googlemail.com'],
  ['mail126', '网易 126', '126.com'],
  ['yeah', '网易 Yeah', 'yeah.net'],
  ['mail189', '天翼邮箱', '189.cn'],
  ['exmail', '腾讯企业邮', 'exmail.qq.com'],
  ['feishu', '飞书邮箱', 'feishu.cn'],
  ['qiye', '网易企业邮', 'qiye.163.com', 'ym.163.com'],
  ['aliyun', '阿里企业邮', 'qiye.aliyun.com'],
  ['aliyunPersonal', '阿里邮箱', 'aliyun.com'],
  ['custom', '其他邮箱', ''],
].map(([id, name, domain, ...other]) => ({ id, name, domain, domains: [domain, ...other] }))
export function detect(email: string) {
  const domain = email.trim().split('@')[1]?.toLowerCase()
  return domain ? mailServices.find((s) => s.domains.includes(domain)) : undefined
}
export const MailBrands = createContext<Record<string, string>>({})
const brand: Record<string, string> = {
  qq,
  netease,
  feishu,
  aliyun,
  aliyunPersonal: aliyun,
  qiye,
  exmail,
  mail189,
  mail126: netease,
  yeah: netease,
  outlook,
}
const icons = import.meta.glob<string>(
  '../../src/renderer/src/assets/ai/{deepseek,qwen,openai,kimi,minimax,zhipu,siliconflow,openrouter,gemini,doubao,hunyuan,wenxin,stepfun,mistral,groq,grok,perplexity,nvidia,together}.svg',
  {
    eager: true,
    query: '?url',
    import: 'default',
  },
)
export function Brand({ email = '', id, ai = false }: { email?: string; id?: string; ai?: boolean }) {
  const ids = useContext(MailBrands)
  const key =
    id ||
    ids[email] ||
    detect(email)?.id ||
    (/@(outlook|hotmail|live)\.com$/i.test(email) ? 'outlook' : 'custom')
  const src = ai
    ? icons['../../src/renderer/src/assets/ai/' + (key === 'bigmodel' ? 'zhipu' : key) + '.svg']
    : brand[key]
  return (
    <span className="service-mark" aria-hidden="true" data-brand={key}>
      {(examples && email === DEMO) || key === 'local' ? (
        <img src="/xiaoyou.png" alt="" />
      ) : key === 'gmail' ? (
        <GmailMark />
      ) : src ? (
        <img src={src} alt="" />
      ) : ai ? (
        <Blocks />
      ) : (
        <AtSign />
      )}
    </span>
  )
}
export function Help({ id, label, notify }: { id: string; label: string; notify: (v: string) => void }) {
  const page = id === 'aliyunPersonal' ? 'aliyun' : id
  const href = links[page as keyof typeof links]
  if (!href) return null
  return (
    <button
      className="service-help"
      type="button"
      onClick={() =>
        window.Onemail
          ? void native('help', { page }).catch((e) => notify(e.message))
          : window.open(href, '_blank', 'noopener,noreferrer')
      }
    >
      {label}
      <ArrowUpRight />
    </button>
  )
}

function GmailMark() {
  return (
    <svg viewBox="0 0 32 32" width="100%" height="100%">
      <rect width="32" height="32" rx="7" fill="#fff" />
      <path
        d="M6 10.4v12.4h3.7V14l6.3 4.7 6.3-4.7v8.8H26V10.4c0-1.4-1.6-2.2-2.7-1.4L16 14.7 8.7 9c-1.1-.8-2.7 0-2.7 1.4Z"
        fill="#EA4335"
      />
      <path d="M6 10.4v12.4h3.7V14L6 11.3Z" fill="#4285F4" />
      <path d="M22.3 14v8.8H26V10.4l-3.7 3.6Z" fill="#34A853" />
      <path d="m6 10.4 3.7 3.6V9.8L8.1 8.7C6.8 7.7 6 8.5 6 10.4Z" fill="#FBBC05" />
      <path d="m26 10.4-3.7 3.6V9.8l1.6-1.1c1.3-1 2.1-.2 2.1 1.7Z" fill="#EA4335" />
    </svg>
  )
}

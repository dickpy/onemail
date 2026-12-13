import dns from 'node:dns/promises'
import net from 'node:net'
import type { DetectedConfig, ProviderId } from '../shared/types'

interface Preset {
  provider: ProviderId
  domains: string[]
  imap: { host: string; port: number; secure: boolean }
  smtp: { host: string; port: number; secure: boolean; starttls?: boolean }
  auth: 'password' | 'oauth'
  sync: 'imap' | 'gmail' | 'graph'
  note?: string
}

const PRESETS: Preset[] = [
  {
    provider: 'gmail',
    domains: ['gmail.com', 'googlemail.com'],
    imap: { host: 'imap.gmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.gmail.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    note: 'Gmail 使用 App 专用密码；OAuth 可在设置中配置。'
  },
  {
    provider: 'icloud',
    domains: ['icloud.com', 'me.com', 'mac.com'],
    imap: { host: 'imap.mail.me.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.me.com', port: 587, secure: false, starttls: true },
    auth: 'password',
    sync: 'imap',
    note: 'iCloud 使用 App 专用密码。'
  },
  {
    provider: 'outlook',
    domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'outlook.cn'],
    imap: { host: 'outlook.office365.com', port: 993, secure: true },
    smtp: { host: 'smtp-mail.outlook.com', port: 587, secure: false, starttls: true },
    auth: 'password',
    sync: 'imap',
    note: 'Microsoft 账户可选用 Graph 连接，需在设置中登录。'
  },
  {
    provider: 'yahoo',
    domains: ['yahoo.com', 'ymail.com', 'rocketmail.com'],
    imap: { host: 'imap.mail.yahoo.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.yahoo.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    note: 'Yahoo 使用 App 专用密码。'
  },
  {
    provider: 'fastmail',
    domains: ['fastmail.com', 'fastmail.fm'],
    imap: { host: 'imap.fastmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.fastmail.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    note: 'Fastmail 使用 App 专用密码。'
  },
  {
    provider: 'zoho',
    domains: ['zoho.com', 'zohomail.com'],
    imap: { host: 'imap.zoho.com', port: 993, secure: true },
    smtp: { host: 'smtp.zoho.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap'
  },
  {
    provider: 'aol',
    domains: ['aol.com'],
    imap: { host: 'imap.aol.com', port: 993, secure: true },
    smtp: { host: 'smtp.aol.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap'
  },
  {
    provider: 'spacemail',
    domains: ['spacemail.com'],
    imap: { host: 'mail.spacemail.com', port: 993, secure: true },
    smtp: { host: 'mail.spacemail.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap'
  },
  {
    provider: 'netease',
    domains: ['163.com', 'vip.163.com'],
    imap: { host: 'imap.163.com', port: 993, secure: true },
    smtp: { host: 'smtp.163.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    note: '网易邮箱需先在网页版开启 IMAP/SMTP 服务，并使用客户端授权密码登录。'
  },
  {
    provider: 'netease',
    domains: ['126.com', 'vip.126.com'],
    imap: { host: 'imap.126.com', port: 993, secure: true },
    smtp: { host: 'smtp.126.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    note: '网易邮箱需先在网页版开启 IMAP/SMTP 服务，并使用客户端授权密码登录。'
  },
  {
    provider: 'netease',
    domains: ['yeah.net', 'vip.yeah.net'],
    imap: { host: 'imap.yeah.net', port: 993, secure: true },
    smtp: { host: 'smtp.yeah.net', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    note: '网易邮箱需先在网页版开启 IMAP/SMTP 服务，并使用客户端授权密码登录。'
  },
  {
    provider: 'netease',
    domains: ['188.com', 'vip.188.com'],
    imap: { host: 'imap.188.com', port: 993, secure: true },
    smtp: { host: 'smtp.188.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    note: '网易邮箱需先在网页版开启 IMAP/SMTP 服务，并使用客户端授权密码登录。'
  },
  {
    provider: 'qq',
    domains: ['qq.com', 'foxmail.com', 'vip.qq.com', 'vip.foxmail.com'],
    imap: { host: 'imap.qq.com', port: 993, secure: true },
    smtp: { host: 'smtp.qq.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    note: 'QQ 邮箱需在设置中开启 IMAP/SMTP 服务，并使用授权码登录。'
  }
]

function presetForEmail(email: string): Preset | undefined {
  const domain = email.split('@')[1]?.toLowerCase() ?? ''
  return PRESETS.find((item) => item.domains.includes(domain))
}

async function probe(host: string, port: number, timeout = 4500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port })
    const done = (value: boolean) => {
      socket.destroy()
      resolve(value)
    }
    socket.setTimeout(timeout)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

async function mxGuess(email: string): Promise<DetectedConfig | null> {
  const domain = email.split('@')[1]
  if (!domain) return null
  try {
    const records = await dns.resolveMx(domain)
    const hosts = records.map((record) => record.exchange.toLowerCase())
    const candidate = hosts.find((host) => /imap/.test(host)) ?? hosts[0]
    if (!candidate) return null
    const base = candidate
      .replace(/^mx\d*\./, '')
      .replace(/^mail\d*\./, '')
      .replace(/^smtp\d*\./, '')
    const imapHost = candidate.includes('imap') ? candidate : `imap.${base}`
    const smtpHost = candidate.includes('smtp') ? candidate : `smtp.${base}`
    if (await probe(imapHost, 993)) {
      return {
        provider: 'imap',
        source: 'dns',
        imap: { host: imapHost, port: 993, secure: true },
        smtp: { host: smtpHost, port: 465, secure: true },
        auth: 'password',
        sync: 'imap',
        note: `根据 ${domain} 的 MX 记录推断，请检查服务器名。`
      }
    }
  } catch {
    // ignored
  }
  return null
}

async function thunderbirdConfig(email: string): Promise<DetectedConfig | null> {
  const domain = email.split('@')[1]
  if (!domain) return null
  const urls = [
    `https://autoconfig.thunderbird.net/v1.1/${domain}`,
    `https://autoconfig.${domain}/mail/config-v1.1.xml`,
    `https://${domain}/.well-known/autoconfig/mail/config-v1.1.xml`
  ]
  for (const url of urls) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 6000)
      const response = await fetch(url, { signal: controller.signal })
      clearTimeout(timer)
      if (!response.ok) continue
      const xml = await response.text()
      const imap = parseServer(xml, 'imap')
      const smtp = parseServer(xml, 'smtp')
      if (imap && smtp) {
        return {
          provider: 'imap',
          source: url.includes('thunderbird') ? 'thunderbird' : 'domain',
          imap,
          smtp,
          auth: 'password',
          sync: 'imap'
        }
      }
    } catch {
      // next source
    }
  }
  return null
}

function parseServer(xml: string, type: 'imap' | 'smtp') {
  const block = xml.match(new RegExp(`<${type}[^>]*>[\\s\\S]*?</${type}>`, 'i'))?.[0]
  if (!block) return null
  const host = block.match(/<hostname>([^<]+)<\/hostname>/i)?.[1]
  const port = Number(block.match(/<port>(\d+)<\/port>/i)?.[1] ?? (type === 'imap' ? 993 : 587))
  const socket = block.match(/<socketType>([^<]+)<\/socketType>/i)?.[1]?.toUpperCase()
  if (!host) return null
  return {
    host,
    port,
    secure: socket === 'SSL' || port === 993 || port === 465,
    starttls: socket === 'STARTTLS'
  }
}

export async function detectAccount(email: string): Promise<DetectedConfig> {
  const preset = presetForEmail(email)
  if (preset) {
    return {
      provider: preset.provider,
      source: 'known',
      imap: { ...preset.imap, username: email },
      smtp: { ...preset.smtp, username: email },
      auth: preset.auth,
      sync: preset.sync,
      note: preset.note
    }
  }
  const discovered = (await thunderbirdConfig(email)) ?? (await mxGuess(email))
  if (discovered) return discovered
  return {
    provider: 'imap',
    source: 'known',
    imap: { host: `imap.${email.split('@')[1] ?? 'example.com'}`, port: 993, secure: true, username: email },
    smtp: { host: `smtp.${email.split('@')[1] ?? 'example.com'}`, port: 465, secure: true, username: email },
    auth: 'password',
    sync: 'imap',
    note: '没有找到自动配置，服务器名是猜测值，请在连接前检查。'
  }
}

import dns from 'node:dns/promises'
import net from 'node:net'
import type { DetectedConfig, ProviderId } from '../shared/types'
import { mainT } from './i18n'

interface Preset {
  provider: ProviderId
  domains: string[]
  imap: { host: string; port: number; secure: boolean }
  smtp: { host: string; port: number; secure: boolean; starttls?: boolean }
  auth: 'password' | 'oauth'
  sync: 'imap' | 'gmail' | 'graph'
  noteKey?: string
}

const PRESETS: Preset[] = [
  {
    provider: 'gmail',
    domains: ['gmail.com', 'googlemail.com'],
    imap: { host: 'imap.gmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.gmail.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.gmail'
  },
  {
    provider: 'icloud',
    domains: ['icloud.com', 'me.com', 'mac.com'],
    imap: { host: 'imap.mail.me.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.me.com', port: 587, secure: false, starttls: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.icloud'
  },
  {
    provider: 'outlook',
    domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'outlook.cn'],
    imap: { host: 'outlook.office365.com', port: 993, secure: true },
    smtp: { host: 'smtp-mail.outlook.com', port: 587, secure: false, starttls: true },
    auth: 'oauth',
    sync: 'graph',
    noteKey: 'note.microsoft'
  },
  {
    provider: 'yahoo',
    domains: ['yahoo.com', 'ymail.com', 'rocketmail.com'],
    imap: { host: 'imap.mail.yahoo.com', port: 993, secure: true },
    smtp: { host: 'smtp.mail.yahoo.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.yahoo'
  },
  {
    provider: 'fastmail',
    domains: ['fastmail.com', 'fastmail.fm'],
    imap: { host: 'imap.fastmail.com', port: 993, secure: true },
    smtp: { host: 'smtp.fastmail.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.fastmail'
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
    noteKey: 'note.netease'
  },
  {
    provider: 'netease',
    domains: ['126.com', 'vip.126.com'],
    imap: { host: 'imap.126.com', port: 993, secure: true },
    smtp: { host: 'smtp.126.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.netease'
  },
  {
    provider: 'netease',
    domains: ['yeah.net', 'vip.yeah.net'],
    imap: { host: 'imap.yeah.net', port: 993, secure: true },
    smtp: { host: 'smtp.yeah.net', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.netease'
  },
  {
    provider: 'netease',
    domains: ['188.com', 'vip.188.com'],
    imap: { host: 'imap.188.com', port: 993, secure: true },
    smtp: { host: 'smtp.188.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.netease'
  },
  {
    provider: 'qq',
    domains: ['qq.com', 'foxmail.com', 'vip.qq.com', 'vip.foxmail.com'],
    imap: { host: 'imap.qq.com', port: 993, secure: true },
    smtp: { host: 'smtp.qq.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.qq'
  },
  {
    provider: 'feishu',
    domains: ['feishu.cn'],
    imap: { host: 'imap.feishu.cn', port: 993, secure: true },
    smtp: { host: 'smtp.feishu.cn', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.feishu'
  },
  {
    provider: 'feishu',
    domains: ['larksuite.com'],
    imap: { host: 'imap.larksuite.com', port: 993, secure: true },
    smtp: { host: 'smtp.larksuite.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.feishu'
  },
  {
    provider: 'aliyun',
    domains: ['aliyun.com'],
    imap: { host: 'imap.aliyun.com', port: 993, secure: true },
    smtp: { host: 'smtp.aliyun.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.aliyun'
  },
  {
    provider: 'exmail',
    domains: ['exmail.qq.com'],
    imap: { host: 'imap.exmail.qq.com', port: 993, secure: true },
    smtp: { host: 'smtp.exmail.qq.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.exmail'
  },
  {
    provider: 'netease-enterprise',
    domains: ['qiye.163.com'],
    imap: { host: 'imap.qiye.163.com', port: 993, secure: true },
    smtp: { host: 'smtp.qiye.163.com', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.neteaseEnterprise'
  },
  {
    provider: 'mail189',
    domains: ['189.cn'],
    imap: { host: 'imap.189.cn', port: 993, secure: true },
    smtp: { host: 'smtp.189.cn', port: 465, secure: true },
    auth: 'password',
    sync: 'imap',
    noteKey: 'note.mail189'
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
        note: mainT('note.dnsGuess', { domain })
      }
    }
  } catch {
    // ignored
  }
  return null
}

async function microsoft365Config(email: string): Promise<DetectedConfig | null> {
  const domain = email.split('@')[1]?.toLowerCase()
  if (!domain) return null
  try {
    const records = await dns.resolveMx(domain)
    const microsoftHost = records
      .map(record => record.exchange.toLowerCase())
      .find(host => /\.mail\.protection\.outlook\.(?:com|de|cn)$/i.test(host))
    if (!microsoftHost) return null
    return {
      provider: 'outlook',
      source: 'domain',
      imap: { host: 'outlook.office365.com', port: 993, secure: true, username: email },
      smtp: { host: 'smtp.office365.com', port: 587, secure: false, starttls: true, username: email },
      auth: 'oauth',
      sync: 'graph',
      note: mainT('note.microsoft365')
    }
  } catch {
    return null
  }
}

async function hostedMailConfig(email: string): Promise<DetectedConfig | null> {
  const domain = email.split('@')[1]?.toLowerCase()
  if (!domain) return null
  try {
    const hosts = (await dns.resolveMx(domain)).map(record => record.exchange.toLowerCase())
    const provider = hosts.some(host => /(?:^|\.)feishu\.cn$/.test(host) || /(?:^|\.)larksuite\.com$/.test(host)) ? 'feishu'
      : hosts.some(host => /(?:^|\.)qiye\.aliyun\.com$/.test(host) || /(?:^|\.)mail\.aliyun\.com$/.test(host)) ? 'aliyun'
        : hosts.some(host => /(?:^|\.)mxbiz\d*\.qq\.com$/.test(host) || /(?:^|\.)exmail\.qq\.com$/.test(host)) ? 'exmail'
          : hosts.some(host => /(?:^|\.)qiye\.163\.com$/.test(host) || /(?:^|\.)ym\.163\.com$/.test(host)) ? 'netease-enterprise'
            : hosts.some(host => /(?:^|\.)189\.cn$/.test(host) || /(?:^|\.)21cn\.com$/.test(host)) ? 'mail189' : undefined
    if (!provider) return null
    const preset = PRESETS.find(item => item.provider === provider && item.auth === 'password')
    if (!preset) return null
    const international = provider === 'feishu' && hosts.some(host => host.endsWith('.larksuite.com') || host === 'larksuite.com')
    const aliyunEnterprise = provider === 'aliyun' && hosts.some(host => host.endsWith('.qiye.aliyun.com') || host === 'qiye.aliyun.com')
    const imapPreset = international ? PRESETS.find(item => item.provider === 'feishu' && item.imap.host.includes('larksuite'))! : preset
    const smtpPreset = international ? PRESETS.find(item => item.provider === 'feishu' && item.smtp.host.includes('larksuite'))! : preset
    return {
      provider,
      source: 'dns',
      imap: { ...imapPreset.imap, ...(aliyunEnterprise ? { host: 'imap.qiye.aliyun.com' } : {}), username: email },
      smtp: { ...smtpPreset.smtp, ...(aliyunEnterprise ? { host: 'smtp.qiye.aliyun.com' } : {}), username: email },
      auth: 'password',
      sync: 'imap',
      note: mainT(preset.noteKey || 'note.dnsGuess', { domain })
    }
  } catch {
    return null
  }
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&amp;/g, '&')
}

function tagValue(block: string, name: string): string | undefined {
  const value = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'))?.[1]
  return value === undefined ? undefined : decodeXml(value.replace(/<[^>]+>/g, '').trim())
}

export function parseAutodiscoverXml(xml: string, email: string): DetectedConfig | null {
  const protocols = [...xml.matchAll(/<Protocol\b[^>]*>([\s\S]*?)<\/Protocol>/gi)].map(match => match[1])
  const parsed = protocols.map(block => {
    const type = tagValue(block, 'Type')?.toUpperCase()
    const host = tagValue(block, 'Server')
    const port = Number(tagValue(block, 'Port') ?? 0)
    const encryption = tagValue(block, 'Encryption') ?? tagValue(block, 'SSL') ?? ''
    return { type, host, port, encryption }
  })
  const imap = parsed.find(item => item.type === 'IMAP' && item.host && item.port)
  const smtp = parsed.find(item => item.type === 'SMTP' && item.host && item.port)
  const domain = email.split('@')[1]?.toLowerCase() ?? ''
  const imapSettings = imap?.host
    ? {
        host: imap.host,
        port: imap.port,
        secure: imap.port === 993 || /SSL/i.test(imap.encryption),
        starttls: imap.port !== 993 && /TLS/i.test(imap.encryption),
        username: email
      }
    : { host: `imap.${domain}`, port: 993, secure: true, username: email }
  const smtpSettings = smtp?.host
    ? {
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465 || /SSL/i.test(smtp.encryption),
        starttls: smtp.port !== 465 && /TLS/i.test(smtp.encryption),
        username: email
      }
    : { host: `smtp.${domain}`, port: 587, secure: false, starttls: true, username: email }
  const ewsUrls: string[] = []
  const derivedEwsUrls: string[] = []
  const authPackages = protocols
    .map(block => tagValue(block, 'AuthPackage'))
    .filter((value): value is string => Boolean(value))
  const ewsAuth = authPackages.some(value => /ntlm|negotiate/i.test(value))
    ? 'integrated' as const
    : authPackages.some(value => /basic/i.test(value))
      ? 'basic' as const
      : undefined
  const addEws = (value: string | undefined, derived = false) => {
    const url = value?.trim()
    const list = derived ? derivedEwsUrls : ewsUrls
    if (url && /^https?:\/\//i.test(url) && !ewsUrls.includes(url) && !derivedEwsUrls.includes(url)) list.push(url)
  }
  for (const block of protocols) {
    const type = tagValue(block, 'Type')?.toUpperCase()
    const mailStore = block.match(/<MailStore\b[^>]*>([\s\S]*?)<\/MailStore>/i)?.[1]
    addEws(tagValue(block, 'EwsUrl'))
    addEws(tagValue(mailStore ?? '', 'ExternalUrl'))
    addEws(tagValue(mailStore ?? '', 'InternalUrl'))
    addEws(tagValue(block, 'ExternalUrl'))
    addEws(tagValue(block, 'InternalUrl'))
    const server = tagValue(block, 'Server')
    if (server && ['EXCH', 'EXPR', 'EXHTTP'].includes(type ?? '')) {
      const secure = !/^(off|false)$/i.test(tagValue(block, 'SSL') ?? 'on')
      addEws(`${secure ? 'https' : 'http'}://${server}/EWS/Exchange.asmx`, true)
    }
  }
  for (const url of derivedEwsUrls) {
    if (!ewsUrls.includes(url)) ewsUrls.push(url)
  }
  if (ewsUrls.length) {
    return {
      provider: 'exchange',
      source: 'autodiscover',
      imap: imapSettings,
      smtp: smtpSettings,
      ews: {
        url: ewsUrls[0],
        fallbackUrls: ewsUrls.length > 1 ? ewsUrls.slice(1) : undefined,
        auth: ewsAuth
      },
      auth: 'password',
      sync: 'ews',
      note: mainT('note.exchange')
    }
  }
  if (!imap?.host || !smtp?.host) return null
  return {
    provider: 'exchange',
    source: 'autodiscover',
    imap: imapSettings,
    smtp: smtpSettings,
    auth: 'password',
    sync: 'imap',
    note: mainT('note.exchange')
  }
}

async function exchangeAutodiscover(email: string): Promise<DetectedConfig | null> {
  const domain = email.split('@')[1]?.toLowerCase()
  if (!domain) return null
  const endpoints = new Set([
    `https://autodiscover.${domain}/autodiscover/autodiscover.xml`,
    `https://${domain}/autodiscover/autodiscover.xml`
  ])
  try {
    const services = await dns.resolveSrv(`_autodiscover._tcp.${domain}`)
    for (const service of services) endpoints.add(`https://${service.name.replace(/\.$/, '')}/autodiscover/autodiscover.xml`)
  } catch {
    // SRV records are optional.
  }
  const body = `<?xml version="1.0" encoding="utf-8"?>
<Autodiscover xmlns="http://schemas.microsoft.com/exchange/autodiscover/outlook/requestschema/2006">
  <Request>
    <EMailAddress>${escapeXml(email)}</EMailAddress>
    <AcceptableResponseSchema>http://schemas.microsoft.com/exchange/autodiscover/outlook/responseschema/2006a</AcceptableResponseSchema>
  </Request>
</Autodiscover>`
  const attempts = [...endpoints].map(async endpoint => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6000)
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'text/xml; charset=utf-8' },
        body,
        redirect: 'follow',
        signal: controller.signal
      })
      if (!response.ok) return null
      const discovered = parseAutodiscoverXml(await response.text(), email)
      if (discovered) discovered.source = 'autodiscover'
      return discovered
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  })
  for (const result of await Promise.all(attempts)) {
    if (result) return result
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
      note: preset.noteKey ? mainT(preset.noteKey) : undefined
    }
  }
  const microsoft365 = await microsoft365Config(email)
  if (microsoft365) return microsoft365
  const hosted = await hostedMailConfig(email)
  if (hosted) return hosted
  const exchange = await exchangeAutodiscover(email)
  if (exchange) return exchange
  const discovered = (await thunderbirdConfig(email)) ?? (await mxGuess(email))
  if (discovered) return discovered
  return {
    provider: 'imap',
    source: 'known',
    imap: { host: `imap.${email.split('@')[1] ?? 'example.com'}`, port: 993, secure: true, username: email },
    smtp: { host: `smtp.${email.split('@')[1] ?? 'example.com'}`, port: 465, secure: true, username: email },
    auth: 'password',
    sync: 'imap',
    note: mainT('note.noAutoconfig')
  }
}

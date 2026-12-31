import type { ImapOAuthProvider, ProviderId } from './types'

export const legacyMicrosoftId = 'd3590ed6-52b3-4102-aeff-aad2292ab01c'

export const oauthHosts: Record<ImapOAuthProvider, [string,string]> = {
  fastmail: ['imap.fastmail.com', 'smtp.fastmail.com'],
  yahoo: ['imap.mail.yahoo.com', 'smtp.mail.yahoo.com'],
  aol: ['imap.aol.com', 'smtp.aol.com'],
  zoho: ['imap.zoho.com', 'smtp.zoho.com']
}

export const providerHelp: Partial<Record<ProviderId, string>> = {
  gmail: 'https://myaccount.google.com/apppasswords',
  icloud: 'https://account.apple.com/',
  yahoo: 'https://login.yahoo.com/account/security',
  aol: 'https://login.aol.com/account/security',
  zoho: 'https://accounts.zoho.com/home#security/app_password',
  fastmail: 'https://app.fastmail.com/settings/security/devicekeys',
  feishu: 'https://www.feishu.cn/hc/zh-CN/articles/902478147400',
  exmail: 'https://exmail.qq.com/',
  aliyun: 'https://qiye.aliyun.com/',
  'netease-enterprise': 'https://qiye.163.com/',
  mail189: 'https://mail.189.cn/',
  spacemail: 'https://www.spacemail.com/',
  proton: 'https://proton.me/mail/bridge',
  qq: 'https://mail.qq.com/',
  netease: 'https://mail.163.com/'
}

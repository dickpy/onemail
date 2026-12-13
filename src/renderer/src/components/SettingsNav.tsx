import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Activity, Bell, Bot, CalendarClock, Check, Cloud, Columns3, CreditCard, Database, Eye, Folder, Info, Keyboard,
  Mail, Palette, Plug, Search, Shield, SlidersHorizontal, Sparkles, Tag, Volume2 } from 'lucide-react'
import { useApp } from '../store'

const groups = [
  ['settings.nav.group.generalAppearance',[
    ['general','settings.nav.general',SlidersHorizontal,'通用 开机 托盘 语言 启动 导入 导出 PIN 应用锁 general startup launch tray language import export app lock'],
    ['appearance','settings.nav.appearance',Palette,'外观 主题 浅色 深色 密度 字号 头像 显示 appearance theme light dark density text size avatar display'],
    ['license','settings.nav.license',CreditCard,'授权 激活 license activation polar'],['about','settings.nav.about',Info,'关于 更新 版本 about update version']
  ]],
  ['settings.nav.group.accountsSync',[
    ['accounts','settings.nav.accounts',Mail,'账户 邮箱 登录 密码 授权码 qq 163 account mailbox login password app password'],['workspaces','settings.nav.workspaces',Columns3,'工作区 账户分组 workspace account group'],
    ['sync','settings.nav.sync',Cloud,'同步 设备 局域网 间隔 IMAP 附件 sync device lan interval attachment'],['folders','settings.nav.folders',Folder,'文件夹 收件箱 folder inbox'],['transfer','settings.nav.transfer',Database,'迁移 导入 导出 migration import export']
  ]],
  ['settings.nav.group.readingCompose',[
    ['reading','settings.nav.reading',Eye,'阅读 已读 延迟 翻译 正文字号 对话 reading mark read delay translate text size conversation'],['signatures','settings.nav.signatures',Columns3,'签名 写信 signature compose'],
    ['scheduled','settings.nav.scheduled',CalendarClock,'定时发送 稍后发送 scheduled send send later'],['labels','settings.nav.labels',Tag,'标签 颜色 labels tag color'],['vip','settings.nav.vip',Check,'重要联系人 VIP vip contacts important']
  ]],
  ['settings.nav.group.aiAutomation',[
    ['ai','settings.nav.ai',Sparkles,'AI 助手 渠道 接口 模型 token 预算 简报 语气 API key 本地 隐私 分类 ai channel api model budget brief tone local privacy category'],
    ['smart-inbox','settings.nav.smartInbox',Bot,'智能收件箱 分类 smart inbox category'],['rules','settings.nav.rules',CalendarClock,'规则 过滤 rules filter'],['mcp','settings.nav.mcp',Plug,'MCP Codex Claude 端口 审批 port approval']
  ]],
  ['settings.nav.group.notificationsShortcuts',[
    ['notifications','settings.nav.notifications',Bell,'通知 免打扰 浮窗 提醒 notifications quiet hours floating reminder'],['sounds','settings.nav.sounds',Volume2,'声音 音量 sounds volume'],['shortcuts','settings.nav.shortcuts',Keyboard,'快捷键 键盘 搜索 shortcuts keyboard search']
  ]],
  ['settings.nav.group.privacySecurity',[
    ['privacy','settings.nav.privacy',Shield,'隐私 跟踪 图片 链接 回执 privacy tracking image link receipt'],['oauth','settings.nav.oauth',Activity,'OAuth Microsoft Google 登录 客户端 login client']
  ]]
] as const

export function SettingsNav() {
  const { t } = useTranslation()
  const tab = useApp(state => state.settingsTab)
  const [search,setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const matches = groups.map(([name,items]) => ({
    name,items:items.filter(([id,label,,terms]) => `${t(name)} ${t(label)} ${id} ${terms}`.toLowerCase().includes(query))
  })).filter(group => group.items.length)
  return <nav className="settings-nav">
    <label className="settings-search"><Search size={15}/><input value={search} placeholder={t('settings.nav.search')} onChange={event => setSearch(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter' && matches[0]) useApp.setState({settingsTab:matches[0].items[0][0]}) }}/></label>
    {!matches.length && <p className="muted">{t('settings.nav.noMatch')}</p>}
    {matches.map(group => <div key={group.name}><h4>{t(group.name)}</h4>
      {group.items.map(([id,label,Icon]) => <button key={id} className={tab === id ? 'active':''}
        onClick={() => useApp.setState({settingsTab:id})}><Icon size={15}/>{t(label)}</button>)}
    </div>)}
  </nav>
}

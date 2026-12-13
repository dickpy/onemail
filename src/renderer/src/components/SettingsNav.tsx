import { useState } from 'react'
import { Activity, Bell, Bot, CalendarClock, Check, Cloud, Columns3, CreditCard, Database, Eye, Folder, Info, Keyboard,
  Mail, Palette, Plug, Search, Shield, SlidersHorizontal, Sparkles, Tag, Volume2 } from 'lucide-react'
import { useApp } from '../store'

const groups = [
  ['通用与外观',[
    ['general','通用',SlidersHorizontal,'开机 托盘 语言 启动 导入 导出 PIN 应用锁'],
    ['appearance','外观',Palette,'主题 浅色 深色 密度 字号 头像 显示'],
    ['license','授权',CreditCard,'激活'],['about','关于',Info,'更新 版本']
  ]],
  ['账户与同步',[
    ['accounts','账户',Mail,'邮箱 登录 密码 授权码 qq 163'],['workspaces','工作区',Columns3,'账户分组'],
    ['sync','同步',Cloud,'设备 局域网 间隔 IMAP 附件'],['folders','文件夹',Folder,'收件箱'],['transfer','迁移',Database,'导入 导出']
  ]],
  ['阅读与撰写',[
    ['reading','阅读',Eye,'已读 延迟 翻译 正文字号 对话'],['signatures','签名',Columns3,'写信'],
    ['scheduled','定时发送',CalendarClock,'稍后发送'],['labels','标签',Tag,'颜色'],['vip','重要联系人',Check,'VIP']
  ]],
  ['AI 与自动化',[
    ['ai','AI 助手',Sparkles,'渠道 接口 模型 token 预算 简报 语气 API key 本地 隐私 分类'],
    ['smart-inbox','智能收件箱',Bot,'分类'],['rules','规则',CalendarClock,'过滤'],['mcp','MCP',Plug,'Codex Claude 端口 审批']
  ]],
  ['通知与快捷键',[
    ['notifications','通知',Bell,'免打扰 浮窗 提醒'],['sounds','声音',Volume2,'音量'],['shortcuts','快捷键',Keyboard,'键盘 搜索']
  ]],
  ['隐私与安全',[
    ['privacy','隐私',Shield,'跟踪 图片 链接 回执'],['oauth','OAuth',Activity,'Microsoft Google 登录 客户端']
  ]]
] as const

export function SettingsNav() {
  const tab = useApp(state => state.settingsTab)
  const [search,setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const matches = groups.map(([name,items]) => ({
    name,items:items.filter(([id,label,,terms]) => `${name} ${label} ${id} ${terms}`.toLowerCase().includes(query))
  })).filter(group => group.items.length)
  return <nav className="settings-nav">
    <label className="settings-search"><Search size={15}/><input value={search} placeholder="搜索设置" onChange={event => setSearch(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter' && matches[0]) useApp.setState({settingsTab:matches[0].items[0][0]}) }}/></label>
    {!matches.length && <p className="muted">没有匹配的设置</p>}
    {matches.map(group => <div key={group.name}><h4>{group.name}</h4>
      {group.items.map(([id,label,Icon]) => <button key={id} className={tab === id ? 'active':''}
        onClick={() => useApp.setState({settingsTab:id})}><Icon size={15}/>{label}</button>)}
    </div>)}
  </nav>
}

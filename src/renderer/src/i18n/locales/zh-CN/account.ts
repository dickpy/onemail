export default {
  back: '返回',
  setup: {
    title: '添加邮箱', address: '输入邮箱地址', continue: '继续', choose: '或选择邮箱服务商',
    more: '更多邮箱与手动配置', others: '更多邮箱', manual: '手动配置',
    connect: '连接{{provider}}', account: '账户信息', server: '服务器', profile: '发件信息',
    verify: '验证并添加', add: '添加邮箱', password: '密码', code: '授权码',
    detect: '正在查找服务器…', missing: '请填写收发服务器地址和有效端口',
    integrated: '使用当前 Windows 账户登录。可在服务器中切换认证方式。',
    close: '关闭', collapse: '收起', reveal: '显示密码', hide: '隐藏密码'
  },
  aiStep: {
    title: '配置 AI 助手',
    description: '为 {{email}} 选择一个 AI 渠道。也可以跳过，稍后在设置里配置。',
    addChannel: '新建 AI 渠道',
    addChannelHint: '接入新的服务商',
    skip: '跳过，稍后配置',
    finish: '完成',
    search: '搜索渠道',
    empty: '还没有 AI 渠道，添加一个后即可使用智能摘要与起草。',
    modelHint: '默认模型：{{model}}',
    hint: '每个邮箱可单独指定渠道，之后可在设置中修改。'
  },
  titleAdd: '添加账户',
  titleEdit: '编辑账户',
  subtitleAdd: '选择一个提供商，onemail 会自动找到服务器设置。',
  subtitleEdit: '修改账户设置，密码留空则保持不变。',
  chooseProvider: '选择你的邮箱',
  connectLead: '确认邮箱地址与登录凭据，服务器参数会自动配置。',
  welcomeLead: '选择邮箱服务商，几十秒完成配置。服务器参数由 onemail 自动识别。',
  getStarted: '开始设置',
  home: {
    eyebrow: '欢迎使用 onemail',
    title: '添加邮箱账户',
    lead: '从常用邮箱快捷登录，或手动配置 IMAP / SMTP 服务器。所有登录凭据只保存在这台电脑上。'
  },
  methods: {
    login: '快捷登录',
    loginHint: '在浏览器中完成授权，无需手动填写服务器',
    providers: '选择邮箱服务商',
    providersHint: '支持常见个人邮箱、企业邮箱和自定义 IMAP',
    manual: '手动配置服务器',
    manualHint: '自定义 IMAP / SMTP 主机、端口和 TLS，适合企业邮箱或其他服务商',
    configure: '开始配置'
  },
  status: {
    pending: '待连接',
    connected: '连接正常'
  },
  privacyShort: '凭据仅保存在本机，由 Windows 凭据保护加密。',
  calloutCodeTitle: '需要客户端授权码',
  calloutExchangeTitle: '连接本地或企业 Exchange',
  calloutIntegratedTitle: '使用 Windows 集成认证',
  oauthDescribe: '在浏览器中完成授权，无需填写密码。',
  brief: {
    inboxTitle: '统一收件箱',
    inboxText: 'Gmail、Outlook、iCloud、网易与 QQ 邮件，一处处理。',
    syncTitle: '实时同步',
    syncText: '新邮件到达即推送，不必手动刷新。',
    privacyTitle: '本地优先',
    privacyText: '登录凭据只保存在这台电脑上。'
  },
  onboarding: {
    headline: '所有账户，一处收件。',
    lead: 'Gmail、iCloud、Outlook、网易邮箱、QQ 邮箱和任何 IMAP 账户，同一个窗口。新邮件即时通知，AI 按需起草和摘要。',
    firstAccount: '添加你的第一个账户',
    privacy: '密码只保存在这台电脑上，由 Windows 凭据保护加密。'
  },
  providers: {
    outlook: 'Outlook',
    exchange: 'Exchange',
    netease: '网易邮箱',
    qq: 'QQ 邮箱',
    imap: '其他 IMAP'
  },
  providerHints: {
    gmail: 'Google 登录或 App 专用密码',
    outlook: 'Microsoft 登录，支持 Graph 同步',
    icloud: 'App 专用密码 · iCloud 邮箱',
    exchange: '自建 Exchange · EWS 连接，支持 Autodiscover',
    netease: '客户端授权码 · 163 / 126 / Yeah',
    qq: '客户端授权码 · QQ / Foxmail',
    yahoo: 'App 专用密码 · Yahoo 邮箱',
    fastmail: 'App 专用密码 · Fastmail 邮箱',
    zoho: 'App 专用密码 · Zoho Mail',
    aol: 'App 专用密码 · AOL 邮箱',
    spacemail: 'IMAP 密码 · SpaceMail 邮箱',
    proton: 'Bridge / IMAP · Proton Mail',
    imap: '自定义服务器、端口与 TLS'
  },
  email: '邮箱地址',
  emailPlaceholder: 'you@example.com',
  autoDetect: '自动检测',
  detected: {
    known: '已知提供商',
    dns: 'DNS 推断',
    auto: '自动配置',
    autodiscover: 'Exchange Autodiscover'
  },
  displayName: '显示名称',
  displayNamePlaceholder: '你的名字',
  fullName: '完整名称（发件人）',
  fullNamePlaceholder: '可选',
  aliases: '其他发件地址 / 别名',
  aliasesPlaceholder: '每行一个地址',
  signature: '签名',
  signaturePlaceholder: '会显示在从此账户撰写的邮件末尾',
  advancedSettings: '高级设置',
  getAuthorizationCode: '获取客户端授权码',
  sync: '连接方式',
  password: '密码 / App 专用密码 / 授权码',
  passwordPlaceholderNew: '粘贴 App 专用密码或授权码',
  passwordPlaceholderEdit: '留空则不修改',
  hints: {
    exchange: '本地或自建 Exchange 默认通过 EWS 连接：可在服务器设置中填写 EWS 地址，或由 Autodiscover 自动发现。Microsoft 365 请使用 Microsoft Graph；若服务器仅开放 IMAP / SMTP，可切换连接方式。',
    integrated: '将使用当前 Windows 登录账号访问 Exchange，无需填写邮箱密码；请确保登录 Windows 的账号拥有该邮箱访问权限。',
    netease: '网易邮箱请填写客户端授权码，并先在网页版开启 IMAP / SMTP 服务。',
    qq: 'QQ 邮箱请填写客户端授权码，并先在网页版开启 IMAP / SMTP 服务。',
    other: 'Gmail、iCloud、Yahoo、Fastmail 需要 App 专用密码，而不是账户密码。'
  },
  oauth: {
    microsoft: 'Microsoft 登录',
    google: 'Google 登录',
    imapNote: '此账户使用 IMAP / SMTP 与授权码登录，不需要 Google 或 Microsoft 登录。',
    ready: 'OAuth 已获取，保存后使用 Graph / Gmail API。',
    codeCopied: 'Microsoft 登录代码已复制：{{code}}',
    codePrompt: '请在 Microsoft 登录页输入代码：{{code}}',
    microsoftSuccess: 'Microsoft 登录成功',
    googleSuccess: '登录成功',
    cancelled: '已取消 Microsoft 登录',
    copied: '登录代码已复制',
    copyFailed: '复制失败，请手动输入代码'
  },
  servers: {
    show: '手动设置服务器',
    hide: '隐藏服务器设置',
    imap: 'IMAP 服务器',
    smtp: 'SMTP 服务器',
    port: '端口',
    ewsUrl: 'EWS 地址',
    ewsAuth: '认证方式',
    ewsAuthIntegrated: 'Windows 集成认证（当前用户）',
    ewsAuthBasic: '基本认证',
    ewsAuthNtlm: 'NTLM',
    ewsUsername: '用户名（可选）',
    ewsUsernamePlaceholder: '留空则使用邮箱地址',
    ewsInsecure: '信任自签名证书',
    exchangeEws: 'Exchange · EWS',
    exchangeImap: 'IMAP · SMTP'
  },
  test: '测试连接',
  saveEdit: '保存更改',
  saveAdd: '添加账户',
  continueWith: '继续使用 {{provider}}',
  errors: {
    invalidEmail: '请输入完整的邮箱地址',
    needCredential: '请输入密码或使用 OAuth 登录',
    imapNeedsPassword: 'IMAP / SMTP 账户需要填写密码、App 专用密码或授权码',
    oauthNeeded: '请先完成 Google / Microsoft 登录，或把连接方式改回 IMAP / SMTP',
    ewsUrlRequired: '请输入 Exchange Web Services (EWS) 地址，例如 https://mail.example.com/EWS/Exchange.asmx',
    ewsAutodiscoverFailed: 'Autodiscover 未找到 EWS 地址，请手动填写 EWS 地址，或切换到 IMAP / SMTP。'
  },
  toast: {
    updated: '账户已更新',
    added: '账户已添加，正在同步'
  },
  device: {
    title: '完成 Microsoft 登录',
    description: '浏览器已打开 Microsoft 登录页。输入下面的代码并允许 onemail 访问邮件，完成后这里会自动继续。',
    copy: '复制代码',
    reopen: '重新打开登录页',
    waiting: '等待授权中… 代码 {{code}} 有效至 {{time}}',
    cancel: '取消登录'
  }
}

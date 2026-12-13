export default {
  title: {
    new: '新建邮件',
    reply: '回复',
    replyAll: '回复所有人',
    forward: '转发'
  },
  from: '发件人',
  to: '收件人',
  cc: '抄送',
  bcc: '密送',
  ccBcc: '抄送/密送',
  subject: '主题',
  subjectPlaceholder: '邮件主题',
  optional: '可选',
  bodyPlaceholder: '写点什么…',
  contactPickerTitle: '从通讯录选择',
  close: '关闭',
  draft: {
    saved: '草稿已保存',
    save: '保存草稿',
    savedToast: '草稿已保存',
    syncFailed: '草稿未同步到服务器：{{error}}',
    discard: '丢弃草稿',
    discardConfirm: '确定要丢弃这封草稿吗？'
  },
  attach: {
    add: '添加附件'
  },
  formatting: {
    bold: '粗体',
    italic: '斜体',
    underline: '下划线',
    bulletList: '项目符号',
    numberedList: '编号',
    link: '链接',
    emoji: '表情'
  },
  ai: {
    draft: 'AI 起草',
    empty: '先写一点内容，或选中要修改的文字',
    stale: '草稿已修改，请重新生成。'
  },
  signature: {
    insert: '插入签名'
  },
  templates: {
    title: '快捷短语',
    received: '确认收到',
    receivedText: '您好，邮件已收到，感谢您的来信。',
    review: '稍后处理',
    reviewText: '您好，我已经收到邮件，会在尽快确认后回复您。',
    meeting: '会议确认',
    meetingText: '您好，这个时间可以参加，期待与您见面。',
    invoice: '提醒发票',
    invoiceText: '您好，麻烦在方便时提供本次事项对应的电子发票，谢谢。'
  },
  checks: {
    title: '发送前检查',
    pending: '{{count}} 项待确认',
    hide: '隐藏',
    recipient: '已填写收件人',
    subject: '已填写主题',
    body: '正文不为空',
    attachmentMissing: '正文提到附件，但没有添加附件',
    attachmentOk: '附件与正文一致',
    dateMissing: '提到截止时间，但没有写具体日期',
    dateOk: '时间表述包含具体日期',
    prompt: '发送前检查有提醒，确认后再点一次发送'
  },
  send: {
    label: '发送',
    sending: '发送中…',
    anyway: '仍然发送',
    later: '稍后发送',
    success: '邮件已发送',
    failed: '发送失败：{{error}}',
    pickAccount: '请选择发件账户',
    needRecipient: '请添加至少一个收件人',
    empty: '邮件是空的',
    scheduled: '已安排在 {{date}} 发送',
    undoWindow: '邮件将在 {{seconds}} 秒后发送',
    undo: '撤销发送'
  },
  schedule: {
    inOneHour: '1 小时后',
    todayAt: '今天 18:00',
    tomorrowAt: '明天 09:00',
    custom: '自定义…',
    title: '自定义发送时间',
    description: '输入本地时间，例如 2026-12-13T09:00。',
    submit: '安排发送',
    invalid: '时间格式无效'
  },
  preview: {
    title: '发送预览',
    from: '发件人',
    to: '收件人',
    cc: '抄送',
    bcc: '密送',
    noSubject: '无主题',
    back: '返回编辑',
    confirm: '确认发送',
    shortcut: 'Ctrl+Enter 预览'
  },
  aiDraft: {
    title: 'AI 起草',
    description: '说明这封邮件想说什么，生成后可以预览修改。',
    placeholder: '例如：感谢对方，确认周五下午可以开会',
    submit: '生成草稿'
  },
  link: {
    title: '插入链接',
    placeholder: 'https://example.com',
    submit: '插入',
    invalid: '请输入 http:// 或 https:// 链接'
  },
  picker: {
    title: '从通讯录选择',
    to: '收件人',
    cc: '抄送',
    bcc: '密送',
    search: '搜索姓名或邮箱',
    empty: '没有匹配的联系人',
    selected: '已选 {{count}} 位',
    cancel: '取消',
    add: '添加'
  },
  voice: {
    dictate: '语音听写',
    unsupported: '此系统不支持语音听写',
    failed: '没有听清，请再试一次',
    listening: '正在听写',
    prompt: '请开始说话…',
    stop: '停止'
  },
  palette: {
    ariaLabel: '搜索与命令',
    placeholder: '搜索邮件、输入自然语言或执行命令',
    newMail: '新建邮件',
    goInbox: '前往收件箱',
    needsReply: '待回复',
    syncAll: '同步全部账户',
    calendar: '打开日历',
    notes: '打开备忘录',
    contacts: '打开通讯录',
    settings: '设置',
    addAccount: '添加账户',
    archiveThis: '归档这封邮件',
    deleteThis: '删除这封邮件',
    starThis: '加星标',
    unstarThis: '取消星标',
    serverMatches: '服务器匹配 {{count}} 封',
    searchFor: '搜索「{{text}}」',
    local: '本地',
    understand: '理解条件并搜索',
    naturalLanguage: '自然语言',
    remoteServers: '搜索 {{count}} 个服务器邮箱',
    noSubject: '无主题',
    empty: '没有匹配的结果',
    accounts: '{{count}} 个账户',
    hints: '↑↓ 选择 · Enter 执行'
  },
  contextMenu: {
    reply: '回复',
    replyAll: '回复所有人',
    archive: '归档',
    spam: '移到垃圾邮件',
    delete: '删除',
    markUnread: '标记为未读',
    star: '加星标',
    unstar: '取消星标',
    pin: '置顶',
    unpin: '取消置顶',
    snoozeOneHour: '延后 1 小时',
    snoozeTomorrow: '延后到明天',
    categorize: '归类为',
    markVip: '标为重要联系人',
    block: '屏蔽发件人',
    copyMarkdown: '复制为 Markdown',
    exportEml: '导出为 .eml',
    moveToFolder: '移到文件夹',
    labels: '标签',
    category: {
      primary: '主要',
      updates: '动态',
      promotions: '推广',
      social: '社交',
      newsletters: '订阅',
      receipts: '收据',
      forums: '论坛'
    }
  }
}

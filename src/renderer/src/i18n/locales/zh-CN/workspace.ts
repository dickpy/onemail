export default {
  common: {
    allAccounts: '所有账户',
    currentMail: '当前邮件',
    cancel: '取消',
    close: '关闭',
    noSubject: '（无主题）'
  },
  agent: {
    mailRef: '邮件', contactRef: '联系人', fileRef: '附件', refEmpty: '没有匹配的内容', fileHint: '仅列出已缓存的文本、PDF、DOCX 等文件。最多选 3 个，每个提取前 12000 字提供给助手。',
    workspace: 'AI 助手', full: '在工作区打开', scope: '邮箱范围', greeting: '想先处理什么？', recent: '最近对话',
    write: '写邮件', editMail: '编辑草稿', draft: '邮件草稿', draftHint: '告诉助手你想怎么改…',
    from: '发件人', to: '收件人', subject: '邮件主题', body: '邮件正文', handoff: '核对并发送',
    draftHelp: '在写信窗口核对后发送', saveLocal: '保存到草稿箱', saved: '已保存到本地草稿箱',
    replace: '用这份内容替换当前编辑的草稿？', unsaved: '当前草稿尚未保存，确认离开？',
    drafting: '正在起草邮件…', undoEdit: '撤销上次 AI 修改', replyTarget: '回复此邮件', recipientHint: '输入邮箱地址，多个地址用逗号分隔',
      invalidAddress: '请检查收件人、抄送或密送地址格式', original: '查看原信', manual: '转为邮件草稿',
      recognizeRecipients: '从关联邮件和正文识别收件人/抄送',
      noRecipientDetected: '暂未识别到明确的邮箱地址，可手动输入或点击右侧通讯录图标选择',
      pickAccount: '请选择发件账户',
      expandComposer: '在完整写信窗口中打开',
      subjectPlaceholder: '输入邮件主题',
    pin: '置顶', unpin: '取消置顶', rename: '重命名会话', remove: '删除会话', confirmRemove: '删除这条会话及全部消息？',
    copy: '复制回答', copied: '已复制', edit: '编辑提问', regenerate: '重新回答', unavailable: '邮件已不可用',
    moveRight: '移到右侧', moveLeft: '移到左侧',
    contextLimit: '每次最多引用 12 封邮件，请减少已选邮件。',
    noMailMatches: '当前列表没有匹配邮件',
    reference: '引用邮件', noModels: '没有匹配的模型',
    title: '邮件助手',
    resize: '调整邮件助手大小',
    resizeHint: '拖动调整邮件助手大小，双击恢复默认',
    history: '历史会话',
    newSession: '新会话',
    unnamedSession: '未命名会话',
    noHistory: '还没有历史会话',
    searchSessions: '搜索历史会话', noMatches: '没有匹配的会话', latest: '回到最新',
    detach: '移除邮件引用', attach: '引用选中邮件',
    blank: '有什么要处理的？',
    peekBubble: '帮你看看这封邮件？',
    contextReady: '已关联当前邮件',
    placeholder: '询问邮件内容，输入 @ 引用邮件…',
    permissionTitle: '权限',
    permissionNote: '修改后立即生效；定时任务始终只读',
    permission: {
      readonly: { label: '只读', desc: '可查找、阅读和生成草稿预览，不能发送或修改邮箱' },
      approval: { label: '操作前确认', desc: '发送、删除和批量修改每次都会先询问你' },
      full: { label: '完全访问', desc: '允许直接发送和修改邮箱，不再逐次确认' }
    },
    effortDefault: '默认',
    modelMenu: '模型',
    engineLabel: '引擎',
    engineShort: { builtin: '内置邮件代理', codex: '本机 CLI', claude: 'Claude Code' },
    pickerTitle: '引擎与模型',
    pickerHint: '选择即时生效',
    searchModels: '搜索模型',
    modelsAvailable: '{{count}} 个可用',
    pickInstant: '点击模型立即切换并返回对话',
    channelSettings: '渠道设置',
    tagReasoning: '推理',
    tagFast: '快速',
    tagRecommended: '推荐',
    sessionCount: '{{count}} 个会话',
    allEngines: '全部',
    currentSession: '当前',
    historyLocalHint: '会话只保存在这台电脑上',
    backToChat: '返回对话',
    effortShort: { low: '快速', medium: '平衡', high: '深入' },
    historyGroup: { pinned: '置顶', week: '最近 7 天', today: '今天', yesterday: '昨天', earlier: '更早' },
    settings: '模型与渠道设置',
    reasoning: '思考过程',
    steps: '已执行 {{count}} 步',
    durationTaken: '用时 {{time}}',
    workingFor: '思考与执行中（{{time}}）',
    sourcesLabel: '来源',
    mailPreview: '邮件预览',
    loadingMail: '正在加载邮件…',
    received: '时间',
    attachments: '附件 · {{count}}',
    usageHint: '本次调用消耗',
    usage: {
      title: '用量明细',
      total: '总消耗',
      input: '输入',
      output: '输出',
      duration: '耗时',
      provider: '渠道',
      model: '模型',
      effort: '思考强度',
      estimated: 'Token 数为本地估算值'
    },
    accounts: '{{count}} 个账户',
    selectedCount: '已选 {{count}} 封',
    mcpConnected: 'MCP 已连接',
    mcpDisabled: 'MCP 未启用',
    mcpConnectedHint: 'Codex 可以通过 MCP 操作邮件',
    mcpDisabledHint: '点击启用 MCP 服务器',
    welcomeTitle: '今天先处理什么？',
    welcomeText: '选一封邮件提问，或让我查找、整理和起草。',
    starters: {
      today: {
        title: '今天要处理的事',
        hint: '结合日历和待回复邮件'
      },
      invoice: {
        title: '找出最近的发票',
        hint: '金额、开票方和日期'
      },
      promotions: {
        title: '清理推广邮件',
        hint: '先列清单，再逐封确认'
      },
      summary: {
        title: '总结这封邮件'
      },
      review: {
        title: '回顾最近往来',
        hint: '共识与未解决事项'
      }
    },
    retry: '重试',
    toolRunning: '运行中…',
    sources: '参考邮件 · {{count}} 封',
    suggestions: {
      summary: '总结这封',
      invoice: '找发票',
      reply: '起草回复'
    },
    contextCount: '已带入 {{count}} 封邮件',
    inputPlaceholder: '给邮件助手发消息…',
    more: '更多',
    effortTitle: '思考强度',
    stop: '停止',
    send: '发送',
    menu: {
      newSession: '新会话',
      history: '历史会话',
      aiSettings: 'AI 与模型设置'
    },
    localOnlyEngine: '当前账户仅允许本机模型',
    notInstalled: '未安装',
    cliMissingShort: '未检测到本机 CLI，安装并登录后可用',
    cliNotInstalled: '未检测到本机 {{name}} CLI',
    codexInstall: '本机未检测到 Codex CLI。请先安装并登录 Codex。',
    claudeInstall: '本机未检测到 Claude Code CLI。请先安装并登录 Claude Code。',
    engineUnavailable: '未检测到 {{name}} CLI，已切换到内置 onemail 引擎',
    modelsTitle: '{{name}} 模型',
    modelsLoading: '正在读取模型…',
    modelsEmpty: '去设置里读取模型',
    modelsLoadFailed: '读取模型失败',
    effortHead: '思考强度',
    footer: {
      localOnly: '仅使用本机模型',
      confirm: '发送、删除等操作会先征求确认'
    },
    state: {
      running: '运行中',
      ready: '就绪'
    },
    status: {
      ready: '就绪',
      waiting: '等待确认',
      searching: '正在搜索',
      reading: '正在阅读',
      working: '正在处理',
      thinking: '正在思考',
      analyzing: '正在分析',
      generating: '正在生成',
      done: '已完成',
      failed: '执行失败',
      stopped: '已停止'
    },
    toasts: {
      selectMail: '先在列表里选一封邮件',
      selectReply: '先选一封要回复的邮件'
    },
    model: {
      unconfigured: '未配置模型',
      default: '默认模型'
    },
    quickPrompts: {
      summary: '总结当前这封邮件，给出关键点、截止时间和需要我做的事。',
      invoice: '找出最近 14 天的发票邮件，列出金额、开票方和日期。',
      reply: '根据当前邮件起草回复。先给我 3 个不同策略的候选，不要发送。',
      today: '结合今天的日历、待处理和待回复邮件，列出今天未完成的事，标明对应邮件。',
      promotions: '找出最近七天的推广邮件，列出待归档项，并提交一次批量归档供我逐封确认。',
      review: '按时间整理我最近一个月的往来，注明共识、未解决事项和原邮件。'
    },
    agents: {
      builtin: {
        desc: '内置邮件 Agent · 跟随 AI 渠道'
      },
      codex: {
        desc: '本机 Codex CLI · 可调用邮件工具'
      },
      claude: {
        desc: '本机 Claude Code CLI'
      }
    },
    efforts: {
      none: { label: '关闭', desc: '不投入额外思考' },
      minimal: { label: '极简', desc: '最短路径回答' },
      low: { label: '低', desc: '快速回答，少调工具' },
      medium: { label: '中', desc: '速度与深度平衡' },
      high: { label: '高', desc: '仔细核对每封邮件' },
      xhigh: { label: '极高', desc: '更长的推理链路' },
      max: { label: '最大', desc: '尽可能深入' },
      ultra: { label: 'Ultra', desc: '最高推理档位' },
      persistent: { label: '持续', desc: '持续深入，直到完成' }
    },
    tools: {
      list_mail: '搜索邮件',
      search_mail: '搜索邮件',
      read_mail: '阅读邮件',
      get_mail: '阅读邮件',
      list_calendar: '查看日程',
      archive_mail: '归档邮件',
      move_mail: '移动邮件',
      draft_mail: '起草邮件',
      list_accounts: '查看账户'
    }
  },
  aiMonitor: {
    title: 'AI 监控',
    kicker: '用量与花费',
    subtitle: '按模型查看 AI 花费、Token 消耗与使用时段。',
    refresh: '刷新',
    period: '近 28 天',
    overview: '总览',
    modelsTab: '模型花费',
    trendsTab: '趋势与时段',
    details: '消耗明细',
    viewAllModels: '全部模型',
    viewTrends: '趋势与时段',
    recordCount: '{{count}} 条记录',
    spendSummary: '共 {{tokens}} tokens · {{count}} 次调用',
    stats: {
      totalSpend: '近 28 天估算花费',
      totalSpendHint: '参考价估算',
      todaySpend: '今日花费',
      perActiveDay: '活跃日均',
      topModel: '花费最高模型',
      unpriced: '{{count}} 个模型未定价',
      tokens28: 'Token 总量',
      estimated: '包含估算值',
      returned: '按渠道返回统计',
      calls: '调用次数',
      callsHint: '成功返回的 AI 请求',
      avgCost: '平均每次花费',
      avgCostHint: '按已定价模型计算',
      activeDays: '活跃天数',
      activeDaysHint: '近 28 天内有调用'
    },
    models: {
      title: '模型花费',
      hint: '按模型统计花费、Token 与调用次数，点击卡片查看明细',
      priceTip: '花费按参考单价估算，可点击卡片编辑单价',
      callsUnit: '次',
      callsColumn: '调用',
      priceColumn: '参考单价',
      priceShort: '{{input}} / {{output}}',
      unpriced: '未定价',
      setPrice: '设置单价',
      editPrice: '编辑单价',
      priceNote: '输入 {{input}} · 输出 {{output}} / 1M'
    },
    board: {
      usage: '用量',
      share: '花费占比'
    },
    priceDialog: {
      title: '设置模型单价',
      hint: '填写每 100 万 Token 的美元价格，仅保存在本机，用于估算该模型的花费。',
      input: '输入单价',
      output: '输出单价',
      unit: 'USD / 1M tokens',
      invalid: '请输入大于等于 0 的有效价格',
      save: '保存',
      cancel: '取消',
      reset: '恢复参考价'
    },
    trend: {
      title: '花费趋势',
      hint: '最近 14 天',
      aria: 'AI 花费趋势',
      cost: '花费',
      tokens: 'Token',
      unpricedHint: '未定价模型不计入花费，切换 Token 查看全部用量。'
    },
    trends: {
      title: '趋势与时段',
      hint: '最近 14 天花费趋势与近 28 天使用热力图'
    },
    kinds: {
      ask: 'AI 对话',
      reply: '回复',
      draft: '起草',
      summary: '摘要',
      translate: '翻译',
      rewrite: '改写'
    },
    kind: {
      title: '用途分布',
      hint: '按调用类型拆分花费'
    },
    callsCount: '{{count}} 次',
    heat: {
      title: '使用热力图',
      hint: '近 28 天，按星期与小时统计 Token 消耗',
      less: '少',
      more: '多',
      cell: '{{day}} {{hour}}:00 · {{tokens}} tokens · {{count}} 次'
    },
    detail: {
      title: '消耗明细',
      hint: '每次 AI 调用的模型、Token、花费和耗时',
      allKinds: '全部类型',
      allModels: '全部模型',
      time: '时间',
      kind: '类型',
      model: '模型 / 渠道',
      input: '输入',
      output: '输出',
      total: '合计',
      cost: '花费',
      duration: '耗时',
      emptyTitle: '还没有 AI 消耗记录',
      emptyText: '使用摘要、翻译、回复或 AI 对话后，这里会自动出现明细。'
    },
    emptyOverviewText: '使用摘要、翻译、回复或 AI 对话后，趋势和热力图会自动更新。'
  },
  contacts: {
    sortLabel: '排序',
    sortedByName: '按姓名',
    sortedByCount: '按往来次数',
    noMatches: '没有匹配的联系人',
    noMatchesHint: '换个姓名、邮箱、公司或关键词试试。',
    title: '联系人',
    importVcard: '导入 vCard',
    importSummary: '共读取 {{total}} 位联系人，新增 {{added}} 位，发现 {{duplicates}} 位已有联系人。重复联系人会保留原有资料，只补全空白字段。',
    importDuplicate: '保留现有',
    importNew: '新增',
    importConfirm: '导入 {{count}} 位',
    importDone: '已导入 {{count}} 位联系人',
    count: '{{count}} 位联系人',
    searchPlaceholder: '搜索姓名、邮箱或公司',
    newContact: '新建联系人',
    filters: {
      all: '全部',
      vip: '重要联系人',
      blocked: '已屏蔽'
    },
    sortedByRecent: '按最近通信排序',
    empty: {
      title: '还没有联系人',
      text: '收到邮件后，发件人会自动出现在这里。',
      action: '新建联系人'
    },
    form: {
      title: '新建联系人',
      name: '姓名',
      namePlaceholder: '可选',
      email: '邮箱',
      save: '保存联系人'
    },
    select: {
      title: '选择一位联系人',
      text: '查看来往邮件、标为重要联系人，或直接写一封新邮件。'
    },
    actions: {
      write: '写邮件',
      unmarkVip: '取消重要',
      markVip: '设为重要联系人',
      unblock: '取消屏蔽',
      block: '屏蔽',
      delete: '删除'
    },
    stats: {
      messages: '封来信',
      recent: '最近会话',
      lastContact: '最近联系',
      files: '相关文件'
    },
    recentMail: '最近邮件',
    direction: {
      sent: '已发送',
      received: '已收到'
    },
    dateGroups: {
      today: '今日',
      threeDays: '近三天',
      sevenDays: '近七天',
      month: '近一个月',
      earlier: '更早'
    },
    viewAll: '查看全部',
    noRecent: '当前账户下还没有与这位联系人的邮件。',
    removed: '联系人已移除'
  },
  calendar: {
    hour: '小时', minute: '分钟',
    title: '日历',
    prevMonth: '上个月',
    nextMonth: '下个月',
    newEvent: '新建日程',
    today: '今天',
    myCalendars: '我的日历',
    personal: '个人',
    work: '工作',
    todaySection: '今天',
    noEventsToday: '今天没有日程',
    backToMail: '返回邮件',
    monthView: '月视图',
    weekView: '周视图',
    dayView: '日视图',
    agendaView: '日程列表',
    viewMode: '日历视图',
    allDay: '全天',
    multiDay: '跨天',
    noAgenda: '接下来两个月没有日程',
    openOriginal: '打开原邮件',
    defaultCalendar: '个人',
    event: {
      newTitle: '新建日程',
      editTitle: '编辑日程',
      title: '标题',
      start: '开始',
      end: '结束',
      location: '地点',
      notes: '备注',
      delete: '删除',
      save: '保存',
      unnamed: '未命名日程',
      endBeforeStart: '结束时间必须晚于开始时间',
      crossDayHint: '跨天事件：{{range}}'
    },
    toasts: {
      saved: '日程已保存',
      deleted: '日程已删除'
    }
  },
  notes: {
    title: '备忘录',
    newNote: '新建备忘录',
    empty: {
      title: '没有备忘录',
      text: '把想法、电话号码和待办放在这里。',
      action: '新建备忘录'
    },
    untitled: '无标题',
    dialog: {
      title: '备忘录',
      titlePlaceholder: '标题',
      textPlaceholder: '写点什么…',
      pin: '置顶',
      delete: '删除',
      save: '保存'
    },
    toasts: {
      saved: '备忘录已保存',
      deleted: '备忘录已删除'
    }
  },
  ai: {
    greeting: '我可以读取、总结和起草邮件。问我关于当前邮件的问题，或让我写一封。',
    subtitle: '只处理邮件',
    summarize: '摘要',
    reply: '回复',
    compose: '写邮件',
    inputPlaceholder: '问关于邮件的问题，或让我写一封…',
    selectMail: '先选择一封邮件',
    close: '关闭',
    send: '发送',
    dialog: {
      title: '让 AI 写一封邮件',
      description: '说明收件人、目的和语气，AI 会起草一封新邮件。',
      placeholder: '例如：给客户写一封简短的延期说明，语气礼貌',
      submit: '开始起草'
    }
  },
  plugins: {
    title: '插件市场',
    subtitle: '安装和管理插件，为 onemail 解锁全新能力。',
    searchPlaceholder: '搜索插件、作者或功能',
    upload: '上传插件',
    sortWeekly: '本周热门',
    install: '安装',
    uninstall: '卸载',
    update: '更新',
    updateTo: '更新到 v{{version}}',
    count: '{{count}} 个插件',
    clearSearch: '清除搜索',
    sandboxNote: '插件运行在沙箱中，只能访问你明确授权的数据',
    sync: '同步市场',
    syncing: '同步中…',
    syncedAt: '已同步 · {{time}}',
    neverSynced: '尚未同步',
    syncHint: '从 GitHub 仓库同步最新插件列表',
    builtin: '内置',
    builtinUninstall: '停用内置插件',
    tabs: {
      market: '插件市场',
      installed: '已安装',
      updates: '可更新',
      mine: '我的发布'
    },
    categories: {
      all: '全部',
      theme: '主题',
      office: '办公效率',
      mail: '邮件增强',
      model: '模型渠道',
      data: '数据与报表',
      dev: '开发工具',
      life: '生活服务'
    },
    groups: {
      featured: '编辑精选',
      featuredHint: '由 onemail 团队挑选'
    },
    empty: {
      search: '没有找到匹配的插件',
      installed: '还没有安装任何插件',
      updates: '所有插件都是最新版本',
      market: '市场里还没有插件，点「同步市场」试试'
    },
    mine: {
      title: '还没有发布过插件',
      desc: '把插件打包后上传，审核通过后会出现在插件市场里。',
      action: '打包并上传插件'
    },
    toast: {
      installed: '已安装 {{name}}',
      uninstalled: '已卸载 {{name}}',
      updated: '{{name}} 已更新到 v{{version}}',
      uploadSoon: '插件发布功能即将开放'
    },
    host: {
      market: '插件市场',
      reload: '重新加载'
    }
  }
}

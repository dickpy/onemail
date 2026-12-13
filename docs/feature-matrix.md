# 功能对照

| 原版功能 | Windows 版 | 状态 |
|---|---|---|
| 品牌 | onemail（独立产品） | 完成 |
| 服务商 logo | Gmail / Outlook / iCloud / Yahoo / 163 / QQ 等 | 完成 |
| 多账户标签页 | 顶部账户条 + 每账户独立收件箱 | 完成 |
| 账户隔离 | 统一收件箱、搜索、文件夹、标签、未读计数均按启用账户过滤 | 完成 |
| 三栏布局 | 68px 图标栏 + 252px 侧栏 + 列表/阅读双栏，列表头只属于列表列 | 完成 |
| 主题 | 参考图浅色主题 + 深色主题；主色 `#0f81fe` | 完成 |
| 响应式比例 | 窄窗口自动收窄图标栏/侧栏/列表，保持参考图比例 | 完成 |
| 窗口顶栏 | 账户标签条与窗口控制合并，无独立标题栏 | 完成 |
| 顶部搜索 | 账户条右侧紧凑搜索框 + Ctrl K + 通知入口 | 完成 |
| 智能收件箱 | 主要 / 动态 / 推广 / 社交 四类筛选与计数 | 完成 |
| 智能文件夹 | 发票 / 新闻通讯 / 新建智能文件夹 | 完成 |
| 账户徽标 | 图标栏账户 logo + 未读徽标，侧栏账户 logo + 未读计数 | 完成 |
| 快速回复 | 阅读区底部 AI 快速回复条，回车进入回复草稿 | 完成 |
| 通讯录 | 独立通讯录页、最近邮件、VIP、屏蔽、新建/删除联系人 | 完成 |
| 多账户 / 统一收件箱 | 账户 + All Inboxes | 完成 |
| Gmail / iCloud / Outlook / Yahoo / Fastmail / Zoho / AOL / Spacemail / 网易邮箱 / QQ 邮箱 | 内置服务器表 | 完成 |
| 自动配置（Thunderbird / DNS） | `autoconfig.ts` | 完成 |
| IMAP IDLE / 增量同步 | `imapflow` + IDLE + 轮询 | 完成 |
| SMTP 发送 / XOAUTH2 | `nodemailer` | 完成 |
| Gmail API | REST 适配器 | 完成 |
| Microsoft Graph | REST 适配器 | 完成 |
| OAuth PKCE | 本机回调服务器 | 完成 |
| App 专用密码 | 支持 | 完成 |
| 文件夹 / 标签 | IMAP 关键字、Gmail 标签、本地标签 | 完成 |
| 星标 / 未读 / 归档 / 删除 / 垃圾邮件 / 移动 | 完成 | 完成 |
| 置顶 / 延后 | 本地状态 + 到期显示 | 完成 |
| 智能收件箱分类 | 7 类本地分类 | 完成 |
| Needs Reply | 发件人/问句识别，侧栏待回复列表 | 完成 |
| 规则 | 条件 + 动作 + 同步触发 | 完成 |
| VIP / 屏蔽发件人 | 联系人 + 通知过滤 | 完成 |
| 通知 / 免打扰 / 声音 | Windows Toast + WebAudio | 完成 |
| 应用锁 | Windows Hello + 本地 PIN 回退 | 完成 |
| 工作区 | 账户分组过滤 | 完成 |
| 对话视图 | 列表按 thread 合并 | 完成 |
| 命令面板 / 全局搜索 | Ctrl+K + 搜索操作符 | 完成 |
| HTML 阅读 / 远程图片拦截 | sandboxed iframe | 完成 |
| 追踪器拦截 | 已知像素/域名规则 | 完成 |
| 退订 | List-Unsubscribe 一键/浏览器 | 完成 |
| 登录验证码 | 正文/主题识别 + 复制 | 完成 |
| 附件 | 下载/打开/发送 | 完成 |
| 草稿 | 本地 + Gmail/Graph/IMAP 服务器草稿 | 完成 |
| 定时发送 | 本机队列 + 到点发送 + 取消 | 完成 |
| 签名 / 别名 | 账户设置 | 完成 |
| AI 摘要 / 回复建议 / 草稿 / 翻译 / 问答 | OpenAI/Anthropic/Groq/OpenRouter/本地 | 完成 |
| 日历 / ICS 邀请 | 内置月视图 + 添加邀请 | 完成 |
| 备忘录 | 本地便签 | 完成 |
| 截图 | 全屏捕获 + 矩形/箭头标注 + 复制/保存 | 完成 |
| 语音听写 | Web Speech API | 完成（取决于系统） |
| MCP | Streamable HTTP + HTTP 兼容接口，读 + 写操作审批 | 完成 |
| 导出 / 导入 / 迁移 | JSON 备份 | 完成 |
| 加密迁移码 | AES-256-GCM + scrypt，含密码 | 完成 |
| 设备配对同步 | `onemail://sync` 链接配对 + 局域网 AES-GCM 状态互推/拉取 | 完成 |
| Polar 授权 | 激活/验证/停用，授权码本地加密 | 完成 |
| Gmail / Graph 服务器搜索 | 搜索框云图标 | 完成 |
| Gmail history / Graph delta 增量 | 已接 history/delta | 完成 |
| 托盘 / 开机启动 | Electron Tray / login item | 完成 |
| 全局搜索快捷键 | `Ctrl+Shift+Space` 打开命令面板 | 完成 |
| 拖放附件 | 拖入文件直接新建邮件 | 完成 |
| Windows 发送到 | SendTo 快捷方式 + 命令行附件 | 完成 |
| 导出邮件 | `.eml` 保存 | 完成 |
| 刘海面板 / Touch ID / Spotlight | 浮动邮件面板 / Windows Hello+PIN / 本地搜索替代 | 平台替代 |
| Sparkle 更新 | appcast 检查 + `.exe` 下载/静默安装 | 完成 |
| push.onemail.net 密封同步 | 配对链接 + 局域网 AES-GCM 密封同步平台替代 | 替代 |
| 服务器草稿 / Gmail Graph 服务端搜索 | 已实现 | 完成 |
| MCP 写操作审批窗口 | 已实现 | 完成 |
| 截图标注 / 语音 HUD | 标注已实现；语音 HUD 用听写按钮替代 | 完成/替代 |

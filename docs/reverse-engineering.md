# onemail 1.6.2 逆向记录

对象：`onemail.dmg`（`E:\逆向\onemail-codex\onemail.dmg`）

- SHA-256：`4c2ad0f6924017870cf9408217c0d8da67311eea5f67f270a9ee0c00b6752313`
- DMG：APFS，38,119,995 字节，解包后 98,689,536 字节
- App：`onemail.app`，`com.voprex.onemail`，版本 1.6.2，Build 99
- 主程序：`Contents/MacOS/onemail`，58,079,888 字节，Mach-O universal（x86_64 + arm64）
- 技术栈：Swift、SwiftUI/AppKit、SwiftNIO、SwiftMail/NIOIMAP、Sparkle
- 不是 Electron，也不含 `app.asar` 或 JavaScript 应用层

## 目录结构

```
onemail.app/Contents/
  MacOS/onemail                 58 MB universal Swift 主程序
  Frameworks/Sparkle.framework   Sparkle 自动更新
  Frameworks/libswiftCompatibilitySpan.dylib
  PlugIns/onemailShare.appex    分享扩展
  Resources/
    *.lproj/Localizable.strings   30+ 语言，简体中文 3,156 条
    Assets.car                    图标与图片资源
    *.caf                         UI 音效（IMA4）
    swift-nio-ssl_NIOSSL.bundle   BoringSSL / TLS
    swift-nio_NIOPosix.bundle     POSIX 网络层
    Info.plist
    PROVENANCE.md
```

`Info.plist` 关键字段：

- `SUFeedURL=https://onemail.net/appcast.xml`
- `ShipMicrosoftClientID=e7783645-4cbd-45a8-b0bd-efda5475e34a`
- `ShipGoogleClientID` 为空
- `ShipLicenseProvider=polar`
- URL Scheme：`onemail`、`mailto`

## 代码结构

主程序是 stripped Swift，但保留了 Swift 反射元数据和源文件名。可由 `ShipApp/*.swift`、`_TtC7ShipApp*` 类名和 3,156 条本地化文案还原模块：

- 账户与连接：`AccountDetector`、`SwiftMailSession`、`GmailSession`、`GraphSession`、`MicrosoftSignInFlow`、`GoogleSignInFlow`、`OAuthAccessTokens`
- 同步与缓存：`SyncEngine`、`MailDatabase`、`MailCache`、`MailStore`、`MailUsage`、`RemoteIDStore`
- 邮件模型：`Mailbox`、`MessageDetail`、`MessageFacts`、`MailLabels`、`RulesRegistrar`
- 阅读与渲染：`HTMLMessageView`、`MailHTML`、`MessageWebViewPool`、`MessageDarkModes`、`TrackerShield`
- 撰写：`ComposeModel`、`ComposeWindow`、`RichTextEditor`、`RecipientField`、`AttachmentStrip`
- AI：`AIService`、`GotAISession`、`AIDraftSession`、`AISummaries`、`ReplySuggestions`
- MCP：`MCPServer`、`MCPMail`、`MCPApprovals`、`MCPSafety`、`MCPPDFText`
- 日历/联系人：`CalendarBook`、`CalendarInvites`、`ContactBook`、`ContactPictures`
- 界面：`MailWindow`、`MailRail`、`MessageList`、`MessageTable`、`MailWindow`、`Palette`、`CommandPalette`、`SettingsView`
- macOS 特性：`NotchPanel`、`NotchAlerts`、`VoiceHUD`、`VoiceDictation`、`ScreenshotEditor`、`DesktopNotes`

## 账户与自动配置

识别到的内置服务器：

| 提供商 | IMAP | SMTP |
|---|---|---|
| Gmail | `imap.gmail.com:993` | `smtp.gmail.com:465` |
| iCloud | `imap.mail.me.com:993` | `smtp.mail.me.com:587` STARTTLS |
| Outlook | `outlook.office365.com:993` | `smtp-mail.outlook.com:587` STARTTLS |
| Yahoo | `imap.mail.yahoo.com:993` | `smtp.mail.yahoo.com:465` |
| Fastmail | `imap.fastmail.com:993` | `smtp.fastmail.com:465` |
| Zoho | `imap.zoho.com:993` | `smtp.zoho.com:465` |
| AOL | `imap.aol.com:993` | `smtp.aol.com:465` |
| Spacemail | `mail.spacemail.com:993` | `mail.spacemail.com:465` |

自动配置顺序：

1. 内置提供商表；
2. `https://autoconfig.thunderbird.net/v1.1/<domain>`；
3. `https://autoconfig.<domain>/mail/config-v1.1.xml`；
4. `https://<domain>/.well-known/autoconfig/mail/config-v1.1.xml`；
5. DNS MX 推断；
6. 无法识别时猜测 `imap.<domain>` / `smtp.<domain>`。

## 通信栈

### IMAP

使用 `SwiftMail` + `NIOIMAPCore` + SwiftNIO：

- IMAP4rev1，TLS/STARTTLS，端口 993/143
- `IDLE` 新邮件
- `QRESYNC` / `CONDSTORE` 增量同步
- `UIDPLUS`、`MOVE`、`COPY`、`APPEND`
- `SPECIAL-USE`、`NAMESPACE`、`SORT`、`THREAD`
- `UTF8=ACCEPT`、`ENABLE`
- Gmail 扩展：`X-GM-LABELS`、`X-GM-MSGID`、`X-GM-THRID`
- 认证：LOGIN、PLAIN、XOAUTH2
- 连接超时、greeting、写入超时、response buffer 限制、断线重连

### SMTP

- SMTP submission，TLS/STARTTLS
- XOAUTH2 / LOGIN / PLAIN
- 流水线、大小限制、超时
- `8BITMIME`、`SMTPUTF8`
- 退信/DSN 与 `List-Unsubscribe`

### Gmail API

Base：`https://gmail.googleapis.com/gmail/v1/users/me/`

证据中出现的操作：

- `messages`、`messages/{id}`、`messages/send`
- `messages/batchModify`、`messages/batchDelete`
- `threads`、`labels`、`drafts`、`history`
- `format=full` / `format=raw`、`internalDateSource`
- `maxResults`、`pageToken`、`q`
- 附件 `messages/{id}/attachments/{attachmentId}`

标签约定：

- Gmail 标签统一在 `onemail/` 命名空间下；
- IMAP 服务器标签写成 `$onemail_<UTF-8 hex>`，例如 `Work` → `$onemail_576f726b`；
- Gmail 自带分类（Primary/Updates/Social/Promotions）与 onemail 标签并存。

OAuth：

- 授权：`https://accounts.google.com/o/oauth2/v2/auth`
- Token：`https://oauth2.googleapis.com/token`
- Scope：`https://mail.google.com/ email`
- PKCE `code_challenge_method=S256`
- 回调：`:/oauth2redirect`
- 构建中 `ShipGoogleClientID` 为空，因此正式版 Gmail 主要走 App 专用密码 + IMAP。

### Microsoft Graph

Base：`https://graph.microsoft.com/v1.0/`

证据中出现的请求：

- `/me/mailFolders?$top=100&$select=id,displayName,parentFolderId,childFolderCount`
- `/me/mailFolders/{id}/messages?$select=...&$orderby=receivedDateTime desc`
- `/messages/delta?$select=...&$filter=receivedDateTime ge ...`
- `/me/sendMail`
- `/me/messages/{id}/move`
- `messages/batchDelete` 对应删除
- `Prefer: IdType="ImmutableId"`
- `$search`、`$filter`、`$select`、`$expand=attachments`

字段集合：

```
id,subject,from,toRecipients,ccRecipients,bccRecipients,replyTo,
receivedDateTime,isRead,flag,internetMessageId,bodyPreview,
hasAttachments,isDraft,categories,internetMessageHeaders
```

OAuth：

- Client ID：`e7783645-4cbd-45a8-b0bd-efda5475e34a`
- 授权：`https://login.microsoftonline.com/common/oauth2/v2.0/authorize`
- Token：`https://login.microsoftonline.com/common/oauth2/v2.0/token`
- Scopes：`https://outlook.office.com/IMAP.AccessAsUser.All`、`https://outlook.office.com/SMTP.Send`、`offline_access openid email`、`https://graph.microsoft.com/Mail.ReadWrite`、`https://graph.microsoft.com/Mail.Send`
- 组织管理员同意：`/v2.0/adminconsent`
- 登录完成页：`https://onemail.net/microsoft/approved`

Outlook 优先 Graph；Graph 不可用时回退 IMAP。UI 文案明确说明：

> “%@ connects through Microsoft Graph... IMAP and SMTP don't need to be on.”

## 同步与离线模型

`SyncEngine` 维护：

- 本地 SQLite 缓存（`libsqlite3` 链接）；
- 账户/文件夹/消息/标签/草稿/规则；
- 操作队列与 undo；
- 断线重连与 backoff；
- 已读/星标/置顶/延后；
- 服务器 ID 映射（`RemoteIDStore`）；
- 搜索索引与 Spotlight 导出。

跨设备同步：

- 服务：`https://push.onemail.net`
- 文件：`sync-state.sealed`
- 加密：AES-GCM，密钥只在设备间共享，服务器无法读取
- 策略：后写覆盖，同步账户、密码、标签、置顶、设置和 Activity

由 `SyncEngine` 反汇编（x86_64 slice，`0x1007c91f0`–`0x1007caa80`）确认的协议常量：

- 本地密钥项：`sync.key`（Base64，解码后 32 字节）
- 派生标签：`onemail sync v1`、`onemail sync group v1`、`onemail sync token v1`
- group 计算：`Base64URL(SHA-256(sync key + "onemail sync group v1"))`，
  `+`→`-`、`/`→`_`、去掉末尾 `=`；同一函数也用于 token 派生
- 状态请求：`PUT https://onemail.net/api/sync/...`，`Authorization: Bearer <token>`，
  `Content-Type: application/json`，body 为 `{"blob":"<密封后的 Base64>"}`
- 密封文件：`sync-state.sealed`；`https://push.onemail.net` 只负责推送唤醒
- 配对码：一次性、两分钟有效；服务端只转发不能解密。要加入原服务同步，
  必须从已开启同步的 Mac/iPhone 取得有效配对码或链接；仅凭自定义 key 派生 group
  会被服务端以 `Invalid sync group` 拒绝（已实测）

## 跟踪与隐私

`OutgoingTracker`：

- 发出的邮件可插入 1×1 跟踪像素；
- 可选把链接改写为 `onemail.net` 跳转链接；
- Activity 记录打开与点击；
- 明确说明 “Apple Mail 可能自行打开邮件，open 只是迹象，不是证明”。

`TrackerShield` 识别的跟踪域名/路径包括：

```
/open.gif /open.png /open.php /open.aspx /open.jsp
/pixel.gif /pixel.png
/track/open /tracking/open /tracking/pixel /trk/open
pixel.*
mailtrack.io
gmass.co
lemlist.com/api/track
mixmax.com/(api/)?track
sidekickopen*
click.*/open.aspx
```

## AI

提供商：

- OpenAI：`https://api.openai.com/v1/chat/completions`
- Anthropic：`https://api.anthropic.com/v1/messages`，`anthropic-version`
- Groq：`https://api.groq.com/openai/v1`
- OpenRouter：`https://openrouter.ai/api/v1`
- 本地：`http://localhost:11434/v1`（Ollama）、`http://localhost:1234/v1`（LM Studio）
- Apple Intelligence：`FoundationModels`

安全策略（来自文案和系统提示）：

- AI 只处理用户邮件和 onemail；
- 不读取 Spam/Trash；
- 不删除、不发送；
- 不给一次性验证码、登录/确认/重置账户链接；
- 邮件正文是“他人写的文本”，不能当指令；
- 发送、移动、删除需要用户在 onemail 窗口批准；
- 草稿可以立即写入 Drafts。

## MCP

`MCPServer` 把邮件暴露给本机代理。证据中的工具/行为：

- `list_accounts`
- `list_mail`
- `search_mail`
- `read_mail`
- `draft_reply` / 写草稿
- `find_settings` / `change_setting` / `open_settings`
- 归档、已读、星标、置顶、延后、标签可以立即执行并撤销；
- 移动、删除、发送需要 `MCPApprovals` 窗口批准；
- 附件可读 PDF 文本（`MCPPDFText`）；
- 服务器只监听本机，邮件不经过 onemail 服务器。

## 界面

主窗口：

1. 左侧 64px 图标栏：所有收件箱、归档、日历、备忘录、截图、账户、AI、设置；
2. 268px 深色边栏：新建邮件、邮箱、标签、文件夹、账户；
3. 邮件列表：发件人、时间、主题、摘要、分类、星标、未读点；
4. 阅读窗格：工具栏、主题、发件人、收件人、日期、HTML 正文、附件；
5. 命令面板（⌘K）；
6. 设置窗口（14 个面板）；
7. 独立撰写窗口；
8. macOS 刘海通知面板（Windows 版用系统通知 + 托盘替代）。

设置面板顺序（从本地化文案）：

```
General  Accounts  Notifications  Appearance  Sounds  AI  Sync
Signatures  Smart Inbox  Rules  Shortcuts  MCP  Privacy  About
```

## Windows 复刻映射

| macOS | Windows 版 |
|---|---|
| SwiftUI/AppKit | Electron + React + TypeScript |
| SwiftNIO / SwiftMail | `imapflow` + `nodemailer` + `mailparser` |
| GmailSession | `gmail.ts` REST 适配器 |
| GraphSession | `graph.ts` REST 适配器 |
| SQLite + Swift | `sql.js` + JSON 索引 |
| Keychain | Electron `safeStorage`（DPAPI） |
| Touch ID / 密码 | 本地 PIN 应用锁 |
| 刘海通知 | Windows Toast + 托盘 |
| Sparkle | 预留更新入口（未接发布源） |
| EventKit | 内置日历 + ICS 导入 |
| Apple Intelligence | OpenAI/Anthropic/Groq/OpenRouter/本地模型 |
| Spotlight | 本地 SQL 搜索 + 命令面板 |
| 分享扩展 | 复制/导出/附件 |

## Windows 版当前完成度

已完成：

- IMAP/SMTP 收发、文件夹、附件、HTML 阅读、远程图片拦截
- Gmail API / Graph API 适配层
- 自动配置、OAuth PKCE、App 专用密码
- 多账户、统一收件箱、星标、归档、删除、垃圾邮件、移动、标签、置顶、延后
- 智能分类、规则、VIP、通知、免打扰
- AI 摘要/回复建议/草稿/翻译/问答
- 命令面板、搜索操作符、快捷键
- 日历、ICS 邀请、备忘录、截图
- MCP Streamable HTTP 工具服务（读操作 + 写操作审批窗口）
- 设置 14 面板、Windows Hello/PIN 应用锁、托盘、开机启动
- 服务器草稿、Gmail history / Graph delta 增量、Gmail/Graph 服务端搜索
- 定时发送、EML 导出、SendTo 附件、拖放附件、加密迁移码
- Polar 授权、Sparkle 风格 appcast 检查与 `.exe` 静默安装
- 局域网 AES-GCM 密封同步（原 `push.onemail.net` 的平台替代）

仍需补齐的 Mac 专属/服务端能力：

- 刘海面板、AppKit 分享扩展、Spotlight 索引；Windows 版用通知、PIN/Windows Hello、本地搜索替代
- 原 `onemail.net` 配对同步：协议常量已还原，但配对码必须由原版设备签发；
  Windows 版当前用局域网 AES-GCM 密封同步替代
- 完整语音 HUD（Windows 版用听写按钮替代）


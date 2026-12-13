# onemail for Windows

onemail 是一个原生 Windows 多账户邮件客户端。通信层支持 IMAP、SMTP、Gmail API、
Microsoft Graph 和 OAuth；界面采用账户导航、邮件列表、阅读区和按需邮件助手四区结构。
账户、工作区、任务视图、搜索、草稿和 AI 会话均保持明确范围。

窗口最左侧用于切换全部邮箱、单个邮箱和组合工作区，并显示各自的收件箱未读数。工作区可以
选择一个内置图标或上传自己的 logo 图片；图片会自动裁切为 128×128。

## 核心信息卡

阅读邮件时，onemail 会在正文右上角显示一张核心信息卡。卡片从发件人信息下方开始，
与正文首行对齐；正文或助手过窄时，会自动转换为正文上方的紧凑布局。

- 验证码：保留前导零，可一键复制；列表默认遮住数字。
- 发票：显示金额、开票方和文件，可预览、下载或批量导出清单。
- 会议：显示时间、时区、地点和参会入口，可加入本地日历或起草接受、拒绝回执。
- 快递、客户请求、合同、订阅和外语邮件：分别显示取件码、截止时间、附件、来源或译文。

每封邮件最多展开一张卡，可单独收起。普通邮件保持原有完整阅读宽度。

## 工作流

- **今日**：聚合待回复、待处理、等待回信和已承诺事项；完成、延后与恢复会跨入口同步。
- **附件中心**：跨邮箱按文件名、邮件、正文及已缓存文件内容搜索 PDF、Word 和文本。
- **发件箱**：查看待发送、发送中和发送失败邮件；发送后默认保留 10 秒撤销时间。
- **清理中心**：预览长期订阅、过期推广、过期验证码、大邮件和重复通知后再批量处理。
- **项目**：工作区可增加说明和关键词，在项目页聚合往来、待办、附件并生成进展总结。
- **智能视图**：在全局搜索中把查询保存为智能视图，并持久化到左栏。
- **自然语言规则**：在设置 → 规则中描述自动化意图，生成可检查的条件和动作后再保存。
- **快捷短语**：撰写窗口内置确认收到、稍后处理、会议确认和索取发票模板。

## 运行

```powershell
cd windows
npm install
npm run dev
```

生产构建：

```powershell
npm run build
npm run dist
```

输出在 `release/`：`onemail-Setup-*.exe` 安装器和 `onemail-Portable-*.exe`。

完整界面与 AI 回归：

```powershell
npm run test:inbox
npm run test:features
```

`test:inbox` 覆盖收件箱、回复、草稿、AI、快照、隐私和长列表回归；
`test:features` 覆盖核心信息卡、今日、附件中心、发件箱、清理、项目、智能视图和发件别名。

## 多语言

界面支持简体中文与英文，在 **设置 → 通用 → 语言** 中切换，立即生效并随设置持久化。
托盘菜单、系统通知、OAuth 回调页和主进程错误提示也会跟随该语言。

翻译由 `i18next` + `react-i18next` 驱动，资源按域拆分在
`src/renderer/src/i18n/locales/zh-CN/` 与 `src/renderer/src/i18n/locales/en-US/`
（`common`、`mail`、`compose`、`settings`、`workspace`、`account`）；主进程文案在
`src/main/i18n.ts`。新增文案时中英两份资源需要保持相同 key。

实机回归（需先启动带 `--remote-debugging-port=9333` 的构建）：

```powershell
node scripts/i18n-smoke.cjs
```

## 首次使用

1. 添加账户，输入邮箱后会调用 Thunderbird 自动配置 / DNS 推断；
2. Gmail、iCloud、Yahoo、Fastmail、163/126/Yeah、QQ/Foxmail 使用 App 专用密码或授权码；
3. 网易邮箱（163、126、yeah.net、188）和 QQ 邮箱 / Foxmail 使用客户端授权码，需先在网页版开启 IMAP/SMTP 服务；
4. Outlook 可以用 App 密码走 IMAP，也可以使用 Microsoft OAuth 走 Graph；
5. 设置 → OAuth 中可填写自己的 Microsoft / Google Client ID；
6. 设置 → AI 中填写 API 密钥后启用邮件要点、动态回复、草稿、翻译、每日简报和智能分类；
   可以分别指定分类、摘要、分析、起草模型，并设置每日 Token 预算与最大并发。
7. 设置 → 授权中可以用 Polar 授权码激活 Windows 版。

安装版会在 Windows 的“发送到”菜单创建 `onemail` 快捷方式；选中文件后可直接新建带附件的邮件。

仓库里预置了一个禁用的“演示账户”，默认不参与统一收件箱和未读计数；
在“设置 → 账户”里可以移除它。

密码使用 Electron `safeStorage` 加密，落地在本机 `%APPDATA%\onemail-windows\data`。

## 快捷键

| 操作 | 默认 |
|---|---|
| 新建邮件 | `Ctrl+N` |
| 搜索 / 命令面板 | `Ctrl+K` |
| 设置 | `Ctrl+,` |
| 同步 | `F5` |
| 回复 | `Ctrl+R` |
| 回复全部 | `Ctrl+Shift+R` |
| 转发 | `Ctrl+Shift+F` |
| 归档 | `Ctrl+Shift+A` |
| 删除 | `Delete` |
| 星标 | `Ctrl+Shift+L` |
| 置顶 | `Ctrl+Shift+P` |
| 上一封 / 下一封 | `K` / `J` |

可在设置 → 快捷键中修改。

邮件列表支持批量选择、悬停快速操作、拖动到标签/文件夹/归档。归档和删除提供 7 秒撤销，
多选审批会逐封列出邮件，用户可以排除其中任意项。附件支持预览、全部下载，以及从附件芯片直接拖出。

## 搜索语法

```
from:alice
to:bob
subject:invoice
label:Work
has:attachment
is:unread
is:starred
after:2026-01-01
before:2026-12-31
```

全局搜索也接受自然语言，例如「找出上个月收到的所有发票」「哪些客户超过三天没有回复我」。
本地能解析的时间、发件人、合同、附件和等待状态优先离线处理；复杂描述会转换为结构化条件。
结果会标明账户范围，打开服务器的云端搜索时不会扩大当前工作区。

## MCP

设置 → MCP 打开“启用 MCP 服务器”后，onemail 启动时会自动拉起 MCP，并在页面里显示
“运行中 / 未运行”和实际端点。也可以手动启动或停止；标准 Streamable HTTP 端点是
`http://127.0.0.1:8765/mcp`。提供：

- `list_accounts`
- `list_mail`
- `search_mail`
- `read_mail`
- `archive_mail` / `delete_mail` / `mark_read` / `star_mail` / `pin_mail`
- `label_mail` / `snooze_mail` / `draft_mail` / `send_mail`

写操作默认在 onemail 窗口中请求批准；批量操作会显示逐封清单和当前账户。一次 Agent 会话使用
独立的临时 MCP 端点，只在该会话的账户范围内生效，结束后立即失效。

点击“一键配置到 Codex”会启动 MCP，并把下面的配置写入
`%USERPROFILE%\.codex\config.toml`（设置了 `CODEX_HOME` 时写入该目录），重启 Codex 后生效：

```toml
[mcp_servers.onemail]
url = "http://127.0.0.1:8765/mcp"
```

如果所用 Claude Code 版本只支持 stdio，可以通过桥接脚本连接：

```toml
[mcp_servers.onemail]
command = "node"
args = ["<repo>\\windows\\scripts\\onemail-mcp-bridge.mjs"]
```

## AI Agent 与智能功能

点击窗口右上角的「邮件助手」打开面板。面板支持三种引擎：

- **内置**：使用设置 → AI 中的当前渠道，直接调用 onemail 工具，可搜索、读取、归档、置顶、起草和发送。
- **Codex**：调用本机 `codex exec`，启用 MCP 后自动注入 `mcp_servers.onemail`，可读写邮件。
- **Claude**：调用本机 `claude -p`，启用 MCP 后通过 `--mcp-config` 注入 onemail 工具；需要先安装并登录 Claude Code。

外部引擎需要先在设置 → MCP 启用服务器。选择「只在本地运行」或为当前账户指定本地模型时，
Codex 和 Claude 引擎会被禁用，邮箱工具也不会暴露给外部进程。写操作按 MCP 的批准设置执行。

其他智能功能：

- **邮件要点**：提取诉求、截止时间和金额；仅保留能在原文连续找到的依据，点击依据高亮邮件原文。
- **回复候选**：根据当前邮件生成适合的回复意图，也提供自定义意图。原位回复和完整撰写窗口共享同一份草稿。
- **Composer AI**：改写、更短、更正式、翻译，支持选中文字局部修改；修改先显示前后差异，采用后可还原。
- **每日简报**：过去 24 小时的可操作清单，覆盖数量与截断状态可见；支持打开原文、直接回复、加日程和延后提醒。
- **智能分类**：设置 → AI 打开后，同步会批量分成主要 / 动态 / 推广 / 社交 / 订阅 / 收据 / 论坛；右键「归类为」可手动改判，改判会作为 few-shot 反馈给后续分类。
- **历史会话**：Agent 面板头部的时钟按钮可切换最近 20 个会话。
- **隐私与成本**：本地模式强制使用回环地址渠道；账户可单独指定本机模型；可选写作风格参考最近 5 封已发邮件；
  Token 预算、并发、请求取消、短暂故障重试和 30 分钟结果缓存由主进程统一执行。

Agent、分类、简报和响应式界面的设计稿与验证脚本见 `docs/design/agent-ui-notes.md`。

## 目录

```
src/main/        Electron 主进程、IMAP/Gmail/Graph、SQLite、AI 运行时、MCP
src/preload/     contextBridge API
src/renderer/    React 界面
docs/            逆向记录
```

主要实现入口：

- `src/main/aiRuntime.ts`：本地模型限制、取消、并发、预算、重试和缓存。
- `src/main/intelligence.ts`：邮件要点、24 小时简报和自然语言搜索转换。
- `src/main/mailActions.ts`：多账户归档、删除、移动及标记的真实结果校验。
- `src/renderer/src/components/MailView.tsx`：虚拟化列表、任务筛选、批量操作和拖放。
- `src/renderer/src/components/InlineReply.tsx`：原位回复、动态意图、保存与发送预览。

更多来自原版二进制的证据与映射见 [docs/reverse-engineering.md](docs/reverse-engineering.md)。

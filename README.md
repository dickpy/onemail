# onemail for Windows

onemail 是一个原生 Windows 多账户邮件客户端。通信层支持 IMAP、SMTP、Gmail API、
Microsoft Graph 和 OAuth；界面采用三栏结构、账户标签、智能分类、通讯录、命令面板
和 14 个设置面板。每个账户的邮件、文件夹、标签与搜索结果完全隔离。

## 运行

```powershell
cd E:\逆向\onemail-codex\windows
npm install
npm run dev
```

生产构建：

```powershell
npm run build
npm run dist
```

输出在 `release/`：`onemail-Setup-*.exe` 安装器和 `onemail-Portable-*.exe`。

## 首次使用

1. 添加账户，输入邮箱后会调用 Thunderbird 自动配置 / DNS 推断；
2. Gmail、iCloud、Yahoo、Fastmail、163/126/Yeah、QQ/Foxmail 使用 App 专用密码或授权码；
3. 网易邮箱（163、126、yeah.net、188）和 QQ 邮箱 / Foxmail 使用客户端授权码，需先在网页版开启 IMAP/SMTP 服务；
4. Outlook 可以用 App 密码走 IMAP，也可以使用 Microsoft OAuth 走 Graph；
5. 设置 → OAuth 中可填写自己的 Microsoft / Google Client ID；
6. 设置 → AI 中填写 API 密钥后启用摘要、回复建议、草稿和翻译。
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

可在设置 → 快捷键中修改。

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

写操作默认在 onemail 窗口中请求批准。

点击“一键配置到 Codex”会启动 MCP，并把下面的配置写入
`%USERPROFILE%\.codex\config.toml`（设置了 `CODEX_HOME` 时写入该目录），重启 Codex 后生效：

```toml
[mcp_servers.onemail]
url = "http://127.0.0.1:8765/mcp"
```

Claude Code 等只支持 stdio 的客户端可以通过桥接脚本连接：

```toml
[mcp_servers.onemail]
command = "node"
args = ["E:\\逆向\\onemail-codex\\windows\\scripts\\onemail-mcp-bridge.mjs"]
```

## 目录

```
src/main/        Electron 主进程、IMAP/SMTP/Gmail/Graph、SQLite、AI、MCP
src/preload/     contextBridge API
src/renderer/    React 界面
docs/            逆向记录
```

更多来自原版二进制的证据与映射见 [docs/reverse-engineering.md](docs/reverse-engineering.md)。

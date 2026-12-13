# onemail mail workspace · 原型与落地记录

> `agent-ui.html` 是最早的独立设计原型。正式客户端已经按新的收件箱结构落地，
> 当前行为以 `src/` 和根目录 `README.md` 为准。

静态原型：`agent-ui.html`（三屏，1600×1000 / 1400×900）
截图：`screens/main.png`、`screens/reply.png`、`screens/compose.png`
重新生成：`node docs/design/shot.js`（使用本机 Edge + playwright-core）

## 三屏对应什么

| 屏 | 内容 | 验证的设计点 |
|---|---|---|
| `main` | 主界面 + 右侧 docked Agent 面板 | 会话、流式回复、工具调用卡片、内联审批、上下文与用量 |
| `reply` | 阅读区 · AI 回复候选 | 三策略候选、推荐标记、预览、自定义指令 |
| `compose` | 撰写窗口 · AI 草稿 + 发送前检查 | AI 草稿标记、选区改写工具条、检查清单、风格档案 |

## 关键交互状态

- Agent 面板：`运行中 / 等待审批 / 完成 / 失败可重试` 四种状态都必须有明确视觉。
- 工具调用：默认折叠成一行（名称 + 摘要 + 结果数），点开看参数和原始结果。
- 审批：不弹全屏模态，内联在会话里；三个动作「允许一次 / 本会话允许 / 拒绝」。
- 回复候选：每个候选带一句策略说明和长度，避免盲选；生成后进撰写窗口，不直接发送。
- 发送检查：只提示、不阻塞；每条给一个修复入口（添加附件 / 查看日历 / 补 Cc）。
- AI 草稿：有「还原」入口，任何生成内容都可退回生成前。

## 组件落点

- `AIPanel.tsx` → `AgentPanel.tsx`：会话头、上下文、事件流、工具卡片、审批卡片、输入区。
- `MailView.tsx` 的 `reader-ai-strip` → 三候选 + 「在 Agent 中继续」。
- `Composer.tsx` 增加 `ai-bar`、选区浮动工具条、`SendCheckPanel`、`StyleProfileCard`。
- 审批复用 `approvals.ts` / `McpApprovalModal` 的数据结构与样式变量。
- 工具定义从 `mcp.ts` 抽到 `tools.ts`，MCP server 与内置 agent 共用。

## 需要主进程补的接口

```
agent:start   { sessionId, engine, prompt, context }
agent:cancel  { sessionId }
agent:approve { sessionId, approvalId, decision }
agent:event   → { type: 'text-delta' | 'tool-call' | 'tool-result' | 'approval' | 'done' | 'error' }
```

会话存 `agent_sessions` / `agent_messages` 两张表；token 用量写现有 `aiUsage.ts`。

## 已确定的交互

1. 助手按需在右侧展开；1370px 以下自动折叠账户导航，820px 以下变为覆盖面板。
2. 邮件要点可由用户开启自动生成；回复候选只在用户请求或选择意图时生成。
3. 引擎在助手头部选择；本地账户范围会禁用外部引擎。
4. Agent 完成后在页脚显示用量；单封摘要与简报分别记录用量。
5. 审批使用可滚动逐封清单，批准时只执行勾选项，发送内容在批准前可见。

## 已实现的代码

- `src/main/agent.ts`：Agent 运行时。内置引擎走 OpenAI-compatible 流式 tool loop，Anthropic 走 messages tool use，Codex 引擎 spawn `codex exec --json`。
- `src/main/mcp.ts`：工具定义与执行已导出，MCP server 和内置 agent 共用同一套工具。
- `src/main/db.ts`：新增 `agent_sessions` / `agent_messages`，会话可恢复。
- `src/main/ipc.ts` / `src/preload/index.ts`：`agent:start` / `agent:cancel` / `agent:history` / `agent:sessions`。
- `src/renderer/src/components/AgentPanel.tsx`：右侧常驻面板、流式文字、工具卡片、停止、引擎切换、新会话。
- `src/renderer/src/components/MailView.tsx`：回复候选改为三张策略卡（简短确认 / 完整答复 / 委婉拒绝），并增加「在 Agent 中继续」。
- `src/renderer/src/components/Composer.tsx`：AI 工具条（改写 / 更短 / 更正式 / 翻译，支持选中文字）+ 发送前检查。
- `src/renderer/src/components/DailyBrief.tsx`：收件箱顶部每日简报，按天缓存、可刷新、可折叠。
- `src/main/agent.ts`：`suggestReplies()` 通过当前渠道生成结构化候选；没有工具调用时走一次性 JSON 请求。
- `src/main/agent.ts`：`getDailyBrief()` 汇总最近邮件，生成「需要回复 / 需要处理 / 其他」，写入 `meta` 表缓存。
- `src/main/scheduled.ts`：每 15 秒检查一次，到达设置时间后自动生成当天简报；失败 10 分钟后重试。
- `Settings → AI`：可开关每日简报、设置生成时间。
- `src/main/agent.ts`：`classifyMail()` 批量调用模型，把邮件分到 7 个分类；同步后自动补分类，`category_source` 记录来源。
- `db.ts`：新增 `category_source`，`llm` / `user` 分类不会被后续同步覆盖。
- `MailContextMenu`：新增「归类为」入口，手动改判写入 `user` 来源。
- 分类提示词会带上最近 8 条用户改判作为 few-shot；改判越多，分类越贴近你的习惯。
- 侧栏智能文件夹新增「论坛」，发票 / 新闻通讯 / 论坛显示已加载邮件的分类计数。
- `runClaudeAgent()`：调用 `claude -p --output-format stream-json --verbose`，解析 assistant/result 事件与 usage；`.cmd` 通过 shell 启动。
- 本机没有真实 Claude CLI，用 `scripts/fake-claude/claude.cmd` 模拟官方事件格式完成联调。
- Codex 引擎在 MCP 运行时自动注入 `mcp_servers.onemail.url`，并加 `--approve-for-me`，让只读工具可用；写操作仍由 onemail 自己的审批弹窗把关。
- Claude 引擎在 MCP 运行时自动写 `onemail-mcp-<pid>.json`，用 `--mcp-config` 注入 HTTP MCP，并用 `--allowedTools` 放行 `mcp__onemail__*` 全部工具；写操作同样由 onemail 审批。
- Agent 面板显示 `MCP 已连接 / MCP 未启用`；未启用时点击可直接打开 MCP 设置。
- Agent 面板新增「历史会话」：从 `agent_sessions` 读取最近 20 条，可切换旧会话并恢复消息。

## 当前收件箱 v2

- `src/renderer/src/components/MailView.tsx`：120 封分页、虚拟行、任务筛选、批量栏、拖放与撤销。
- `src/renderer/src/components/Reader.tsx`：CSP 邮件正文、引用定位、翻译竞态隔离、附件与回复编排。
- `src/renderer/src/components/InlineReply.tsx`：动态意图、单草稿、自动保存、发送预览。
- `src/renderer/src/components/DailyBrief.tsx`：范围隔离的 24 小时行动清单。
- `src/renderer/src/components/AgentPanel.tsx`：任务状态、来源邮件、作用域和重试。
- `src/main/aiRuntime.ts`：本地限制、并发、预算、取消、失败重试与缓存。
- `src/main/intelligence.ts`：原文引用校验、简报和自然语言搜索。
- `src/main/mailActions.ts`：真实服务器结果校验后的多账户批量操作。

完整行为回归：`npm.cmd run test:inbox`。脚本在临时用户目录创建两个隔离账户和 10,000 封历史邮件，
覆盖布局、草稿、附件、撤销、搜索、简报、AI 审批、本地模式、预算、并发与取消。

## 联调与验证

```powershell
# 类型与构建
npm.cmd run typecheck
npm.cmd run build

# 独立 profile 启动（不占用正在运行的 onemail）
powershell -File scripts/dev-agent-check.ps1

# 本地 mock 模型（9543）
node scripts/mock-ai.js

# 端到端：工具调用 + 流式
node scripts/agent-e2e.js
# 端到端：写操作 + 审批
node scripts/agent-approval-e2e.js
# 端到端：Codex 引擎
node scripts/agent-codex-e2e.js
# 端到端：Claude 引擎（需要 fake-claude 在 PATH）
$env:ONEMAIL_FAKE_CLAUDE='1'; powershell -File scripts/dev-agent-check.ps1
node scripts/agent-claude-e2e.js
# 端到端：Codex 通过 MCP 读账户 / 置顶邮件（需启用 MCP）
node scripts/agent-codex-mcp-e2e.js
node scripts/agent-codex-mcp-write-e2e.js
# 端到端：Claude MCP 参数注入（fake CLI）
$env:ONEMAIL_FAKE_CLAUDE='1'; powershell -File scripts/dev-agent-check.ps1
node scripts/agent-claude-mcp-e2e.js
# 端到端：三策略候选 + Composer AI + 发送检查
node scripts/agent-reply-e2e.js
# 端到端：每日简报
node scripts/agent-brief-e2e.js
# 端到端：定时简报（把时间设成刚过去，等一轮 tick 后查缓存）
node scripts/agent-brief-scheduler-e2e.js
node scripts/check-brief-cache.js
# 端到端：智能分类 + 用户改判不被覆盖
node scripts/agent-classify-e2e.js
# 端到端：右键归类菜单
node scripts/agent-category-menu-e2e.js
# SQL 级检查：同步 upsert 不覆盖 llm/user 分类
node scripts/check-upsert-sql.js
# 端到端：历史会话创建 / 切换
node scripts/agent-sessions-e2e.js
```

实测结果：

- 内置引擎：`list_mail` → 流式回答 → `368 tokens · 0.3s`。
- 写操作：`pin_mail` 触发审批弹窗，批准后返回「已更新置顶」。
- Codex：`codex exec --json` 返回 `OK`，用量 `30548 tokens`。
- 回复候选：3 张卡带策略标签；点击进入撰写窗口。
- Composer：选区改写成功；发送前检查识别「提到附件但未添加」；首次发送变为「仍然发送」。
- 每日简报：生成「需要回复 / 需要处理 / 其他」三段，显示「4 未读 · 8 封」，同一天再次进入直接读缓存。
- 定时简报：停留日历页、不挂载简报卡片时，调度器仍在 `daily-brief:2026-12-13` 写入缓存，证明是后台触发的。
- 智能分类：8 封全部分类；CodeRabbit 手动改为主要后再次分类，仍保持 `Primary / user`。
- few-shot：第二次分类请求的 prompt 已包含 `Recent manual corrections` 和改判邮件的主题。
- 侧栏：显示「发票 2」「论坛 2」，新闻通讯为 0 时不显示计数。
- Claude：返回 `OK`，用量 `14 tokens`，无错误。
- Codex MCP 读：调用 `list_accounts`，返回 demo 账户邮箱和 id。
- Codex MCP 写：调用 `list_mail` + `pin_mail`，onemail 审批弹窗出现并批准，工具返回成功，邮件已置顶。
- Claude MCP：fake CLI 收到的参数包含 `--mcp-config`、15 个 `mcp__onemail__*` 工具和正确的 `http://127.0.0.1:8775/mcp`。
- 历史会话：两个会话按时间倒序列出，点击旧会话后标题和消息都切回 `First session prompt about invoices`。
- SQL：`llm` 行在同步 upsert 后保持原分类，`rule` 行正常更新。
- 渲染层无与 Agent 相关的控制台错误。

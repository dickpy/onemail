# onemail agent · UI 原型 v1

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

## 待确认

1. Agent 面板是常驻右侧（原型）还是像现在一样浮动？常驻会压缩阅读区约 380px。
2. 打开邮件时是否默认预生成回复候选？默认关闭更省 token，按 `R` 时再生成。
3. 引擎入口放在面板头部下拉，还是设置里选、面板只显示当前引擎？
4. 是否在每条回答下显示 token 用量？建议显示，便于控制成本。

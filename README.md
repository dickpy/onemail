<div align="center">

**English** | [简体中文](README.zh-CN.md)

<img src="website/assets/webp/logo.webp" width="74" alt="">

# onemail

**Every mailbox in one place. AI-assisted replies. Important updates sent straight to your chat.**

[![LINUX DO: Community](https://img.shields.io/badge/LINUX%20DO-Community-1C7ED6?style=flat-square&labelColor=1f1f22)](https://linux.do)

Windows x64 · IMAP / SMTP · Gmail API · Microsoft Graph

[Website](https://onemail.chat/)　·　[Download for Windows](https://onemail-files-1259342303.cos.ap-shanghai.myqcloud.com/files/onemail-Setup-0.1.15-x64.exe)　·　[Changelog](https://onemail.chat/changelog)　·　[Report an issue](https://github.com/dickpy/onemail/issues)

</div>

![onemail workspace showing today's to-dos from multiple mailboxes on the left and the original email on the right](website/assets/detail.png)

> **v0.1.15**　Fixed “Restart & install” closing onemail without running the installer (the old external PowerShell helper exited before launching it). Updates now use a built-in native “Installing” window that stays until the installer finishes, with retry on failure and persistent update logs. [Upgrading from 0.1.11–0.1.14? Download and run this installer once manually.](https://onemail.chat/changelog#v0-1-15)

## Deliver important emails to Feishu, WeCom, and QQ

Does an email deserve to interrupt you right now? Let rules filter it first. You can receive only the first notification for a new GitHub issue, or wait until a scheduled time to confirm that the daily report has not arrived yet.

| What you are waiting for | How to set it up in onemail | What arrives in chat |
| --- | --- | --- |
| New issues in a GitHub repository | Filter GitHub notification emails and deduplicate by repository and issue number | Follow-up discussion on the same issue no longer triggers repeated alerts |
| A supplier changing a quote | Create a separate rule for each supplier and use the first recognizable amount as the baseline | Alert for review when the first amount in later email snippets changes |
| A daily report on each workday | Specify the sender, subject, and check time | Alert only if the report is still missing after the mailbox sync succeeds |
| A deliverable a customer promised | Track two items such as "sample" and "signed receipt" | Use matching email snippets to verify progress, with completion confirmed by you |

### First-time setup

1. Open **Settings → AI & integrations → Message channels**, choose Feishu, WeCom, or QQ, and scan the QR code to authorize a bot. Follow the prompts to pair the private chat, save, and send a test message.
2. Create a task in **AI Assistant → Automations**, or enter `/watch 关注 dsh-imagegen 的新 Issue` in a conversation. Review the mailbox, matching conditions, and destination conversation.
3. Preview matches from the last 7 days first. Previews do not push historical messages. Once confirmed, enable the task and keep onemail running and syncing mail on this computer.

New personal chats enable the remote assistant, multi-turn AI, and "title and summary" by default. The default scope covers all mailboxes that are enabled and not hidden now and in the future, and you can switch to specific mailboxes. Try asking `今天有哪些未读邮件？` (What unread emails do I have today?), then follow up with `第一封提到了什么？` (What did the first one say?). **Drafts are sent only after you confirm.** Group chats and webhooks receive pushes only.

[Platform setup and permissions](#message-channels) · [Preview, deduplication, and retries](#local-automation)

## From the original email to a reply

- **Today**　Review replies needed, items to handle, items awaiting a response, and commitments across all mailboxes. Click a to-do to jump back to the original email.
- **Documents & knowledge base**　File quotes, contracts, and product documents by category and tags. When writing a reply, select the documents you need and click a citation to reopen the source file.
- **AI Assistant**　Pin long-running project conversations and group them by customer or project. Search group names to find earlier discussions, and revise drafts alongside the original email.
- **Attachments & info cards**　Extract invoice fields, review meeting invitations, copy verification codes, or export invoice lists to Excel and CSV.

## Guide

[Getting started](#getting-started) · [Keyboard shortcuts](#keyboard-shortcuts) · [Search syntax](#search-syntax) · [Workflows](#workflows) · [MCP](#mcp) · [Updates and releases](#updates-and-releases)

## Info cards

When onemail detects actionable information, it shows a 216-pixel-wide info card in the top-right corner of the email body. When the available width is below 624 pixels, the card moves above the email body. Below 440 pixels, the action buttons are arranged below the card content.

- Verification codes preserve leading zeros, and multiple codes can be selected and copied. The message list masks numbers by default, and the copy button is disabled once an expiration time is detected.
- Invoice cards show the recognized amount and files. Preview or download the original file, mark reimbursement status in the Attachment Center, and export the list.
- Meeting invitations show times in the local time zone and can be added to the local calendar. Standard invitations with an organizer, attendee identity, and event identifier can generate a formal RSVP; other invitations can generate a regular email reply.
- Shipping notices, customer requests, contracts, subscriptions, and foreign-language emails offer actions such as tracking, deadlines, attachments, combined view, and translation.

Only one card can be expanded per email. Click the card title to switch between candidate types supported by the original text, or choose "Show as regular email." Your choice is saved with that email. If you dismiss a card temporarily, you can restore it from the title bar; in "Settings → Reading" you can also disable cards by account and type.

## Workflows

- **Today** aggregates replies needed, items to handle, items awaiting a response, and commitments. You can also create standalone reminders and complete, postpone, or restore them.
- **Attachment Center** filters by account, sender, month, and file type. Body search covers cached text PDFs, DOCX, and plain-text files, and PDF results can jump to the matching page. "Needs review only" surfaces invoices with missing fields or possible duplicates. Lists export to Excel and CSV.
- **Outbox** shows queued, sending, failed, and delivery-unconfirmed messages. Sending is delayed by 10 seconds by default, and undoing restores the draft. Scheduled sending requires onemail to be running on this computer.
- **Cleanup Center** previews subscriptions, promotions, old verification codes, large emails, and duplicate notifications. Bulk archive and delete offer a 7-second undo window.
- **Projects** group emails, to-dos, files, and meetings by mailbox, keyword, member, and tags; you can also link items manually. Quote comparison extracts explicit tax-inclusive prices, lead times, and payment terms from project email bodies; click a field to view its source text. With email content analysis enabled, it can summarize the latest 20 matching emails.
- **Smart views** let you name and save searches from global search while keeping the current mailbox scope.
- **Natural-language rules** can preview matches, file paths, and skipped reasons across the local inbox for the last 30 days. Saving invoices lets you specify multiple supplier addresses, choose a folder, and file by invoice month. Moving to a specified folder, deleting, and marking as spam require batch-by-batch confirmation. Rules that only mark as read, pin, star, or label can be undone from the run history.
- **Quick phrases** are available by typing `/` in the compose body; type a name such as `/报价` and press Enter to insert it. Templates can reference the recipient, company, sender, and date.
- **Desktop actions** let you compose from the system tray or attach an image from the clipboard. Floating notifications can open the original email, start a reply, postpone, archive, or mark as read; eligible verification emails can be copied directly from the notification.

## Local automation

"AI Assistant → Automations" reuses the existing scheduled tasks and history. Enter a request in "My Automations", or use `/watch 关注 dsh-imagegen 的新 Issue` in an assistant conversation. When an analysis model is available, the request is converted into a structured rule by the configured model. If no model is configured or parsing fails, the UI suggests using local parsing. Review the conditions, account scope, push content, and destination conversation before enabling the task. Text entered in the box never causes arbitrary actions to run in the background.

- New email monitoring uses the sender address, subject, and email snippet from the local inbox. Addresses can be full addresses or `@example.com`, and alternatives in the same field are separated by `|`. Deduplicate by message ID, subject, or GitHub repository plus issue number. Emails with verification codes are skipped.
- Historical dry runs preview 7, 14, or 30 days and use at most the latest 5,000 local inbox messages. Previews do not send messages and never replay historical pushes. Live monitoring starts with mail synced after it is enabled; mail already stored while paused is not pushed retroactively. Historical snippets may differ from official AI summaries.
- A "still missing at the scheduled time" check looks at today's mail in the local time zone and requires the selected mailbox to have synced successfully after the check time. If long-offline accounts are included, narrowing the mailbox scope is recommended. Checks missed past the day are skipped.
- Amount changes use the first recognizable amount in the email snippet; the first occurrence becomes the baseline. Create separate rules by supplier, bill, and currency. In follow-up tasks, use `报价|交期` to specify the deliverables to verify; keyword matches are only evidence, and completion is confirmed by the user. Separate tasks per supplier are recommended.
- Scheduled briefings retain the original model and read-only permissions and can send results to your own private chat. Event monitoring and scheduled tasks both depend on the local app running and unlocked. Mail sync frequency determines alert freshness. Run history keeps the latest 200 runs, and failed pushes can be retried individually. If the other side received a push but no success was returned, a manual retry may deliver it twice.

### Message channels

Add a connection in "Settings → AI & integrations → Message channels". Create one channel per destination conversation. Accounts, channel names, run summaries, and follow-up state are stored locally; secrets and webhook URLs are encrypted by the operating system. Group chats push titles only by default. Choosing summary pushes may include snippets of the original email. External bots receive the content you select, so review the model's data-handling policy before configuring a remote model.

Feishu, WeCom, and QQ support "Scan to connect". Scan with the corresponding mobile app and follow the prompts to create or authorize a bot. If a pairing code appears, send the full instruction in the private chat with the bot you just connected. Review the bot and recipient, then save. QR-connected channels bind to private chats only; before saving, you can adjust the mailbox scope, AI private chat, and push content. Click "Chat" on a configured channel to open the corresponding conversation under "Messages" in the AI tool. Canceling discards credentials waiting to be saved locally; bots already created on the platform must be managed there. Never forward QR codes or pairing codes.

For existing bots and group chats, use "Manual setup".

1. Feishu app bot: enter App ID and App Secret, choose a personal chat and configure the Open ID under this app, or enter a group Chat ID. Enable the bot and grant permissions to send messages and receive private messages to the bot. Configure the long-connection event `im.message.receive_v1` and card callback `card.action.trigger`, then publish and add the bot. For group chats, invite the bot to the group first.
2. WeCom intelligent bot: use API-mode long connections and enter Bot ID, Secret, and your User ID or group Chat ID.
3. QQ: use the QQ Open Platform bot App ID, App Secret, and your user or group OpenID. Sending a private message to the bot first is recommended; proactive messages are subject to platform permissions and quotas. Copy the instruction after the arrow in private chat to operate.
4. Feishu group and WeCom group webhooks support pushing only; use an HTTPS URL that does not additionally require signing. Generic webhooks send JSON via POST with `{title, body}` and do not follow redirects.
5. After saving, you can proactively send a test message. If a channel is referenced by a task, change the destination by removing the binding first or creating a new channel. Disabling a channel does not automatically disable its tasks.
6. Verify the recipient ID of your personal chat. Existing channels keep their original authorization. If removing or re-adding a mailbox invalidates an old binding, click "Use all enabled mailboxes", or reselect mailboxes via "Edit". A channel can show "Connected" even when only the long connection is healthy; that does not mean it is authorized to read mail.
7. Send `查邮件 关键词` (search mail by keyword) or `最新邮件` (latest mail) to query the locally synced inbox, returning up to 5 messages with their mailboxes clearly marked. Within 10 minutes, you can ask follow-ups about the query results, an opened email, or a newly pushed email. With AI private chat enabled, questions and related emails are sent to the configured model. Drafting depends on email-content analysis being allowed and a model being available. Confirmation applies only to the current draft and expires after 10 minutes, or after a restart or reconfiguration. If a send result is marked for verification, check Sent Mail first.

### Automation verification

`npm run test:automation` builds and then runs bot callback simulations and an isolated Electron inbox test. All test data is synthetic; no personal accounts or real group chats are used. Setting the environment variable `ONEMAIL_QR_SMOKE=1` also makes the UI test request temporary QR codes from all three platforms to verify display and switching to manual setup, without scanning or authorizing. Real tenants still need to verify platform permissions, long connections, sending and receiving, and card interactions.

## Run locally

```powershell
npm install
npm run dev
```

Production build:

```powershell
npm run build
npm run dist
```

Output goes to `release/`: the `onemail-Setup-*.exe` installer and `onemail-Portable-*.exe`.

## Updates and releases

The version in `package.json` is authoritative. To build the Windows installer and update metadata:

```powershell
npm run release:win
npm run release:checksums
```

Outputs include `onemail-Setup-<version>-x64.exe`, `onemail-Portable-<version>-x64.exe`, NSIS-compatible `latest.yml`, and `SHA256SUMS.txt`. Create a GitHub Release with the matching version tag and upload the files above along with their `.blockmap` files. In **Settings → About → Check for updates**, the client reads the latest stable Release from `dickpy/onemail`, compares versions, downloads the official installer, verifies its SHA-256, and installs silently.

Installed builds with "Settings → General → Automatically check for updates" enabled check once in the background after launch; portable and development builds can also check manually, but the running portable executable is not replaced automatically.

Full UI and AI regression suites:

```powershell
npm run test:inbox
npm run test:features
```

`test:inbox` covers inbox, replies, drafts, AI, snapshots, privacy, and long-list regressions. `test:features` uses an isolated data directory and a local mock SMTP server to cover info cards, rapid message switching, meeting replies, rules, project quotes, and attachment search. Run `node scripts/card-regression.cjs` with Node 24 to separately check 320 synthetic recognition cases.

## Languages

The interface supports Simplified Chinese and English. Switch in **Settings → General → Language**; the change takes effect immediately and persists with your settings. Tray menus, system notifications, OAuth callback pages, and main-process error messages also follow the selected language.

Translations use `i18next` + `react-i18next`, with resources split by domain under `src/renderer/src/i18n/locales/zh-CN/` and `src/renderer/src/i18n/locales/en-US/` (`common`, `mail`, `compose`, `settings`, `workspace`, `account`); main-process strings live in `src/main/i18n.ts`. Keep the same keys in both Chinese and English resources when adding new strings.

Live regression (start a build with `--remote-debugging-port=9333` first):

```powershell
node scripts/i18n-smoke.cjs
```

## Getting started

1. Choose a provider in Add account or enter the email address for automatic detection. Authorization uses your system browser.
2. Gmail supports Google desktop OAuth when configured, plus app passwords. Outlook and Microsoft 365 support browser and device sign-in. After scanning the QR code, enter the code and confirm on the Microsoft page.
3. Fastmail uses an app password unless a registered client is available. Yahoo and AOL require approved mail access. Zoho US OAuth is experimental. App passwords or authorization codes remain available. Enable IMAP/SMTP first for QQ and NetEase.
4. For self-hosted [Cloud Mail](https://github.com/maillab/cloud-mail), enter the HTTPS site URL, primary mailbox and site password. Inbox and Sent sync up to 200 recent messages each per pass. Sign in again when the session expires. Sites requiring interactive bot checks are currently unsupported.
5. Configure public client IDs under Settings → Privacy → OAuth or supply ONEMAIL_GOOGLE_CLIENT_ID, ONEMAIL_MICROSOFT_CLIENT_ID, ONEMAIL_FASTMAIL_CLIENT_ID, ONEMAIL_YAHOO_CLIENT_ID, ONEMAIL_AOL_CLIENT_ID or ONEMAIL_ZOHO_CLIENT_ID at build time. Keep client secrets out of desktop builds.
6. Enter an API key under Settings → AI to enable email highlights, dynamic replies, drafts, translation, daily briefings, and smart classification. You can configure separate models for classification, summaries, analysis, and drafting, plus a daily token budget and maximum concurrency.

The installer creates an `onemail` shortcut in the Windows "Send to" menu; select files to start a new email with attachments.

The repository includes a disabled "Demo Account" that is excluded from the unified inbox and unread counts by default. You can remove it in "Settings → Accounts".

Passwords are encrypted with Electron `safeStorage` and stored locally under `%APPDATA%\onemail-windows\data`.

## Keyboard shortcuts

| Action | Default |
|---|---|
| New email | `Ctrl+N` |
| Search / command palette | `Ctrl+K` |
| Settings | `Ctrl+,` |
| Sync | `F5` |
| Reply | `Ctrl+R` |
| Reply all | `Ctrl+Shift+R` |
| Forward | `Ctrl+Shift+F` |
| Archive | `Ctrl+Shift+A` |
| Delete | `Delete` |
| Star | `Ctrl+Shift+L` |
| Pin | `Ctrl+Shift+P` |
| Previous / next message | `K` / `J` |

You can change these in Settings → Keyboard shortcuts.

The message list supports multi-select, hover quick actions, and dragging to labels, folders, or archive. Archive and delete offer a 7-second undo, and multi-select approvals list each email so you can exclude any of them. Attachments support preview, download all, and dragging directly out of the attachment chip.

## Search syntax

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

Global search also accepts natural language, for example "find all invoices received last month" or "which customers have not replied to me for more than three days". Times, senders, contracts, attachments, and waiting states that can be resolved locally are handled offline first; more complex descriptions are converted into structured conditions. Results show their account scope, and enabling server-side cloud search does not widen the current workspace.

## MCP

In Settings → MCP, turn on "Enable MCP server" and onemail starts MCP automatically at launch, showing "Running / Not running" and the actual endpoint on the page. You can also start or stop it manually; the standard Streamable HTTP endpoint is `http://127.0.0.1:8765/mcp`. It provides:

- `list_accounts`
- `list_mail`
- `search_mail`
- `read_mail`
- `archive_mail` / `delete_mail` / `mark_read` / `star_mail` / `pin_mail`
- `label_mail` / `snooze_mail` / `draft_mail` / `send_mail`

Write operations request approval in the onemail window by default; bulk operations show a per-email list and the current account. Each agent session uses a dedicated temporary MCP endpoint that is scoped to that session's accounts and expires immediately when the session ends.

Clicking "One-click setup for Codex" starts MCP and writes the following configuration to `%USERPROFILE%\.codex\config.toml` (or the directory set in `CODEX_HOME`); restart Codex to apply it:

```toml
[mcp_servers.onemail]
url = "http://127.0.0.1:8765/mcp"
```

If your Claude Code version supports only stdio, connect through a bridge script:

```toml
[mcp_servers.onemail]
command = "node"
args = ["<repo>\\scripts\\onemail-mcp-bridge.mjs"]
```

## AI agent and intelligent features

Click "Mail assistant" in the top-right corner of the window to open the panel. The panel supports three engines:

- **Built-in**: uses the current provider from Settings → AI, calls onemail tools directly, and can search, read, archive, pin, draft, and send.
- **Codex**: runs the local `codex exec`; when MCP is enabled, `mcp_servers.onemail` is injected automatically for reading and writing mail.
- **Claude**: runs the local `claude -p`; when MCP is enabled, onemail tools are injected via `--mcp-config`. Claude Code must be installed and signed in first.

External engines require the server to be enabled under Settings → MCP first. When "On-device models only" is selected, or a local model is assigned to the current account, Codex and Claude engines are disabled and mailbox tools are not exposed to external processes. Write operations follow the MCP approval settings.

Other intelligent features:

- **Email highlights**: extract requests, deadlines, and amounts; only evidence found verbatim in the source is kept, and clicking evidence highlights it in the original email.
- **Reply suggestions**: generate suitable reply intents for the current email, with custom intents also available. Inline replies and the full compose window share the same draft.
- **Composer AI**: rewrite, shorten, make more formal, or translate, including edits to selected text only; changes show a before/after diff first and can be reverted after accepting.
- **Daily briefing**: an actionable list for the past 24 hours, with coverage counts and truncation status visible; open the source, reply directly, add to calendar, or postpone reminders.
- **Smart classification**: when enabled in Settings → AI, syncing batches messages into Primary / Updates / Promotions / Social / Subscriptions / Receipts / Forums; right-click "Classify as" to correct a result, and corrections are fed back to later classifications as few-shot examples.
- **Conversation history**: the clock button in the Agent panel header switches among the 20 most recent sessions.
- **Privacy and cost**: local mode forces loopback-only providers; each account can use its own local model; optional writing-style reference based on the 5 most recent sent emails; token budgets, concurrency, request cancellation, retries for transient failures, and 30-minute result caching are enforced by the main process.

Design notes and verification scripts for the agent, classification, briefings, and responsive UI are in `docs/design/agent-ui-notes.md`.

## Project structure

```
src/main/        Electron main process, IMAP/Gmail/Graph, SQLite, AI runtime, MCP
src/preload/     contextBridge API
src/renderer/    React UI
docs/            Reverse-engineering notes
```

Key implementation entry points:

- `src/main/aiRuntime.ts`: local model restrictions, cancellation, concurrency, budgets, retries, and caching.
- `src/main/intelligence.ts`: email highlights, 24-hour briefings, and natural-language search conversion.
- `src/main/mailActions.ts`: real-result verification for multi-account archive, delete, move, and flag actions.
- `src/renderer/src/components/MailView.tsx`: virtualized list, task filters, bulk actions, and drag-and-drop.
- `src/renderer/src/components/InlineReply.tsx`: inline replies, dynamic intents, saving, and send preview.

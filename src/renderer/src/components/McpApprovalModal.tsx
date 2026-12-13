import { Bot, Check, ShieldAlert, X } from 'lucide-react'
import { useApp } from '../store'

const labels: Record<string, string> = {
  archive_mail: '归档邮件',
  delete_mail: '删除邮件',
  mark_read: '标记已读',
  star_mail: '星标邮件',
  pin_mail: '置顶邮件',
  label_mail: '修改标签',
  snooze_mail: '延后邮件',
  send_mail: '发送邮件'
}

export function McpApprovalModal() {
  const approval = useApp((state) => state.mcpApproval)
  const setApproval = useApp((state) => state.setMcpApproval)
  if (!approval) return null
  const decide = async (approved: boolean) => {
    await window.onemail.resolveMcpApproval(approval.id, approved)
    setApproval(null)
  }
  return (
    <div className="modal-backdrop">
      <div className="modal small">
        <div className="modal-head">
          <Bot size={17} className="faint" />
          <h2>AI 请求执行操作</h2>
          <span className="spacer" />
          <button className="icon-button" onClick={() => void decide(false)}><X size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="banner" style={{ borderColor: 'color-mix(in srgb, var(--orange) 40%, var(--border))' }}>
            <ShieldAlert size={16} style={{ color: 'var(--orange)', flex: '0 0 auto' }} />
            <div>
              <b>{labels[approval.tool] ?? approval.tool}</b>
              <div style={{ marginTop: 4 }}>{approval.summary}</div>
            </div>
          </div>
          <pre className="mono" style={{ fontSize: 10.5, overflow: 'auto', maxHeight: 160, background: 'var(--content-soft)', padding: 10, borderRadius: 8 }}>
            {JSON.stringify(approval.args, null, 2)}
          </pre>
          <p className="muted" style={{ fontSize: 12 }}>
            这是由本机 MCP 客户端发起的请求。只有你在这里批准后，onemail 才会执行。
          </p>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={() => void decide(false)}>拒绝</button>
          <span className="spacer" />
          <button className="btn primary" onClick={() => void decide(true)}><Check size={14} /> 批准</button>
        </div>
      </div>
    </div>
  )
}

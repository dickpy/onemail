import { Bot, Check, ShieldAlert, X } from 'lucide-react'
import { useApp } from '../store'
import { useState } from 'react'
import type { McpApproval } from '../../../shared/types'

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
  if (!approval) return null
  return <Approval key={approval.id} approval={approval}/>
}

function Approval({approval}:{approval:McpApproval}) {
  const [selected,setSelected] = useState(approval.items?.map(item => item.id) ?? [])
  const [busy,setBusy] = useState(false)
  const decide = async (approved: boolean) => {
    if (busy) return
    setBusy(true)
    try { await window.onemail.resolveMcpApproval(approval.id, approved, selected) }
    finally { setBusy(false) }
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
          {!!approval.items?.length && <div className="approval-list">
            <p>已选 {selected.length} / {approval.items.length} 封</p>
            {approval.items.map(item => <label key={item.id}>
              <input type="checkbox" checked={selected.includes(item.id)} onChange={event =>
                setSelected(event.target.checked ? [...selected,item.id] : selected.filter(id => id !== item.id))}/>
              <span>{item.subject || '无主题'}<small>{item.sender} · {item.account}</small></span>
            </label>)}
          </div>}
          {approval.args.body != null && <p style={{whiteSpace:'pre-wrap'}}>{String(approval.args.body)}</p>}
          <details><summary>操作详情</summary><pre className="mono">{JSON.stringify(approval.args,null,2)}</pre></details>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={() => void decide(false)}>拒绝</button>
          <span className="spacer" />
          <button className="btn primary" disabled={busy || (!!approval.items?.length && !selected.length)} onClick={() => void decide(true)}><Check size={14} /> 批准</button>
        </div>
      </div>
    </div>
  )
}

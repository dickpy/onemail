import { Bot, Check, ShieldAlert, X } from 'lucide-react'
import { useApp } from '../store'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { McpApproval } from '../../../shared/types'

const tools = ['archive_mail','delete_mail','mark_read','star_mail','pin_mail','label_mail','snooze_mail','send_mail'] as const

export function McpApprovalModal() {
  const approval = useApp((state) => state.mcpApproval)
  if (!approval) return null
  return <Approval key={approval.id} approval={approval}/>
}

function Approval({approval}:{approval:McpApproval}) {
  const { t } = useTranslation()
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
          <h2>{t('common.mcp.title')}</h2>
          <span className="spacer" />
          <button className="icon-button" onClick={() => void decide(false)}><X size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="banner" style={{ borderColor: 'color-mix(in srgb, var(--orange) 40%, var(--border))' }}>
            <ShieldAlert size={16} style={{ color: 'var(--orange)', flex: '0 0 auto' }} />
            <div>
              <b>{tools.includes(approval.tool as typeof tools[number]) ? t(`common.mcp.tools.${approval.tool}`) : approval.tool}</b>
              <div style={{ marginTop: 4 }}>{approval.summary}</div>
            </div>
          </div>
          {!!approval.items?.length && <div className="approval-list">
            <p>{t('common.mcp.selected', { selected: selected.length, total: approval.items.length })}</p>
            {approval.items.map(item => <label key={item.id}>
              <input type="checkbox" checked={selected.includes(item.id)} onChange={event =>
                setSelected(event.target.checked ? [...selected,item.id] : selected.filter(id => id !== item.id))}/>
              <span>{item.subject || t('common.mcp.noSubject')}<small>{item.sender} · {item.account}</small></span>
            </label>)}
          </div>}
          {approval.args.body != null && <p style={{whiteSpace:'pre-wrap'}}>{String(approval.args.body)}</p>}
          <details><summary>{t('common.mcp.details')}</summary><pre className="mono">{JSON.stringify(approval.args,null,2)}</pre></details>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={() => void decide(false)}>{t('common.mcp.deny')}</button>
          <span className="spacer" />
          <button className="btn primary" disabled={busy || (!!approval.items?.length && !selected.length)} onClick={() => void decide(true)}><Check size={14} /> {t('common.mcp.approve')}</button>
        </div>
      </div>
    </div>
  )
}

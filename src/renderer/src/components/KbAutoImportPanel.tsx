import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowRight, Check, Edit3, FileText, Folder, Loader2, Paperclip, Plus, RefreshCw, Trash2, X,
} from 'lucide-react'
import type {
  Account, KbAutoImportConfig, KbAutoImportRule, KbAutoImportState, KbCategory, KbDocument,
} from '../../../shared/types'

const EXT_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: '全部支持类型' },
  { value: 'pdf', label: 'PDF' },
  { value: 'docx', label: 'Word' },
  { value: 'xlsx', label: 'Excel' },
  { value: 'pptx', label: 'PPT' },
  { value: 'md', label: 'Markdown' },
  { value: 'txt', label: 'TXT' },
  { value: 'csv', label: 'CSV' },
  { value: 'html', label: 'HTML' },
  { value: 'json', label: 'JSON' },
]

const GROUP_EXTENSIONS: Record<string, string[]> = {
  pdf: ['pdf'],
  docx: ['docx'],
  xlsx: ['xlsx'],
  pptx: ['pptx'],
  md: ['md', 'markdown'],
  txt: ['txt'],
  csv: ['csv'],
  html: ['html', 'htm'],
  json: ['json'],
}

function selectedGroup(rule: KbAutoImportRule): string {
  if (!rule.extensions.length) return ''
  for (const [key, values] of Object.entries(GROUP_EXTENSIONS)) {
    if (rule.extensions.length === values.length && values.every(v => rule.extensions.includes(v))) return key
  }
  return rule.extensions[0]
}

function newRule(category = '邮件附件'): KbAutoImportRule {
  return {
    id: crypto.randomUUID(),
    name: '',
    enabled: true,
    accountIds: [],
    fromContains: '',
    subjectContains: '',
    excludeContains: '',
    extensions: [],
    category,
    tags: ['邮件附件'],
  }
}

function summarizeRule(rule: KbAutoImportRule, accounts: Account[], zh: boolean): string {
  const parts: string[] = []
  parts.push(rule.accountIds.length
    ? rule.accountIds.map(id => accounts.find(a => a.id === id)?.email || id).join('、')
    : (zh ? '全部邮箱账户' : 'All accounts'))
  if (rule.fromContains) parts.push(`${zh ? '发件人' : 'From'}: ${rule.fromContains}`)
  if (rule.subjectContains) parts.push(`${zh ? '主题' : 'Subject'}: ${rule.subjectContains}`)
  const ext = selectedGroup(rule)
  parts.push(EXT_OPTIONS.find(item => item.value === ext)?.label || rule.extensions.join(',').toUpperCase())
  if (rule.excludeContains) parts.push(`${zh ? '排除' : 'Exclude'}: ${rule.excludeContains}`)
  return parts.join(' · ')
}

export function KbAutoImportPanel({ zh, categories, accounts, mailDocs, onOpenDoc, onOpenMail, onDataChanged, onBrowseMailDocs }: {
  zh: boolean
  categories: KbCategory[]
  accounts: Account[]
  mailDocs: KbDocument[]
  onOpenDoc: (id: string) => void
  onOpenMail: (messageId: string) => void
  onDataChanged: () => void
  onBrowseMailDocs: () => void
}) {
  const t2 = useCallback((cn: string, en: string) => (zh ? cn : en), [zh])
  const [state, setState] = useState<KbAutoImportState>()
  const [scanDays, setScanDays] = useState(7)
  const [busy, setBusy] = useState(false)
  const [scanResult, setScanResult] = useState('')
  const [errorText, setErrorText] = useState('')
  const [editing, setEditing] = useState<KbAutoImportRule | undefined>()
  const [tagDraft, setTagDraft] = useState('')

  const load = useCallback(async () => {
    try { setState(await window.onemail.kbAutoImportGet()) }
    catch (err) { console.error(err) }
  }, [])

  useEffect(() => {
    void load()
    return window.onemail.onEvent(event => {
      if (event.type === 'kb-library-changed') void load()
    })
  }, [load])

  const persist = async (config: KbAutoImportConfig) => {
    try {
      const next = await window.onemail.kbAutoImportSave(config)
      setState(next)
      return true
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err))
      return false
    }
  }

  const toggleMaster = async (enabled: boolean) => {
    if (!state) return
    const rules = enabled && state.rules.length
      ? state.rules.map((rule, index) => index === 0 ? { ...rule, enabled: true } : rule)
      : state.rules
    await persist({ enabled, rules })
  }

  const saveRule = async () => {
    if (!state || !editing) return
    const category = editing.category.trim()
    if (!category) {
      setErrorText(t2('请选择或填写目标分类目录', 'Choose or enter a target category'))
      return
    }
    const clean: KbAutoImportRule = {
      ...editing,
      name: editing.name.trim() || `${category}附件收集`,
      category,
      tags: [...new Set([...(editing.tags || []), ...(tagDraft ? [tagDraft.trim()] : [])].filter(Boolean))],
    }
    const exists = state.rules.some(rule => rule.id === clean.id)
    const rules = exists ? state.rules.map(rule => rule.id === clean.id ? clean : rule) : [...state.rules, clean]
    if (await persist({ enabled: true, rules })) {
      setEditing(undefined)
      setTagDraft('')
      setErrorText('')
      onDataChanged()
    }
  }

  const runScan = async (days: number) => {
    if (busy) return
    setBusy(true)
    setScanResult('')
    setErrorText('')
    try {
      const result = await window.onemail.kbAutoImportScan(days)
      await load()
      onDataChanged()
      setScanResult(t2(
        `扫描完成：检查 ${result.scannedMessages} 封带附件邮件，新导入 ${result.imported} 个，已存在 ${result.duplicates} 个，跳过 ${result.skipped} 个${result.errors ? `，失败 ${result.errors} 个` : ''}。`,
        `Scanned ${result.scannedMessages} emails: ${result.imported} imported, ${result.duplicates} existing, ${result.skipped} skipped, ${result.errors} failed.`
      ))
    } catch (err) {
      setScanResult(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="kb-auto-import" data-testid="kb-auto-import-panel">
      {errorText && <div className="kb-banner" role="alert"><div>{errorText}</div><button type="button" className="kb-icon-btn" onClick={() => setErrorText('')}><X size={14} /></button></div>}
      <div className="kb-ai-hero">
        <div className="kb-ai-hero-icon"><Paperclip size={22} /></div>
        <div className="kb-ai-hero-text">
          <h3>{t2('邮件附件自动入库', 'Automatic mail attachment import')}</h3>
          <p>{t2('开启后，新收到符合条件的邮件附件会自动下载并去重入库；可随时回填历史邮件附件。', 'Automatically download and deduplicate matching attachments from new emails, or backfill existing ones.')}</p>
        </div>
        <label className="kb-ai-switch">
          <input type="checkbox" checked={Boolean(state?.enabled)} onChange={e => void toggleMaster(e.target.checked)} />
          <span>{state?.enabled ? t2('已开启', 'Enabled') : t2('未开启', 'Disabled')}</span>
        </label>
      </div>

      <div className="kb-ai-card">
        <div className="kb-ai-card-head">
          <b>{t2('收集规则', 'Collection rules')}</b>
          <span className="kb-ai-muted">{state?.rules.filter(r => r.enabled).length || 0} / {state?.rules.length || 0} {t2('启用', 'active')}</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="kb-btn sm primary" onClick={() => { setEditing(newRule(categories.find(c => c.name === '邮件附件')?.name || categories[0]?.name || '邮件附件')); setTagDraft('') }}>
            <Plus />{t2('新建规则', 'New rule')}
          </button>
        </div>
        {state?.rules.map(rule => (
          <div key={rule.id} className={`kb-ai-rule${rule.enabled ? '' : ' off'}`} data-rule-id={rule.id}>
            <label className="kb-ai-toggle" title={t2('启用/停用规则', 'Enable / disable rule')}>
              <input
                type="checkbox"
                checked={rule.enabled}
                onChange={async e => {
                  if (!state) return
                  await persist({ enabled: state.enabled, rules: state.rules.map(r => r.id === rule.id ? { ...r, enabled: e.target.checked } : r) })
                }}
              />
            </label>
            <div className="kb-ai-rule-body">
              <div className="kb-ai-rule-title">
                <b>{rule.name || rule.category || t2('未命名规则', 'Unnamed rule')}</b>
                <span className="kb-ai-cat-chip"><Folder size={11} />{rule.category || t2('未分类', 'Uncategorized')}</span>
              </div>
              <div className="kb-ai-rule-meta">{summarizeRule(rule, accounts, zh)}</div>
              {rule.tags.length > 0 && (
                <div className="kb-ai-rule-tags">{rule.tags.map(tag => <span key={tag} className="kb-mini-tag">{tag}</span>)}</div>
              )}
            </div>
            <div className="kb-ai-rule-ops">
              <button type="button" className="kb-icon-btn" title={t2('编辑规则', 'Edit rule')} onClick={() => { setEditing({ ...rule }); setTagDraft('') }}><Edit3 size={14} /></button>
              <button
                type="button"
                className="kb-icon-btn"
                title={t2('删除规则', 'Delete rule')}
                onClick={() => {
                  if (!state) return
                  void persist({ enabled: state.enabled, rules: state.rules.filter(r => r.id !== rule.id) })
                }}
              ><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
        {state && !state.rules.length && <div className="kb-ai-empty-line">{t2('暂无规则，点击右上角「新建规则」添加。', 'No rules yet. Create one to start collecting.')}</div>}
      </div>

      <div className="kb-ai-card">
        <div className="kb-ai-card-head">
          <b>{t2('回填历史邮件附件', 'Backfill existing mail attachments')}</b>
          <span style={{ flex: 1 }} />
          <select className="kb-select" style={{ height: 29, fontSize: 12 }} value={scanDays} onChange={e => setScanDays(Number(e.target.value))}>
            <option value={1}>{t2('最近 1 天', 'Last 1 day')}</option>
            <option value={7}>{t2('最近 7 天', 'Last 7 days')}</option>
            <option value={30}>{t2('最近 30 天', 'Last 30 days')}</option>
            <option value={90}>{t2('最近 90 天', 'Last 90 days')}</option>
          </select>
          <button type="button" className="kb-btn sm" disabled={busy} onClick={() => void runScan(scanDays)}>
            {busy ? <Loader2 className="kb-spin" /> : <RefreshCw />}{busy ? t2('扫描导入中…', 'Scanning…') : t2('立即扫描导入', 'Scan now')}
          </button>
        </div>
        {scanResult && <div className="kb-ai-scan-result" data-testid="kb-auto-scan-result">{scanResult}</div>}
        {state && (
          <div className="kb-ai-stats">
            <span>{t2(`累计自动导入 ${state.importedCount} 个附件`, `${state.importedCount} attachments imported`)}</span>
            {state.lastRunAt && <span>{t2('上次运行', 'Last run')}: {new Date(state.lastRunAt).toLocaleString(zh ? 'zh-CN' : 'en-US')}</span>}
          </div>
        )}
      </div>

      {!!state?.recent.length && (
        <div className="kb-ai-card">
          <div className="kb-ai-card-head">
            <b>{t2('最近入库记录', 'Recent activity')}</b>
            <span className="kb-ai-muted">{state.recent.length}</span>
          </div>
          <div className="kb-ai-records">
            {state.recent.slice(0, 20).map(item => (
              <div key={item.id} className={`kb-ai-record ${item.status}`}>
                <FileText size={14} />
                <div className="kb-ai-record-text">
                  <div className="kb-ai-record-name">{item.filename}</div>
                  <div className="kb-ai-record-sub">
                    {item.reason || `${item.from} · ${item.subject}`}
                  </div>
                </div>
                <span className={`kb-ai-record-badge ${item.status}`}>
                  {item.status === 'imported' ? t2('已入库', 'Imported') : item.status === 'skipped' ? t2('已跳过', 'Skipped') : t2('失败', 'Failed')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="kb-ai-card">
        <div className="kb-ai-card-head">
          <b>{t2('已收集的邮件附件', 'Collected mail attachments')}</b>
          <span className="kb-ai-muted">{mailDocs.length}</span>
          <span style={{ flex: 1 }} />
          <button type="button" className="kb-btn sm" onClick={() => onBrowseMailDocs()}>{t2('在文档列表中查看全部', 'Browse all in library')}<ArrowRight size={12} /></button>
        </div>
        {mailDocs.length ? (
          <div className="kb-ai-doc-list">
            {mailDocs.slice(0, 30).map(doc => (
              <div key={doc.id} className="kb-ai-doc-item">
                <span className="kb-badge sm">{doc.ext.toUpperCase().slice(0, 4)}</span>
                <button type="button" className="kb-ai-doc-open" onClick={() => onOpenDoc(doc.id)}>
                  <b>{doc.name}</b>
                  <small>{doc.sourceMail ? `${doc.sourceMail.from} · ${doc.sourceMail.subject}` : doc.category}</small>
                </button>
                {doc.sourceMail?.messageId && (
                  <button type="button" className="kb-btn sm" title={t2('打开来源邮件', 'Open source email')} onClick={() => onOpenMail(doc.sourceMail!.messageId)}>
                    {t2('原邮件', 'Source mail')}<ArrowRight size={11} />
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="kb-ai-empty-line">{t2('还没有自动收集到附件。开启上方开关后新邮件附件会自动入库，也可以先点击「立即扫描导入」回填历史邮件。', 'No attachments collected yet. Turn on the switch for new mail or scan existing mail now.')}</div>
        )}
      </div>

      {editing && createPortal(
        <div className="kb-modal-backdrop kb-ai-portal" style={{ zIndex: 600 }} onMouseDown={e => { if (e.target === e.currentTarget) setEditing(undefined) }}>
            <div className="kb-modal-card kb-ai-modal" role="dialog" aria-modal="true" aria-label={t2('收集规则设置', 'Rule settings')} onMouseDown={e => e.stopPropagation()}>
              <div className="kb-modal-head">
                <div>
                  <h3>{t2('邮件附件收集规则', 'Mail attachment rule')}</h3>
                  <p>{t2('满足条件的非内联邮件附件将自动保存到指定分类。', 'Matching non-inline attachments are saved into the target category.')}</p>
                </div>
                <button type="button" className="kb-icon-btn" onClick={() => setEditing(undefined)}><X /></button>
              </div>
              <div className="kb-modal-body kb-ai-form">
                <label className="kb-field">
                  <span className="kb-field-label">{t2('规则名称', 'Rule name')}</span>
                  <input className="kb-input" value={editing.name} placeholder={t2('例如：客户合同附件自动归档', 'e.g. Customer contracts')} onChange={e => setEditing({ ...editing, name: e.target.value })} />
                </label>
                <div className="kb-ai-grid-2">
                  <label className="kb-field">
                    <span className="kb-field-label">{t2('目标分类目录', 'Target category')}</span>
                    <input
                      className="kb-input"
                      list="kb-ai-category-list"
                      value={editing.category}
                      placeholder={t2('选择或输入新分类名称', 'Choose or type a category')}
                      onChange={e => setEditing({ ...editing, category: e.target.value })}
                    />
                    <datalist id="kb-ai-category-list">
                      {categories.map(cat => <option key={cat.id} value={cat.name} />)}
                    </datalist>
                  </label>
                  <label className="kb-field">
                    <span className="kb-field-label">{t2('附件格式', 'Attachment format')}</span>
                    <select
                      className="kb-field-select"
                      value={selectedGroup(editing)}
                      onChange={e => {
                        const group = e.target.value
                        setEditing({ ...editing, extensions: group ? (GROUP_EXTENSIONS[group] || [group]) : [] })
                      }}
                    >
                      {EXT_OPTIONS.map(opt => <option key={opt.value || 'all'} value={opt.value}>{opt.label}</option>)}
                    </select>
                  </label>
                </div>
                <div className="kb-field">
                  <span className="kb-field-label">{t2('限定邮箱账户（不选为全部账户）', 'Accounts (empty for all)')}</span>
                  <div className="kb-ai-accounts">
                    {accounts.filter(a => !a.hidden).map(account => {
                      const checked = editing.accountIds.includes(account.id)
                      return (
                        <button
                          type="button"
                          key={account.id}
                          className={`kb-type-chip${checked ? ' on' : ''}`}
                          onClick={() => setEditing({
                            ...editing,
                            accountIds: checked ? editing.accountIds.filter(id => id !== account.id) : [...editing.accountIds, account.id],
                          })}
                        >
                          {checked && <Check size={11} />}{account.email}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div className="kb-ai-grid-2">
                  <label className="kb-field">
                    <span className="kb-field-label">{t2('发件人包含（留空不限）', 'Sender contains (optional)')}</span>
                    <input className="kb-input" value={editing.fromContains} placeholder={t2('姓名或邮箱关键词', 'Name or email keyword')} onChange={e => setEditing({ ...editing, fromContains: e.target.value })} />
                  </label>
                  <label className="kb-field">
                    <span className="kb-field-label">{t2('主题关键词（留空不限）', 'Subject keyword (optional)')}</span>
                    <input className="kb-input" value={editing.subjectContains} placeholder={t2('多个关键词用逗号分隔', 'Comma-separated keywords')} onChange={e => setEditing({ ...editing, subjectContains: e.target.value })} />
                  </label>
                </div>
                <label className="kb-field">
                  <span className="kb-field-label">{t2('排除关键词（主题/发件人/文件名命中即跳过）', 'Exclude keywords (subject, sender or filename)')}</span>
                  <input className="kb-input" value={editing.excludeContains} placeholder={t2('例如：广告, 退订', 'e.g. newsletter, unsubscribe')} onChange={e => setEditing({ ...editing, excludeContains: e.target.value })} />
                </label>
                <div className="kb-field">
                  <span className="kb-field-label">{t2('附加标签', 'Extra tags')}</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}>
                    {editing.tags.map(tag => (
                      <span key={tag} className="kb-mini-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                        {tag}
                        <button type="button" style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', color: 'inherit' }} onClick={() => setEditing({ ...editing, tags: editing.tags.filter(t => t !== tag) })}><X size={10} /></button>
                      </span>
                    ))}
                  </div>
                  <input className="kb-input" value={tagDraft} placeholder={t2('输入标签后回车添加', 'Type a tag and press Enter')} onChange={e => setTagDraft(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && tagDraft.trim()) {
                        e.preventDefault()
                        setEditing({ ...editing, tags: [...new Set([...editing.tags, tagDraft.trim()])] })
                        setTagDraft('')
                      }
                    }} />
                </div>
              </div>
              <div className="kb-modal-foot">
                <button type="button" className="kb-btn" onClick={() => setEditing(undefined)}>{t2('取消', 'Cancel')}</button>
                <button type="button" className="kb-btn primary" onClick={() => void saveRule()}><ArrowRight />{t2('保存规则并开启', 'Save & enable')}</button>
              </div>
            </div>
        </div>,
        document.body
      )}
    </div>
  )
}

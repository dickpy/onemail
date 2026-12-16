import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Folder, Plus, Search, Trash2 } from 'lucide-react'
import type { Folder as MailFolder, Settings } from '../../../../shared/types'
import { report } from '../../mailActions'
import { useApp } from '../../store'
import { ConfirmDialog } from '../PromptDialog'
import { ProviderLogo } from '../ProviderLogo'
import { SettingsCard, Toggle } from './SettingsUI'

export function FolderSettings({ settings, apply }: {
  settings: Settings
  apply: (patch: Partial<Settings>) => void
}) {
  const { t } = useTranslation()
  const accounts = useApp(state => state.accounts)
  const folders = useApp(state => state.folders)
  const [selected, setSelected] = useState(useApp.getState().accountFilter)
  const [query, setQuery] = useState('')
  const [name, setName] = useState('')
  const [removing, setRemoving] = useState<MailFolder>()
  const [busy, setBusy] = useState(false)
  const account = accounts.find(item => item.id === selected) ?? accounts[0]
  if (!account) return null
  const visible = folders.filter(folder => folder.accountId === account.id &&
    `${folder.name} ${folder.path}`.toLowerCase().includes(query.trim().toLowerCase()))

  const setVisibility = (key: string, value: string) => {
    if (!['auto', 'always', 'nonempty', 'more', 'hidden'].includes(value)) return
    apply({ folderVisibility: {
      ...settings.folderVisibility,
      [key]: value as NonNullable<Settings['folderVisibility']>[string]
    } })
  }

  const create = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      await window.onemail.createFolder(account.id, name.trim())
      const next = await window.onemail.listFolders(account.id)
      useApp.setState(state => ({ folders: [...state.folders.filter(item => item.accountId !== account.id), ...next] }))
      setName('')
      setQuery('')
      useApp.getState().toast('success', t('settings.toast.folderCreated'))
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!removing || busy) return
    setBusy(true)
    try {
      await window.onemail.deleteFolder(removing.accountId, removing.path)
      useApp.setState(state => ({
        folders: state.folders.filter(item => item.accountId !== removing.accountId || item.path !== removing.path)
      }))
    } catch (error) {
      report(error)
    } finally {
      setRemoving(undefined)
      setBusy(false)
    }
  }

  return <>
    <div className="folder-toolbar">
      <ProviderLogo email={account.email} provider={account.provider} size={28} />
      <select className="select" aria-label={t('settings.accounts.title')} value={account.id} disabled={busy}
        onChange={event => { setSelected(event.target.value); setQuery(''); setName('') }}>
        {accounts.map(item => <option key={item.id} value={item.id}>{item.email}</option>)}
      </select>
      <label><Search size={14} /><input className="input" value={query} onChange={event => setQuery(event.target.value)}
        placeholder={t('settings.folders.search')} aria-label={t('settings.folders.search')} /></label>
    </div>
    <SettingsCard setting="folders.visibilityTitle" description={t('settings.folders.visibilityHint')}>
      <form className="sc-input-action" data-setting="folders.newName" onSubmit={event => { event.preventDefault(); void create() }}>
        <input className="input" value={name} disabled={busy} placeholder={t('settings.folders.newName')}
          aria-label={t('settings.folders.newName')} onChange={event => setName(event.target.value)} />
        <button className="btn" disabled={busy || !name.trim()}><Plus size={14} />{t('settings.folders.create')}</button>
      </form>
      <div className="folder-settings-list">
        <div className="folder-columns">
          <span>{t('common.nav.folder')}</span><span>{t('settings.folders.sidebarVisibility')}</span>
          <span>{t('settings.folders.sync')}</span>
        </div>
        {visible.map(folder => {
          const key = `${account.id}:${folder.path}`
          const canSync = account.sync === 'imap' && ['spam', 'trash', 'archive', 'custom'].includes(folder.kind)
          const syncRequired = ['inbox', 'sent'].includes(folder.kind) || (folder.kind === 'drafts' && account.sync === 'imap')
          return <div className="folder-columns" key={key}>
            <div className="folder-label" title={folder.path}><Folder size={15}/><span>{folder.name}</span></div>
            {folder.kind === 'custom' ? <select className="select" aria-label={`${folder.name} · ${t('settings.folders.sidebarVisibility')}`}
              value={settings.folderVisibility?.[key] ?? 'auto'}
              onChange={event => setVisibility(key, event.target.value)}>
              <option value="auto">{t('settings.folders.automatic')}</option>
              <option value="always">{t('settings.folders.always')}</option>
              <option value="nonempty">{t('settings.folders.nonempty')}</option>
              <option value="more">{t('settings.folders.underMore')}</option>
              <option value="hidden">{t('settings.folders.hidden')}</option>
            </select> : <span className="folder-fixed">{t('settings.folders.system')}</span>}
            {canSync ? <Toggle ariaLabel={`${folder.name} · ${t('settings.folders.sync')}`} value={settings.folderSync?.[key] !== false}
              onChange={value => apply({ folderSync: { ...settings.folderSync, [key]: value } })} />
              : <span className="folder-fixed">{syncRequired ? t('settings.folders.automatic') : '—'}</span>}
            {folder.kind === 'custom' && <button className="icon-button danger" title={t('common.common.delete')}
              aria-label={`${t('common.common.delete')} ${folder.name}`} disabled={busy} onClick={() => setRemoving(folder)}>
              <Trash2 size={14}/>
            </button>}
          </div>
        })}
        {!visible.length && <p className="sc-note">{t('settings.folders.empty')}</p>}
      </div>
    </SettingsCard>
    {removing && <ConfirmDialog danger title={t('settings.folders.confirmDelete', { name: removing.name })}
      description={account.email} confirmLabel={t('common.common.delete')} onConfirm={remove}
      onCancel={() => { if (!busy) setRemoving(undefined) }} />}
  </>
}

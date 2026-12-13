import { app, dialog, ipcMain, nativeImage } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import type { AttachmentPreview } from '../shared/types'
import { getAccount } from './accounts'
import { getMessage } from './db'
import { gmailDownloadAttachment } from './gmail'
import { graphDownloadAttachment } from './graph'
import { fetchMessage } from './imap'
import { emit } from './events'
import { mainT } from './i18n'

function fileName(name: string) {
  const safe = path.basename(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').replace(/[. ]+$/,'').slice(0,150)
  return safe && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(safe) ? safe : 'attachment'
}

async function prepare(id: string, part: string) {
  let mail = getMessage(id)
  const account = mail && getAccount(mail.accountId)
  if (!mail || !account?.enabled || account.hidden) throw new Error(mainT('err.mailUnavailable'))
  let attachment = mail.attachments?.find(item => item.id === part)
  if (!attachment) throw new Error(mainT('err.attachmentNotFound'))
  const name = fileName(attachment.filename)
  const key = createHash('sha256').update(JSON.stringify([id,part])).digest('hex')
  const dir = path.join(app.getPath('userData'),'attachments',key)
  const file = path.join(dir,name)
  if (fs.existsSync(file)) return file
  fs.mkdirSync(dir,{recursive:true})
  if (account.sync === 'imap' && (!attachment.path || !fs.existsSync(attachment.path))) {
    mail = await fetchMessage(account,mail.folderPath,mail.uid)
    attachment = mail.attachments.find(item => item.id === part)
  }
  let data: Buffer | undefined
  if (attachment?.path && fs.existsSync(attachment.path)) data = await fs.promises.readFile(attachment.path)
  else if (account.sync === 'gmail' && mail.remoteId) data = await gmailDownloadAttachment(account,mail.remoteId,part)
  else if (account.sync === 'graph' && mail.remoteId) data = await graphDownloadAttachment(account,mail.remoteId,part)
  if (!data) throw new Error(mainT('err.attachmentUnreadable'))
  const temp = `${file}.${crypto.randomUUID()}.tmp`
  await fs.promises.writeFile(temp,data)
  await fs.promises.rename(temp,file)
  return file
}

async function preview(id:string, part:string): Promise<AttachmentPreview> {
  const file = await prepare(id,part)
  const ext = path.extname(file).toLowerCase()
  const size = (await fs.promises.stat(file)).size
  if (size <= 24 * 1024 * 1024) {
    if (/\.(jpg|jpeg|png|gif|webp|bmp)$/.test(ext)) {
      const data = await fs.promises.readFile(file)
      return { kind:'image', content:`data:image/${ext.slice(1)};base64,${data.toString('base64')}` }
    }
    if (ext === '.pdf') {
      const data = await fs.promises.readFile(file)
      return { kind:'pdf', content:data.toString('base64') }
    }
    if (size < 1_000_000 && /\.(txt|csv|log|md|json|ics|xml)$/.test(ext)) {
      return {kind:'text',content:await fs.promises.readFile(file,'utf8')}
    }
  }
  return {kind:'other',content:''}
}

async function copyUnique(file: string, directory: string) {
  const {name,ext} = path.parse(file)
  for (let i = 0; ; i++) {
    const target = path.join(directory,`${name}${i ? ` (${i})` : ''}${ext}`)
    try {
      await fs.promises.copyFile(file,target,fs.constants.COPYFILE_EXCL)
      return
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
}

export function registerAttachments() {
  ipcMain.handle('mail:attachment',(_event,id:string,part:string) => prepare(id,part))
  ipcMain.handle('attachment:preview',(_event,id:string,part:string) => preview(id,part))
  ipcMain.handle('attachment:download',async (_event,id:string,parts:string[]) => {
    const result = await dialog.showOpenDialog({title: mainT('dialog.attachmentDir'), properties:['openDirectory','createDirectory']})
    if (result.canceled || !result.filePaths.length) return 0
    let count = 0
    for (const part of new Set(parts)) {
      try {
        await copyUnique(await prepare(id,part),result.filePaths[0])
        count++
      } catch (error) {
        throw new Error(mainT('err.savedAttachments', { count, error: error instanceof Error ? error.message : String(error) }))
      }
    }
    return count
  })
  ipcMain.on('attachment:drag',async (event,id:string,part:string) => {
    try {
      const file = await prepare(id,part)
      const icon = nativeImage.createFromPath(path.join(__dirname,'../../resources/icon.png')).resize({width:32})
      if (!event.sender.isDestroyed()) event.sender.startDrag({file,icon})
    } catch (error) {
      emit({type:'toast',payload:{kind:'error',text:String(error)}})
    }
  })
}

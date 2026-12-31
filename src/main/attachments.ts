import { dialog, ipcMain, nativeImage } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import type { Attachment, AttachmentPreview, MessageDetail } from '../shared/types'
import { contentIdReferences, normalizeContentId, replaceContentIdImages } from '../shared/inlineImages'
import { getAccount } from './accounts'
import { getMessage } from './db'
import { cloudAttachment } from './cloudMail'
import { gmailDownloadAttachment } from './gmail'
import { graphDownloadAttachment } from './graph'
import { ewsDownloadAttachment } from './ews'
import { downloadPart, fetchMessage } from './imap'
import { cachedAttachment } from './attachmentText'
import { previewOfficeDocument } from './documentPreview'
import { emit } from './events'
import { mainT } from './i18n'

const MAX_INLINE_IMAGE_BYTES = 24 * 1024 * 1024
const IMAGE_MIME_BY_EXTENSION: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml'
}

export function fileName(name: string) {
  const safe = path.basename(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').replace(/[. ]+$/,'').slice(0,150)
  return safe && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(safe) ? safe : 'attachment'
}

export async function prepare(id: string, part: string) {
  let mail = getMessage(id)
  const account = mail && getAccount(mail.accountId)
  if (!mail || !account?.enabled || account.hidden) throw new Error(mainT('err.mailUnavailable'))
  let attachment = mail.attachments?.find(item => item.id === part)
  if (!attachment) throw new Error(mainT('err.attachmentNotFound'))
  const file = cachedAttachment(id,part,fileName(attachment.filename))
  const dir = path.dirname(file)
  if (fs.existsSync(file)) return file
  fs.mkdirSync(dir,{recursive:true})
  if (account.sync === 'imap' && !part.startsWith('part:') && (!attachment.path || !fs.existsSync(attachment.path))) {
    mail = await fetchMessage(account,mail.folderPath,mail.uid)
    attachment = mail.attachments.find(item => item.id === part)
  }
  let data: Buffer | undefined
  if (attachment?.path && fs.existsSync(attachment.path)) data = await fs.promises.readFile(attachment.path)
  else if (account.sync==='imap' && part.startsWith('part:')) data=await downloadPart(account,mail,part)
  else if (account.sync === 'cloudmail') data = await cloudAttachment(account, part)
  else if (account.sync === 'gmail' && mail.remoteId) data = await gmailDownloadAttachment(account,mail.remoteId,part)
  else if (account.sync === 'graph' && mail.remoteId) data = await graphDownloadAttachment(account,mail.remoteId,part)
  else if (account.sync === 'ews' && part) data = await ewsDownloadAttachment(account, part)
  if (!data) throw new Error(mainT('err.attachmentUnreadable'))
  const temp = `${file}.${crypto.randomUUID()}.tmp`
  await fs.promises.writeFile(temp,data)
  await fs.promises.rename(temp,file)
  return file
}

function inlineImageMime(attachment: Attachment): string | undefined {
  const declared = attachment.contentType.split(';', 1)[0].trim().toLowerCase()
  if (declared.startsWith('image/')) return declared
  return IMAGE_MIME_BY_EXTENSION[path.extname(attachment.filename).toLowerCase()]
}

export async function resolveInlineImages(message: MessageDetail): Promise<MessageDetail> {
  const references = contentIdReferences(message.html)
  if (!references.length || !message.attachments?.length) return message
  const byContentId = new Map<string, Attachment>()
  for (const attachment of message.attachments) {
    const contentId = attachment.contentId ? normalizeContentId(attachment.contentId) : ''
    if (contentId && !byContentId.has(contentId)) byContentId.set(contentId, attachment)
  }
  const images = new Map<string, string>()
  await Promise.all(references.map(async (contentId) => {
    const attachment = byContentId.get(contentId)
    const mime = attachment ? inlineImageMime(attachment) : undefined
    if (!attachment || !mime || attachment.size > MAX_INLINE_IMAGE_BYTES) return
    try {
      const file = await prepare(message.id, attachment.id)
      const data = await fs.promises.readFile(file)
      if (data.length > MAX_INLINE_IMAGE_BYTES) return
      images.set(contentId, `data:${mime};base64,${data.toString('base64')}`)
    } catch (error) {
      console.warn('[inline image]', attachment.filename, error instanceof Error ? error.message : String(error))
    }
  }))
  if (!images.size) return message
  return { ...message, html: replaceContentIdImages(message.html, images) }
}

async function previewFile(file: string): Promise<AttachmentPreview> {
  const ext = path.extname(file).toLowerCase()
  const size = (await fs.promises.stat(file)).size
  if (size <= 24 * 1024 * 1024) {
    if (/\.(jpg|jpeg|png|gif|webp|bmp)$/.test(ext)) {
      const data = await fs.promises.readFile(file)
      const mime = ext === '.jpg' ? 'jpeg' : ext.slice(1)
      return { kind:'image', content:`data:image/${mime};base64,${data.toString('base64')}` }
    }
    if (ext === '.pdf') {
      const data = await fs.promises.readFile(file)
      return { kind:'pdf', content:data.toString('base64') }
    }
    const office = await previewOfficeDocument(file, ext)
    if (office) return office
    if (size < 1_000_000 && /\.(txt|csv|log|md|markdown|json|ics|xml)$/.test(ext)) {
      return {kind:'text',content:await fs.promises.readFile(file,'utf8')}
    }
    if (size < 1_000_000 && /\.html?$/.test(ext)) {
      const raw = await fs.promises.readFile(file,'utf8')
      return { kind: 'document', content: raw }
    }
  }
  return {kind:'other',content:''}
}

async function preview(id:string, part:string): Promise<AttachmentPreview> {
  return previewFile(await prepare(id,part))
}

export async function previewLocalFile(filePath: string): Promise<AttachmentPreview> {
  return previewFile(filePath)
}

export function availableDestination(directory:string, filename:string, reserved = new Set<string>()) {
  const {name,ext}=path.parse(fileName(filename))
  for (let index=0; ;index++) {
    const target=path.join(directory,`${name}${index?` (${index})`:''}${ext}`)
    if (!reserved.has(target.toLowerCase()) && !fs.existsSync(target)) return target
  }
}

export async function copyUnique(file: string, directory: string) {
  const occupied = new Set<string>()
  for (;;) {
    const target = availableDestination(directory,path.basename(file),occupied)
    try {
      await fs.promises.copyFile(file,target,fs.constants.COPYFILE_EXCL)
      return target
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      occupied.add(target.toLowerCase())
    }
  }
}

export function registerAttachments() {
  ipcMain.handle('attachment:batch',async (_event,items:{messageId:string;part:string}[])=>{
    const result=await dialog.showOpenDialog({title:mainT('dialog.attachmentDir'),properties:['openDirectory','createDirectory']})
    const failed:string[]=[]
    let count=0
    if (result.canceled || !result.filePaths[0]) return {cancelled:true,count,failed}
    const unique = new Map(items.map(item => [JSON.stringify([item.messageId, item.part]), item]))
    for (const {messageId,part} of unique.values()) {
      try {
        await copyUnique(await prepare(messageId,part),result.filePaths[0])
        count++
      } catch {
        failed.push(JSON.stringify([messageId,part]))
      }
    }
    return {cancelled:false,count,failed}
  })
  ipcMain.handle('mail:attachment',(_event,id:string,part:string) => prepare(id,part))
  ipcMain.handle('attachment:preview',(_event,id:string,part:string) => preview(id,part))
  ipcMain.handle('files:preview',(_event,filePath:string) => previewLocalFile(filePath))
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

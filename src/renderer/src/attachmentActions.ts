import i18n from './i18n'

async function openWithSystem(file: string | null): Promise<void> {
  if (!file) throw new Error(i18n.t('mail.attachments.openFailed', { error: i18n.t('mail.attachments.unavailable') }))
  const error = await window.onemail.openPath(file)
  if (error) throw new Error(i18n.t('mail.attachments.openFailed', { error }))
}

export async function openMessageAttachment(messageId: string, attachmentId: string): Promise<void> {
  await openWithSystem(await window.onemail.saveAttachment(messageId, attachmentId))
}

export async function openLocalAttachment(filePath: string): Promise<void> {
  await openWithSystem(filePath)
}

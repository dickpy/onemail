import type { Account, Draft } from '../shared/types'
import { getFolders } from './folders'
import { appendMessage, deleteMessages as imapDelete } from './imap'
import { buildDraftRaw } from './smtp'
import { gmailCreateDraft, gmailDeleteDraft, gmailUpdateDraft } from './gmail'
import { graphCreateDraft, graphDelete, graphUpdateDraft } from './graph'

function graphMessage(draft: Draft, account: Account): Record<string, unknown> {
  return {
    subject: draft.subject,
    body: { contentType: 'HTML', content: draft.html || draft.text },
    from: { emailAddress: { address: draft.from || account.email, name: account.fullName || account.displayName } },
    toRecipients: draft.to.map((item) => ({ emailAddress: { address: item.email, name: item.name } })),
    ccRecipients: draft.cc.map((item) => ({ emailAddress: { address: item.email, name: item.name } })),
    bccRecipients: draft.bcc.map((item) => ({ emailAddress: { address: item.email, name: item.name } }))
  }
}

export async function publishDraft(account: Account, draft: Draft): Promise<Draft> {
  if (!account.enabled) return draft
  if (account.sync === 'gmail' && account.oauth) {
    const raw = await buildDraftRaw(account, draft)
    const remoteDraftId = draft.remoteDraftId
      ? await gmailUpdateDraft(account, draft.remoteDraftId, raw)
      : await gmailCreateDraft(account, raw)
    return { ...draft, remoteDraftId, remoteDraftFolder: 'DRAFT' }
  }
  if (account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId)) {
    const remoteDraftId = draft.remoteDraftId
      ? await graphUpdateDraft(account, draft.remoteDraftId, graphMessage(draft, account))
      : await graphCreateDraft(account, graphMessage(draft, account))
    return { ...draft, remoteDraftId, remoteDraftFolder: 'Drafts' }
  }
  const folder = getFolders(account.id).find((item) => item.kind === 'drafts')
  if (!folder) return draft
  if (draft.remoteDraftUid && draft.remoteDraftFolder) {
    try {
      await imapDelete(account, draft.remoteDraftFolder, [draft.remoteDraftUid])
    } catch {
      // an old draft may already be gone
    }
  }
  const raw = await buildDraftRaw(account, draft)
  const result = await appendMessage(account, folder.path, raw, ['\\Draft', '\\Seen'])
  return { ...draft, remoteDraftUid: result?.uid, remoteDraftFolder: folder.path }
}

export async function removeRemoteDraft(account: Account, draft: Draft): Promise<void> {
  if (account.sync === 'gmail' && account.oauth && draft.remoteDraftId) {
    await gmailDeleteDraft(account, draft.remoteDraftId)
    return
  }
  if (account.sync === 'graph' && (account.oauth || account.sharedMailboxOwnerId) && draft.remoteDraftId) {
    await graphDelete(account, [draft.remoteDraftId])
    return
  }
  if (draft.remoteDraftUid && draft.remoteDraftFolder) {
    await imapDelete(account, draft.remoteDraftFolder, [draft.remoteDraftUid])
  }
}

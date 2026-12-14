import { invitationKey, parseInvitation } from '../shared/invitation'
import type { CalendarEvent, CalendarReply, MessageDetail, SendRequest } from '../shared/types'
import { getAccount } from './accounts'
import { getMessage } from './db'
import { mainT } from './i18n'
import { readJson, writeJson } from './store'

interface Version {
  sequence: number
  date: number
  cancelled: boolean
  response?: CalendarReply['response']
}

const responding = new Set<string>()

function invitation(mail: MessageDetail) {
  const event = mail.calendarText && parseInvitation(mail.calendarText, mail.from)
  if (!event) throw new Error(mainT('outbox.invite'))
  const key = invitationKey(mail.accountId, event, mail.id)
  const versions = readJson<Record<string, Version>>('invitations', {})
  const current = versions[key]
  const stale =
    !!current &&
    (current.sequence > event.sequence ||
      (current.sequence === event.sequence && (current.date > mail.date || (current.cancelled && !event.cancelled))))
  return { event, versions, current, stale, key }
}

function messageFor(id: string) {
  const mail = getMessage(id)
  const account = mail && getAccount(mail.accountId)
  if (!mail || !account?.enabled || account.hidden) throw new Error(mainT('err.mailUnavailable'))
  return mail
}

export function syncInvitation(mail: MessageDetail, add = false) {
  if (!mail.calendarText || !parseInvitation(mail.calendarText, mail.from)) {
    if (add) throw new Error(mainT('outbox.invite'))
    return
  }
  const { event, key, versions, current, stale } = invitation(mail)
  if (add && (stale || event.cancelled || event.uncertain)) throw new Error(mainT('outbox.invite'))
  if (stale) return
  if (
    !current ||
    current.sequence < event.sequence ||
    current.date < mail.date ||
    (event.cancelled && !current.cancelled)
  ) {
    versions[key] = {
      sequence: event.sequence,
      date: mail.date,
      cancelled: !!event.cancelled,
      response: current?.sequence === event.sequence ? current.response : undefined
    }
    writeJson('invitations', versions)
  }
  const all = readJson<CalendarEvent[]>('calendar', [])
  const previous = all.find((item) => item.invitationKey === key || item.invitationMessageId === mail.id)
  if (!previous && !add) return
  if (previous && (previous.sequence ?? 0) > event.sequence) return
  if (event.cancelled) {
    if (previous)
      writeJson(
        'calendar',
        all.filter((item) => item.id !== previous.id)
      )
    return
  }
  if (event.uncertain || (previous?.invitationMessageId === mail.id && previous.invitationKey === key)) return
  const updated: CalendarEvent = {
    id: previous?.id || `invite:${key}`,
    accountId: mail.accountId,
    calendarName: mainT('flow.meeting'),
    color: '#7456c5',
    title: event.title || mail.subject,
    start: event.start,
    end: event.end,
    allDay: event.allDay,
    attendees: mail.to,
    organizer: event.organizer,
    location: event.location,
    notes: previous?.notes || mail.text?.slice(0, 2000),
    invitationMessageId: mail.id,
    invitationKey: key,
    sequence: event.sequence,
    invitationDate: mail.date,
    status: previous?.status || 'tentative'
  }
  writeJson('calendar', [...all.filter((item) => item.id !== updated.id), updated])
}

export function inviteStatus(id: string, add = false) {
  const mail = messageFor(id)
  syncInvitation(mail, add)
  const { event, key, current, stale } = invitation(mail)
  const events = readJson<CalendarEvent[]>('calendar', [])
  const added = events.some((item) => item.invitationKey === key)
  const conflict = events.find(
    (item) =>
      item.invitationKey !== key &&
      (!item.accountId || item.accountId === mail.accountId) &&
      item.start < event.end &&
      item.end > event.start &&
      !['cancelled', 'declined'].includes(item.status || '')
  )
  return { added, stale, response: current?.response, conflict: conflict?.title }
}

export function calendarResponse(request: SendRequest, sender: string) {
  if (!request.calendarReply) return
  const { messageId, response } = request.calendarReply
  const mail = messageFor(messageId)
  const { event, stale, key, versions, current } = invitation(mail)
  if (
    mail.accountId !== request.accountId ||
    stale ||
    event.cancelled ||
    event.uncertain ||
    !event.invitationId ||
    event.method !== 'REQUEST' ||
    !event.invitees.includes(sender.toLowerCase()) ||
    !event.organizer ||
    responding.has(key) ||
    request.to.length !== 1 ||
    request.cc.length ||
    request.bcc.length ||
    request.to[0].email.toLowerCase() !== event.organizer.email.toLowerCase() ||
    current?.response === response ||
    !['ACCEPTED', 'DECLINED', 'TENTATIVE'].includes(response)
  ) {
    throw new Error(mainT('outbox.invite'))
  }
  const stamp = (value: number) => new Date(value).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const content =
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//onemail//Mail Calendar//EN',
      'METHOD:REPLY',
      'BEGIN:VEVENT',
      `UID:${event.invitationId}`,
      `DTSTAMP:${stamp(Date.now())}`,
      `SEQUENCE:${event.sequence}`,
      event.recurrenceId,
      `ORGANIZER:mailto:${event.organizer.email}`,
      `ATTENDEE;PARTSTAT=${response}:mailto:${sender}`,
      'END:VEVENT',
      'END:VCALENDAR'
    ]
      .filter(Boolean)
      .join('\r\n') + '\r\n'
  responding.add(key)
  return {
    content,
    release: () => responding.delete(key),
    confirm() {
      const latest = readJson<Record<string, Version>>('invitations', versions)
      if ((latest[key]?.sequence ?? -1) > event.sequence || latest[key]?.cancelled || latest[key]?.date > mail.date)
        return
      latest[key] = { date: mail.date, sequence: event.sequence, cancelled: false, response }
      writeJson('invitations', latest)
      const events = readJson<CalendarEvent[]>('calendar', [])
      const existing = events.find((item) => item.invitationKey === key)
      if (existing) {
        existing.status = response === 'ACCEPTED' ? 'confirmed' : response === 'DECLINED' ? 'declined' : 'tentative'
        writeJson('calendar', events)
      }
    }
  }
}

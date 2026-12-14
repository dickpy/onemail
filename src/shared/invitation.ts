import type { Address, CoreInfoData } from './types'

type Meeting = NonNullable<CoreInfoData['event']>

function readDate(value: string, zone?: string) {
  const match = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/)
  if (!match) return
  const [, year, month, day, hour = '0', minute = '0', second = '0', utc] = match
  const guess = Date.UTC(+year, +month - 1, +day, +hour, +minute, +second)
  if (new Date(guess).getUTCDate() !== +day || +month < 1 || +month > 12 || +hour > 23 || +minute > 59 || +second > 59)
    return
  if (utc) return guess
  if (!zone || !match[4]) return new Date(+year, +month - 1, +day, +hour, +minute, +second).getTime()
  const aliases: Record<string, string> = {
    'China Standard Time': 'Asia/Shanghai',
    'Eastern Standard Time': 'America/New_York',
    'Pacific Standard Time': 'America/Los_Angeles'
  }
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: aliases[zone] || zone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23'
    })
    let candidate = guess
    for (let attempt = 0; attempt < 3; attempt++) {
      const parts = Object.fromEntries(
        formatter.formatToParts(candidate).map((item) => [item.type, Number(item.value)])
      )
      const difference =
        guess - Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
      if (!difference) return candidate
      candidate += difference
    }
  } catch {
    return
  }
}

export function parseInvitation(text: string, sender: Address): Meeting | undefined {
  const unfolded = text.replace(/\r?\n[ \t]/g, '').replace(/\r/g, '')
  const event = unfolded.match(/BEGIN:VEVENT\n([\s\S]*?)END:VEVENT/i)?.[1]
  if (!event || /^METHOD:REPLY$/im.test(unfolded)) return
  const field = (name: string) => event.match(new RegExp(`^${name}(?:;[^:\\n]*)?:(.*)$`, 'mi'))?.[1]?.trim()
  const zone = (key: string) => event.match(new RegExp(`^${key};[^:\\n]*?TZID="?([^":;\\n]+)`, 'mi'))?.[1]
  const timeZone = zone('DTSTART')
  const raw = field('DTSTART') || ''
  const start = readDate(raw, timeZone)
  const allDay = /^\d{8}$/.test(raw)
  const end = readDate(field('DTEND') || '', zone('DTEND') || timeZone)
  const cancelled = /^(?:STATUS:CANCELLED|METHOD:CANCEL)$/im.test(unfolded)
  const organizer = field('ORGANIZER')?.match(/^mailto:([^\s,;<>]+@[^\s,;<>]+)$/i)?.[1]
  const invitees = [...event.matchAll(/^ATTENDEE(?:;[^\n]*)?:mailto:([^\s,;<>]+@[^\s,;<>]+)$/gim)].map((match) =>
    match[1].toLowerCase()
  )
  const title = field('SUMMARY')?.replace(/\\([,;\\])/g, '$1') || ''
  const sequence = Number(field('SEQUENCE') || 0)
  const nextDay = new Date(start ?? 0)
  nextDay.setDate(nextDay.getDate() + 1)
  return {
    title,
    start: start ?? 0,
    end: end ?? (allDay ? nextDay.getTime() : (start ?? 0) + 3600000),
    uncertain: start == null || (field('DTEND') != null && (end == null || end <= start)),
    organizer: organizer ? { name: '', email: organizer } : sender,
    method: organizer ? unfolded.match(/^METHOD:([a-z]+)$/im)?.[1]?.toUpperCase() : undefined,
    invitationId: field('UID'),
    recurrenceId: event.match(/^RECURRENCE-ID[;:][^\n]+$/im)?.[0],
    sequence: Number.isSafeInteger(sequence) ? sequence : 0,
    timeZone: timeZone || (raw.endsWith('Z') ? 'UTC' : undefined),
    cancelled,
    allDay,
    invitees,
    location: field('LOCATION')?.replace(/\\([,;\\])/g, '$1')
  }
}

export function invitationKey(accountId: string, event: Meeting, mailId: string) {
  return JSON.stringify([
    accountId,
    event.invitationId || mailId,
    event.recurrenceId || '',
    event.organizer?.email.toLowerCase()
  ])
}

import type { ComponentType } from 'react'
import {
  Bell,
  BookmarkSimple,
  CalendarBlank,
  ChartBar,
  ClipboardText,
  Clock,
  DownloadSimple,
  EnvelopeSimple,
  FileText,
  FileXls,
  Gauge,
  ListChecks,
  NotePencil,
  PaperPlaneTilt,
  PuzzlePiece,
  Receipt,
  Table,
  Translate,
  Truck,
  UsersThree,
  Wallet,
  WebhooksLogo
} from '@phosphor-icons/react'
import invoiceLogo from '../assets/plugins/invoice.svg'
import todoLogo from '../assets/plugins/todo.svg'
import notesLogo from '../assets/plugins/notes.svg'
import monitorLogo from '../assets/plugins/ai-monitor.svg'
import parcelLogo from '../assets/plugins/parcel.svg'

export type PluginIconWeight = 'thin' | 'light' | 'regular' | 'bold' | 'fill' | 'duotone'

export interface PluginIconProps {
  size?: number
  className?: string
  weight?: PluginIconWeight
}

type PluginGlyph = ComponentType<PluginIconProps>

const ICONS: Record<string, PluginGlyph> = {
  receipt: Receipt,
  list: ListChecks,
  truck: Truck,
  notes: NotePencil,
  activity: Gauge,
  chart: ChartBar,
  users: UsersThree,
  calendar: CalendarBlank,
  languages: Translate,
  file: FileText,
  sheet: FileXls,
  clock: Clock,
  bell: Bell,
  bookmark: BookmarkSimple,
  download: DownloadSimple,
  wallet: Wallet,
  webhook: WebhooksLogo,
  table: Table,
  clipboard: ClipboardText,
  mail: EnvelopeSimple,
  send: PaperPlaneTilt
}

export function pluginIcon(name?: string): PluginGlyph {
  return (name && ICONS[name]) || PuzzlePiece
}

const LOGOS: Record<string, string> = {
  receipt: invoiceLogo,
  list: todoLogo,
  notes: notesLogo,
  activity: monitorLogo,
  truck: parcelLogo
}

export function pluginLogo(name?: string): string | undefined {
  return name ? LOGOS[name] : undefined
}

export function pluginTone(tone?: string): string {
  return tone || 'slate'
}

import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  Bell,
  Bookmark,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Languages,
  ListTodo,
  Mail,
  NotebookPen,
  Puzzle,
  Receipt,
  Send,
  Table2,
  Truck,
  Users,
  Wallet,
  Webhook
} from 'lucide-react'

const ICONS: Record<string, LucideIcon> = {
  receipt: Receipt,
  list: ListTodo,
  chart: ChartColumn,
  users: Users,
  truck: Truck,
  calendar: CalendarDays,
  languages: Languages,
  file: FileText,
  sheet: FileSpreadsheet,
  clock: Clock,
  bell: Bell,
  bookmark: Bookmark,
  download: Download,
  wallet: Wallet,
  webhook: Webhook,
  table: Table2,
  clipboard: ClipboardList,
  mail: Mail,
  send: Send,
  notes: NotebookPen,
  activity: Activity
}

export function pluginIcon(name?: string): LucideIcon {
  return (name && ICONS[name]) || Puzzle
}

export function pluginTone(tone?: string): string {
  return tone || 'slate'
}

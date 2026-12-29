export interface AgentTaskInput {
  id?: string
  name: string
  prompt: string
  time: string
  // Empty days means the first of each month. Otherwise 0 = Sunday.
  days: number[]
  accountId: string
  model?: string
  channelId?: string
  watch?: import('./automation').Watch
  routeId?: string
  notify: boolean
  enabled: boolean
}
export interface AgentTask extends AgentTaskInput {
  id: string
  track?: import('./automation').Tracking
  next: number | null
}
export interface AgentRun {
  id: string
  taskId: string
  name: string
  accountId: string
  started: number
  ended?: number
  status: 'running' | 'done' | 'draft' | 'failed' | 'interrupted'
  delivery?: {routeId:string; title:string; body:string; ok:boolean; error?:string; source?:string}
  hit?: import('./automation').Hit
  skipped?: string
  error?: string
}
export interface TaskState { routes?:import('./automation').Route[];  tasks: AgentTask[]; runs: AgentRun[] }

export function nextRun(schedule: Pick<AgentTaskInput, 'time' | 'days'>, after = Date.now()) {
  const [hour, minute] = schedule.time.split(':').map(Number)
  const now = new Date(after)
  for (let offset = 0; offset <= 32; offset++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute)
    if (date.getTime() <= after) continue
    if (schedule.days.length ? schedule.days.includes(date.getDay()) : date.getDate() === 1) return date.getTime()
  }
  throw new Error('Invalid schedule')
}

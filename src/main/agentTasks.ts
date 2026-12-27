import { ipcMain, Notification, type BrowserWindow } from 'electron'
import { randomUUID } from 'node:crypto'
import { nextRun, type AgentTask, type AgentTaskInput, type TaskState } from '../shared/agentSchedule'
import { activeAccountIds, listAgentMessages, persistNow } from './db'
import { readJson, writeJson, getSettings } from './store'
import { mainT } from './i18n'
import { runScheduledAgent } from './agent'
import { emit } from './events'

function validate(value: AgentTaskInput): AgentTask {
  const invalid = () => { throw new Error(mainT('tasks.invalid')) }
  if (!value || typeof value.name !== 'string' || !value.name.trim() || value.name.length > 80 ||
    typeof value.prompt !== 'string' || !value.prompt.trim() || value.prompt.length > 8000 ||
    typeof value.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.time) ||
    !Array.isArray(value.days) || value.days.length > 7 ||
    value.days.some(day => !Number.isInteger(day) || day < 0 || day > 6) ||
    typeof value.accountId !== 'string' || (value.enabled && value.accountId && !activeAccountIds().includes(value.accountId)) ||
    typeof value.enabled !== 'boolean' || typeof value.notify !== 'boolean' ||
    (value.model !== undefined && typeof value.model !== 'string') ||
    (value.channelId !== undefined && typeof value.channelId !== 'string')) invalid()
  return {
    id: value.id || randomUUID(), name: value.name.trim(), prompt: value.prompt.trim(),
    time: value.time, days: [...new Set(value.days)], accountId: value.accountId,
    model: value.model || undefined, channelId: value.model ? value.channelId : undefined,
    notify: value.notify, enabled: value.enabled, next: value.enabled ? nextRun(value) : null
  }
}

function notify(task: AgentTask, failed: boolean, getWindow: () => BrowserWindow | null) {
  const options = getSettings().notifications
  if (!task.notify || !options.enabled || !Notification.isSupported() ||
    (task.accountId && options.perAccount[task.accountId] === false)) return
  const quiet = options.quietHours
  const now = new Date().toTimeString().slice(0, 5)
  if (quiet.enabled && (quiet.start <= quiet.end ? now >= quiet.start && now < quiet.end :
    now >= quiet.start || now < quiet.end)) return
  const note = new Notification({ title: mainT(failed ? 'tasks.failed' : 'tasks.done'),
    body: options.showPreview ? task.name : 'onemail', silent: !options.sound })
  note.on('click', () => { getWindow()?.show(); getWindow()?.focus() })
  note.show()
}

export function registerAgentTasks(unlocked: () => boolean, getWindow: () => BrowserWindow | null) {
  const data = readJson<TaskState>('agent-tasks', { tasks: [], runs: [] })
  const store = () => {
    writeJson('agent-tasks', data)
    emit({ type: 'agent-tasks', payload: null })
  }
  const guard = (id?: string) => {
    if (!unlocked() || (id && !data.tasks.some(task => task.id === id))) throw new Error(mainT('tasks.invalid'))
    if (id && data.runs.some(run => run.taskId === id && run.status === 'running')) throw new Error(mainT('tasks.busy'))
  }
  if (data.runs.some(run => run.status === 'running')) {
    for (const run of data.runs) if (run.status === 'running') run.status = 'interrupted'
    store()
  }
  async function execute(task: AgentTask) {
    guard(task.id)
    const now = Date.now()
    // Advance before awaiting the agent so missed intervals coalesce and ticks cannot duplicate a run.
    if (task.enabled && task.next !== null && task.next <= now) task.next = nextRun(task, now)
    const run: TaskState['runs'][number] = {
      id: randomUUID(), taskId: task.id, accountId: task.accountId, name: task.name, started: now, status: 'running'
    }
    data.runs.unshift(run)
    data.runs = data.runs.filter((item, index) => index < 200 || item.status === 'running')
    store()
    try {
      await runScheduledAgent(task, run.id)
      const messages = listAgentMessages(run.id, 2, task.accountId ? { accountIds: [task.accountId] } : {})
      const reply = messages.find(item => item.role === 'assistant')
      if (!reply) throw new Error(mainT('err.noText'))
      run.status = reply.content.includes('```onemail-draft') ? 'draft' : 'done'
      persistNow()
    } catch (error) {
      run.status = 'failed'
      run.error = (error instanceof Error ? error.message : String(error)).slice(0, 400)
    } finally {
      run.ended = Date.now()
      store()
    }
    if (unlocked()) notify(task, run.status === 'failed', getWindow)
  }
  const launch = (task: AgentTask) => { void execute(task).catch(error => console.error('[agent-tasks]', error)) }
  ipcMain.handle('agent-tasks:list', () => {
    guard()
    return data
  })
  ipcMain.handle('agent-tasks:save', (_, value: AgentTaskInput) => {
    guard(value.id)
    const task = validate(value)
    if (!value.id) data.tasks.unshift(task)
    else data.tasks = data.tasks.map(old => old.id === value.id ? task : old)
    store()
  })
  ipcMain.handle('agent-tasks:delete', (_, id: string) => {
    guard(id)
    data.tasks = data.tasks.filter(task => task.id !== id)
    data.runs = data.runs.filter(run => run.taskId !== id)
    store()
  })
  ipcMain.handle('agent-tasks:run', (_, id: string) => {
    guard(id)
    const task = data.tasks.find(item => item.id === id)
    if (!task) throw new Error(mainT('tasks.invalid'))
    launch(task)
  })
  setInterval(() => {
    if (!unlocked()) return
    for (const task of data.tasks) {
      if (task.enabled && task.next && task.next <= Date.now() &&
          !data.runs.some(run => run.taskId === task.id && run.status === 'running')) launch(task)
    }
  }, 15000).unref()
}

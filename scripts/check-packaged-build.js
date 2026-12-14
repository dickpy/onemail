const path = require('node:path')
const asar = require('@electron/asar')

const output = process.argv[2] || path.join(__dirname, '..', 'release')
const file = path.resolve(output, 'win-unpacked', 'resources', 'app.asar')
const list = asar.listPackage(file).map(String)
const normalize = (value) => String(value).replace(/^[/\\]/, '').replace(/\//g, '\\')
const mainFile = list.find((item) => String(item).endsWith('\\out\\main\\index.js')) ?? 'out/main/index.js'
const preloadFile = list.find((item) => String(item).endsWith('\\out\\preload\\index.js')) ?? 'out/preload/index.js'
const rendererFile = list.find((item) => /out[\\/]renderer[\\/]assets[\\/]index-.*\.js$/.test(item))
const main = asar.extractFile(file, normalize(mainFile)).toString('utf8')
const preload = asar.extractFile(file, normalize(preloadFile)).toString('utf8')
const renderer = rendererFile ? asar.extractFile(file, normalize(rendererFile)).toString('utf8') : ''
const packagedModules = list.map(normalize)

const result = {
  main: {
    agentStart: main.includes('agent:start'),
    claude: main.includes('runClaudeAgent'),
    classify: main.includes('classifyMail'),
    brief: main.includes('getDailyBrief'),
    mcpCodex: main.includes('--approve-for-me'),
    flow: main.includes('flow:list'),
    attachments: main.includes('attachment:export-csv'),
    savedViews: main.includes('search:saved-save'),
    rules: main.includes('rules:preview') && main.includes('rules:retry') && main.includes('rules:undo'),
    meeting: main.includes('METHOD:REPLY'),
    outbox: main.includes('mail:reschedule')
  },
  preload: {
    agentStart: preload.includes('agent:start'),
    suggestReplies: preload.includes('agent:suggest-replies'),
    dailyBrief: preload.includes('brief:get'),
    flow: preload.includes('flow:list'),
    attachments: preload.includes('attachment:export-csv') && preload.includes('attachment:batch'),
    rules: preload.includes('rules:preview') && preload.includes('rules:apply')
  },
  modules: {
    pdfjsDist: packagedModules.some((item) => item.startsWith('node_modules\\pdfjs-dist\\')),
    mammoth: packagedModules.some((item) => item.startsWith('node_modules\\mammoth\\')),
    workbook: packagedModules.some((item) => item.startsWith('node_modules\\jszip\\'))
  },
  renderer: {
    file: rendererFile,
    agentPanel: renderer.includes('agent-panel'),
    history: renderer.includes('历史会话'),
    smartCategory: renderer.includes('智能分类'),
    dailyBrief: renderer.includes('每日简报'),
    coreInfo: renderer.includes('core-info-card'),
    today: renderer.includes('today-tabs') && renderer.includes('today-view'),
    attachments: renderer.includes('attachment-center'),
    rules: renderer.includes('rule-preview'),
    outbox: renderer.includes('发件箱')
  }
}
console.log(JSON.stringify(result, null, 2))
if (Object.values(result).some(group=>Object.values(group).some(value=>!value))) process.exitCode=1

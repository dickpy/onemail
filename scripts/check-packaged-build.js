const path = require('node:path')
const asar = require('@electron/asar')

const file = path.join(__dirname, '..', 'release', 'win-unpacked', 'resources', 'app.asar')
const list = asar.listPackage(file).map(String)
const normalize = (value) => String(value).replace(/^[/\\]/, '').replace(/\\/g, '/')
const mainFile = list.find((item) => String(item).endsWith('\\out\\main\\index.js')) ?? 'out/main/index.js'
const preloadFile = list.find((item) => String(item).endsWith('\\out\\preload\\index.js')) ?? 'out/preload/index.js'
const rendererFile = list.find((item) => /out[\\/]renderer[\\/]assets[\\/]index-.*\.js$/.test(item))
const main = asar.extractFile(file, normalize(mainFile)).toString('utf8')
const preload = asar.extractFile(file, normalize(preloadFile)).toString('utf8')
const renderer = rendererFile ? asar.extractFile(file, normalize(rendererFile)).toString('utf8') : ''

console.log(JSON.stringify({
  main: {
    agentStart: main.includes('agent:start'),
    claude: main.includes('runClaudeAgent'),
    classify: main.includes('classifyMail'),
    brief: main.includes('getDailyBrief'),
    mcpCodex: main.includes('--approve-for-me')
  },
  preload: {
    agentStart: preload.includes('agent:start'),
    suggestReplies: preload.includes('agent:suggest-replies'),
    dailyBrief: preload.includes('brief:get')
  },
  renderer: {
    file: rendererFile,
    agentPanel: renderer.includes('onemail agent'),
    history: renderer.includes('历史会话'),
    smartCategory: renderer.includes('智能分类'),
    dailyBrief: renderer.includes('每日简报')
  }
}, null, 2))

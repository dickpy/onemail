import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import initSqlJs from 'sql.js'

const dataDir = path.join(os.homedir(), 'AppData', 'Roaming', 'onemail-windows', 'data')
const dbFile = path.join(dataDir, 'mail.sqlite')
const SQL = await initSqlJs({
  locateFile: () => path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm')
})
const db = fs.existsSync(dbFile) ? new SQL.Database(fs.readFileSync(dbFile)) : new SQL.Database()
db.run('DELETE FROM messages')
db.run('DELETE FROM drafts')
db.run('DELETE FROM meta')
fs.writeFileSync(dbFile, Buffer.from(db.export()))
db.close()

const foldersFile = path.join(dataDir, 'folders.json')
if (fs.existsSync(foldersFile)) fs.writeFileSync(foldersFile, '[]')

const settingsFile = path.join(dataDir, 'settings.json')
if (fs.existsSync(settingsFile)) {
  const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'))
  settings.appearance = { ...settings.appearance, theme: 'system' }
  settings.general = { ...settings.general, appLock: false }
  fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2))
}

console.log('cleared', dataDir)

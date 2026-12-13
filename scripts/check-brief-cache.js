const fs = require('node:fs')
const path = require('node:path')
const initSqlJs = require('sql.js')

async function main() {
  const SQL = await initSqlJs({
    locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm')
  })
  const file = path.join(__dirname, '..', '.dev-profile', 'data', 'mail.sqlite')
  if (!fs.existsSync(file)) throw new Error('no dev database')
  const db = new SQL.Database(fs.readFileSync(file))
  const stmt = db.prepare("SELECT key, value FROM meta WHERE key LIKE 'daily-brief:%'")
  const rows = []
  while (stmt.step()) rows.push(stmt.getAsObject())
  stmt.free()
  console.log(JSON.stringify(rows.map((row) => ({
    key: row.key,
    value: (() => {
      try {
        return JSON.parse(String(row.value))
      } catch {
        return String(row.value)
      }
    })()
  })), null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

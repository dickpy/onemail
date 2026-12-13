const initSqlJs = require('sql.js')

async function main() {
  const SQL = await initSqlJs({ locateFile: () => require.resolve('sql.js/dist/sql-wasm.wasm') })
  const db = new SQL.Database()
  db.run('CREATE TABLE messages (id TEXT PRIMARY KEY, category TEXT, category_source TEXT)')
  db.run("INSERT INTO messages VALUES ('a', 'Receipts', 'llm')")
  db.run("INSERT INTO messages VALUES ('b', 'Primary', 'rule')")
  const upsert = `INSERT INTO messages (id, category, category_source) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      category = CASE WHEN messages.category_source IN ('llm', 'user') THEN messages.category ELSE excluded.category END,
      category_source = CASE WHEN messages.category_source IN ('llm', 'user') THEN messages.category_source ELSE excluded.category_source END`
  db.run(upsert, ['a', 'Primary', 'rule'])
  db.run(upsert, ['b', 'Promotions', 'rule'])
  const stmt = db.prepare('SELECT id, category, category_source FROM messages ORDER BY id')
  const rows = []
  while (stmt.step()) rows.push(stmt.getAsObject())
  stmt.free()
  console.log(JSON.stringify(rows, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

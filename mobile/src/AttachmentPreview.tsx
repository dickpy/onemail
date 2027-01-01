import { useMemo, useState } from 'react'
import { Table2, AlignLeft } from 'lucide-react'

// A bounded preview for comma-separated text. Cells always render as plain text.
function readTable(text: string) {
  const rows: string[][] = []
  let row: string[] = [],
    value = '',
    quoted = false
  const data = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  for (let i = 0; i <= data.length; i++) {
    const ch = data[i] ?? '\n'
    if (quoted) {
      if (ch !== '"') value += ch
      else if (data[i + 1] === '"') {
        value += '"'
        i++
      } else quoted = false
    } else if (ch === '"' && !value) quoted = true
    else if (ch === ',' || ch === '\n') {
      if (row.length < 24) row.push(value)
      else return null
      value = ''
      if (ch === '\n') {
        if (row.length > 1 || row[0]) rows.push(row)
        if (rows.length > 101) break
        row = []
      }
    } else value += ch
  }
  return quoted || !rows.length || rows[0].length < 2 ? null : rows
}

export function AttachmentPreview({ name, text }: { name: string; text: string }) {
  const [plain, setPlain] = useState(false)
  const rows = useMemo(() => (/\.csv$/i.test(name) ? readTable(text) : null), [name, text])
  if (!rows) return <pre>{text || '附件内容为空'}</pre>
  return (
    <>
      <div className="table-controls">
        <small>
          {rows.length > 101 ? '仅预览前 100 行数据' : rows.length - 1 + ' 行数据'} · {rows[0].length} 列
        </small>
        <button onClick={() => setPlain(!plain)}>
          {plain ? <Table2 /> : <AlignLeft />}
          {plain ? '查看表格' : '查看原文'}
        </button>
      </div>
      {plain ? (
        <pre>{text}</pre>
      ) : (
        <div className="csv-wrap" tabIndex={0}>
          <table aria-label={name}>
            <thead>
              <tr>
                {rows[0].map((cell, i) => (
                  <th key={i} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(1, 101).map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

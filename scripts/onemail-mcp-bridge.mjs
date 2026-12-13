import readline from 'node:readline'

const endpoint = process.env.onemail_MCP_URL ?? 'http://127.0.0.1:8765'
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })

for await (const line of rl) {
  const text = line.trim()
  if (!text) continue
  try {
    const request = JSON.parse(text)
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request)
    })
    const body = await response.text()
    if (body) process.stdout.write(`${body}\n`)
  } catch (error) {
    process.stdout.write(`${JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32603, message: error instanceof Error ? error.message : String(error) }
    })}\n`)
  }
}

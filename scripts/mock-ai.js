const http = require('node:http')

const PORT = 9543
let lastPrompt = ''

function sse(response, payload) {
  response.write(`data: ${JSON.stringify(payload)}\n\n`)
}

const server = http.createServer((request, response) => {
  if (request.url === '/debug/last') {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ lastPrompt }))
    return
  }
  if (request.url === '/v1/models') {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ data: [{ id: 'mock-model' }] }))
    return
  }
  if (request.url !== '/v1/chat/completions' || request.method !== 'POST') {
    response.writeHead(404).end()
    return
  }
  let body = ''
  request.on('data', (chunk) => {
    body += chunk
  })
  request.on('end', () => {
    let parsed = {}
    try {
      parsed = JSON.parse(body)
    } catch {
      // ignore
    }
    const messages = Array.isArray(parsed.messages) ? parsed.messages : []
    const usedTool = messages.some((message) => message.role === 'tool')
    const toolMessages = messages.filter((message) => message.role === 'tool')
    const lastUser = [...messages].reverse().find((message) => message.role === 'user')?.content ?? ''
    lastPrompt = lastUser
    const hasTools = Array.isArray(parsed.tools) && parsed.tools.length > 0

    if (!hasTools && !parsed.stream) {
      if (/classify each email/i.test(lastUser)) {
        const items = []
        for (const line of lastUser.split('\n')) {
          if (!line.trim().startsWith('{')) continue
          try {
            const message = JSON.parse(line)
            const haystack = `${message.from ?? ''} ${message.subject ?? ''} ${message.snippet ?? ''}`.toLowerCase()
            const category = /stripe|receipt|invoice|paid|hetzner/.test(haystack)
              ? 'Receipts'
              : /github|linear|pull request|issue/.test(haystack)
                ? 'Forums'
                : /coderabbit|digest|weekly|newsletter/.test(haystack)
                  ? 'Newsletters'
                  : /notion|inmerge|summit|update/.test(haystack)
                    ? 'Updates'
                    : /sale|offer|discount|coupon/.test(haystack)
                      ? 'Promotions'
                      : /linkedin|twitter|facebook|instagram/.test(haystack)
                        ? 'Social'
                        : 'Primary'
            if (message.id) items.push({ id: message.id, category })
          } catch {
            // ignore
          }
        }
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({
          choices: [{ message: { content: JSON.stringify(items) } }],
          usage: { prompt_tokens: 300, completion_tokens: 80 }
        }))
        return
      }
      if (/today's brief|daily brief/i.test(lastUser)) {
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({
          choices: [{
            message: {
              content: '需要回复：\n- Marta — Re: Q1 launch — 等第 4 页截图的确认\n需要处理：\n- Stripe — 收据 — $2,480，12/19 到期\n- GitHub — 安全提醒 — 依赖项需要检查\n其他：\n- CodeRabbit — 周报 — 不需要回复'
            }
          }],
          usage: { prompt_tokens: 420, completion_tokens: 96 }
        }))
        return
      }
      if (/(rewrite|translate|make it|shorter|formal)/i.test(lastUser)) {
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({
          choices: [{ message: { content: '这是改写后的正文。' } }],
          usage: { prompt_tokens: 60, completion_tokens: 20 }
        }))
        return
      }
      const candidates = [
        {
          label: '简短确认',
          description: '2 句 · 今天给截图反馈',
          text: 'Hi Marta, got it. I will confirm the page 4 screenshots this afternoon.'
        },
        {
          label: '完整答复',
          description: '确认文案，并请对方补全附件',
          text: 'Hi Marta,\n\nThe onboarding copy looks good. The attachment only has 3 pages, so I could not check page 4. Please send the full file, and I will review the sidebar spacing before tomorrow.\n\nBest,\nYG'
        },
        {
          label: '委婉拒绝',
          description: '本周无法保证修完间距问题',
          text: 'Hi Marta,\n\nI can review page 4 tomorrow, but I cannot promise the spacing fix before this week\'s launch. Let us scope it as a fast follow.\n\nBest,\nYG'
        }
      ]
      response.writeHead(200, { 'content-type': 'application/json' })
      response.end(JSON.stringify({
        choices: [{ message: { content: JSON.stringify(candidates) } }],
        usage: { prompt_tokens: 240, completion_tokens: 180 }
      }))
      return
    }

    response.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive'
    })

    if (!usedTool) {
      sse(response, {
        choices: [{
          delta: {
            tool_calls: [{
              index: 0,
              id: 'call_mock_1',
              type: 'function',
              function: { name: 'list_mail', arguments: '{"limit":5}' }
            }]
          },
          finish_reason: null
        }]
      })
      sse(response, { choices: [{ delta: {}, finish_reason: 'tool_calls' }] })
      response.write('data: [DONE]\n\n')
      response.end()
      return
    }

    if (lastUser.includes('置顶') && toolMessages.length === 1) {
      let id = ''
      try {
        const list = JSON.parse(toolMessages[0].content)
        id = Array.isArray(list) ? list[0]?.id ?? '' : ''
      } catch {
        // ignore
      }
      sse(response, {
        choices: [{
          delta: {
            tool_calls: [{
              index: 0,
              id: 'call_mock_pin',
              type: 'function',
              function: { name: 'pin_mail', arguments: JSON.stringify({ ids: [id], pinned: true }) }
            }]
          },
          finish_reason: null
        }]
      })
      sse(response, { choices: [{ delta: {}, finish_reason: 'tool_calls' }] })
      response.write('data: [DONE]\n\n')
      response.end()
      return
    }

    const pinning = lastUser.includes('置顶')
    const chunks = pinning
      ? ['已把最新一封邮件置顶。', '你可以在列表顶部看到它。']
      : [
          '我看了最近 5 封邮件。',
          '最需要处理的是 Marta 的 Q1 launch 邮件，她在等第 4 页截图的确认。',
          ' Stripe 收据和 GitHub 安全提醒可以稍后看；CodeRabbit 的周报不需要回复。'
        ]
    let index = 0
    const timer = setInterval(() => {
      if (index >= chunks.length) {
        clearInterval(timer)
        sse(response, {
          choices: [],
          usage: { prompt_tokens: 320, completion_tokens: 48 }
        })
        response.write('data: [DONE]\n\n')
        response.end()
        return
      }
      sse(response, { choices: [{ delta: { content: chunks[index] }, finish_reason: null }] })
      index += 1
    }, 60)
  })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`mock-ai listening on ${PORT}`)
})

// Resolve common inbox requests locally so listing mail works without a model.
export function inboxRequest(text: string) {
  const explicit = /^(?:查邮件|查信|搜索邮件)/.test(text) || /^最新邮件(?:$|[：: ])/.test(text)
  const question = /总结|概括|汇总|分析|提炼|梳理|简报|要点|说了什么|讲了什么|什么内容|主要内容|内容是什么|需要[我做]|如何|怎么|何时|多少钱|哪天|什么时候|截止|交期|重要|待办/.test(text)
  if (!explicit && !/邮件|来信|收件箱|信件|未读|邮箱|^(?:请|帮我|请帮我|麻烦)?(?:查一下|查找|搜一下|看看|查询|搜索|找一下)/.test(text)) return
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  let after: number | undefined
  let before: number | undefined
  if (/今天|今日/.test(text)) after = +start
  else if (/昨天|昨日/.test(text)) {
    before = +start
    after = start.setDate(start.getDate() - 1)
  } else if (/本周|这周/.test(text)) after = start.setDate(start.getDate() - (start.getDay() + 6) % 7)
  const unread = text.includes('未读') ? true : undefined
  const size = text.match(/([1-5一二三四五])封/)
  const limit = size ? Number(size[1]) || '一二三四五'.indexOf(size[1]) + 1 : 5
  const source = text.replace(/^(?:查邮件|查信|最新邮件|搜索邮件)[：: ]*/, '')
  const filter = source.replace(/今天|今日|昨天|昨日|最近|最新|本周|这周|未读|[1-5一二三四五]封/g, ' ')
  // Keep explicit keyword searches literal. Strip conversational phrasing only from questions.
  const keywords = explicit ? filter.trim() : filter
    .replace(/谁给我发了?|能看到|能查到|有什么事|要我做什么|需要我做什么|需要我回复|什么时候|多少钱|何时|哪天|怎么说|怎么写|如何处理/g, ' ')
    .replace(/请帮我|帮我|麻烦|请问|我想知道|我想|给我|告诉我|帮忙|请/g, ' ')
    .replace(/查一下|查找|搜一下|看看|查询|搜索|找一下|查看|看下|看一看|查查|查下|查一查|列出|显示|一下/g, ' ')
    .replace(/总结|概括|分析|汇总|梳理|提炼|简报|要点|待办|需要回复|重要|主要内容|内容是什么|说了什么|讲了什么|什么内容/g, ' ')
    .replace(/所有|全部|各个|每个|几个|多个|跨|收件箱|邮箱|新邮件|邮件|来信|信件/g, ' ')
    .replace(/都收到了|收到过|收到|有没有|有哪些|有什么|有啥|关于|相关|发来的?|发给|如下|是否|里面|多少封|几封|哪些|什么|有没/g, ' ')
    .replace(/[我里的了吗呢，。！？?,：:]/g, ' ')
    .replace(/(?:^|\s)(?:是|有|都|中|在|新|发|最近)(?=\s|$)/g, ' ')
    .trim()
  const terms = keywords.split(/\s+/).filter(Boolean).slice(0, 6)
  return { after, before, unread, terms, limit, analyze: !explicit && question }
}

export function ordinalIndex(text: string) {
  const n = text.match(/第\s*([一二三四五1-5])\s*(?:封|条)/)?.[1]
  if (!n) return -1
  return Number(n) ? Number(n) - 1 : '一二三四五'.indexOf(n)
}

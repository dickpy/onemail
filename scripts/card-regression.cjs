// Synthetic, deterministic regression cases. Run with Node 24 from the Windows client directory.
const assert = require('node:assert/strict')
const { registerHooks } = require('node:module')

const hook = registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('./') && context.parentURL?.includes('/src/shared/') && !specifier.endsWith('.ts')) {
      return next(specifier + '.ts', context)
    }
    return next(specifier, context)
  }
})
const { coreInfo } = require('../src/shared/mailInfo.ts')
const { redactCodes } = require('../src/shared/mailTasks.ts')
hook.deregister()

const received = Date.UTC(2026, 11, 14, 4, 0, 0)
const sender = { email: 'billing@example.test', name: '北岸' }
const formats = ['pdf', 'ofd', 'xml']
const counts = { otp: 0, invoice: 0, meeting: 0, regular: 0 }
const base = { date: received, from: sender, subject: '通知', attachments: [], snippet: '', text: '', html: '' }
const cases = [
  (value) => `登录验证码为${value}，请勿转发。`,
  (value) => `安全码：${value.slice(0, 3)} ${value.slice(3)}，5 分钟内有效。`,
  (value) => `Your verification code is ${value}.`,
  (value) => `${value} is your login code.`,
  (value) => `本次校验码 ${value}\nOn Monday, Someone wrote:\n验证码为 907001`,
  (value) => `OTP: ${value}\n--\n验证码 902002`,
  (value) => `${value} 是您的登录验证码`,
  (value) => `工作室的动态码为【${value}】。`
]
const distractors = [
  (n) => `您的物流单号是 ${n}。`,
  (n) => `Order code ${n}.`,
  (n) => `会议纪要已整理，内部编号 ${n}。`,
  (n) => `这里是本周的简讯。\n> 验证码 ${n}`,
  (n) => `编号 ${n}，无须操作。`,
  (n) => `发票模板升级公告。下载客户端 https://example.test/app/${n}`,
  (n) => `Postal code: ${n}`,
  (n) => `合同讨论结束。\n-----Original Message-----\n验证码：${n}`
]

for (let n = 0; n < 80; n++) {
  const code = String((n * 7369 + 12) % 1000000).padStart(6, '0')
  const text = cases[n % cases.length](code)
  const body =
    n % 3 === 0 && !text.includes('\n') ? { html: `<p>${text}</p><blockquote>验证码 999999</blockquote>` } : { text }
  const otp = coreInfo({ ...base, ...body })
  assert.equal(otp?.kind, 'otp', `OTP ${n}`)
  assert.equal(otp.copyValue, code, `OTP digits ${n}`)
  assert(!redactCodes(text).replace(/\s/g, '').includes(code), `Redaction ${n}`)
  counts.otp++

  const ext = formats[n % formats.length]
  const file = { id: `bill-${n}`, filename: `${n % 2 === 0 ? '电子发票' : 'Invoice'}-${n}.${ext}` }
  const unrelated = { id: 'contract', filename: '合同修订稿.pdf' }
  const amount = n % 2 ? `USD ${n + 100}.25` : `¥${n + 100}.50`
  const bill = coreInfo({
    ...base,
    subject: n % 2 ? 'Invoice' : '电子发票',
    text: `${n % 2 ? 'Amount due' : '价税合计'} ${amount}\n> 验证码 ${code}`,
    attachments: n % 4 ? [file, unrelated] : [unrelated, file]
  })
  assert.equal(bill?.kind, 'invoice', `Invoice ${n}`)
  assert.equal(bill.value, amount)
  assert.deepEqual(bill.attachmentIds, [file.id])
  counts.invoice++

  const local = n % 2 === 0
  const stamp = local ? 'TZID=Asia/Shanghai:20261215T140000' : ':20261215T060000Z'
  const raw = [
    'BEGIN:VCALENDAR',
    n % 5 ? 'METHOD:REQUEST' : 'METHOD:CANCEL',
    'BEGIN:VEVENT',
    `UID:${n}@example.test`,
    `DTSTART${local ? ';' : ''}${stamp}`,
    'DTEND:20261215T064500Z',
    'SUMMARY:年度评审',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join(n % 3 ? '\r\n' : '\n')
  const meeting = coreInfo({ ...base, calendarText: raw })
  assert.equal(meeting?.kind, 'meeting')
  assert.equal(meeting.event.start, Date.UTC(2026, 11, 15, 6))
  assert.equal(meeting.event.end - meeting.event.start, 2700000)
  assert.equal(meeting.event.cancelled, n % 5 === 0)
  counts.meeting++

  const regular = coreInfo({
    ...base,
    subject: n % 2 ? '周报' : '文档记录',
    text: distractors[n % distractors.length](code)
  })
  assert.equal(regular, undefined, `Interference ${n} yielded ${regular?.kind}`)
  counts.regular++
}
console.log('Synthetic card cases passed', counts)

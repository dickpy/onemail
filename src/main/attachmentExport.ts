import JSZip from 'jszip'
import type { MailAttachmentItem } from '../shared/types'
import { getSettings } from './store'

function escapeXml(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export async function attachmentExport(items: MailAttachmentItem[], xlsx: boolean) {
  const en = getSettings().general.language === 'en'
  const header = en
    ? ['File', 'Amount', 'Invoice number', 'Issued', 'Issuer', 'Status', 'Account', 'Sender', 'Received', 'Subject']
    : ['文件名', '金额', '发票号码', '开票日期', '开票方', '报销状态', '邮箱', '发件人', '收件时间', '主题']
  const lines = [header]
  const invoices = new Map<string, string[]>()
  for (const item of items) {
    const invoice = item.invoice
    const previous = invoice && invoices.get(invoice.key)
    if (previous) {
      previous[0] += `\n${item.attachment.filename}`
      continue
    }
    const status = invoice?.settled ? (en ? 'Reimbursed' : '已报销') : en ? 'Pending' : '待报销'
    const line = [
      item.attachment.filename,
      invoice?.amount || '',
      invoice?.invoiceNumber || '',
      invoice?.date || '',
      invoice?.issuer || '',
      invoice ? status : '',
      item.accountEmail,
      item.sender.email,
      new Date(item.date).toLocaleString(en ? 'en-US' : 'zh-CN'),
      item.subject
    ]
    lines.push(line)
    if (invoice) invoices.set(invoice.key, line)
  }
  if (!xlsx) {
    const quote = (value: string) => `"${/^\s*[=@+\-]/.test(value) ? "'" : ''}${value.replace(/"/g, '""')}"`
    return Buffer.from('\ufeff' + lines.map((line) => line.map(quote).join(',')).join('\r\n'))
  }
  const zip = new JSZip()
  const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
  const document = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const rel = (
    type: string,
    target: string
  ) => `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="${document}/${type}" Target="${target}"/></Relationships>`
  zip.file(
    '[Content_Types].xml',
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
    <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`
  )
  zip.file('_rels/.rels', rel('officeDocument', 'xl/workbook.xml'))
  zip.file('xl/_rels/workbook.xml.rels', rel('worksheet', 'worksheets/sheet1.xml'))
  zip.file(
    'xl/workbook.xml',
    `<workbook xmlns="${spreadsheet}" xmlns:r="${document}"><sheets>
    <sheet name="onemail" sheetId="1" r:id="rId1"/></sheets></workbook>`
  )
  const data = lines
    .map(
      (line, index) =>
        `<row r="${index + 1}">${line
          .map((value) => `<c t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`)
          .join('')}</row>`
    )
    .join('')
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<worksheet xmlns="${spreadsheet}">
    <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews>
    <cols><col min="1" max="10" width="26" customWidth="1"/></cols><sheetData>${data}</sheetData><autoFilter ref="A1:J${lines.length}"/></worksheet>`
  )
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
}

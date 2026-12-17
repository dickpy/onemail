import crypto from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import type {
  Account,
  Address,
  Attachment,
  AutoReplySettings,
  Folder,
  FolderKind,
  MessageDetail,
  MessageSummary
} from '../shared/types'
import { accountSecret } from './accounts'
import { applyCategory } from './category'
import { upsertMessage } from './db'
import { getFolders } from './folders'
import { messageKey } from './imap'
import { syncInvitation } from './invitations'
import { postWithWindowsAuth } from './windowsHelper'

const SOAP_ENVELOPE_OPEN =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"' +
  ' xmlns:t="http://schemas.microsoft.com/exchange/services/2006/types"' +
  ' xmlns:m="http://schemas.microsoft.com/exchange/services/2006/messages">' +
  '<soap:Header><t:RequestServerVersion Version="Exchange2013"/></soap:Header><soap:Body>'
const SOAP_ENVELOPE_CLOSE = '</soap:Body></soap:Envelope>'

const REQUEST_TIMEOUT_MS = 30_000
const MAX_RESPONSE_BYTES = 128 * 1024 * 1024
const MAX_CALENDAR_BYTES = 1_000_000

export class EwsError extends Error {
  code: string

  constructor(message: string, code: string) {
    super(message)
    this.name = 'EwsError'
    this.code = code
  }
}

/* -------------------------------------------------------------------------- */
/* Minimal XML parser                                                         */
/* -------------------------------------------------------------------------- */

interface XmlNode {
  name: string
  localName: string
  attrs: Record<string, string>
  children: XmlNode[]
  text: string
}

function localNameOf(name: string): string {
  const index = name.indexOf(':')
  return index >= 0 ? name.slice(index + 1) : name
}

function decodeXml(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, entity: string) => {
    if (entity.startsWith('#')) {
      const code = entity[1] === 'x' || entity[1] === 'X'
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10)
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match
      try {
        return String.fromCodePoint(code)
      } catch {
        return match
      }
    }
    switch (entity.toLowerCase()) {
      case 'lt':
        return '<'
      case 'gt':
        return '>'
      case 'amp':
        return '&'
      case 'quot':
        return '"'
      case 'apos':
        return "'"
      case 'nbsp':
        return '\u00a0'
      default:
        return match
    }
  })
}

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function parseXml(xml: string): XmlNode {
  const root: XmlNode = { name: '', localName: '', attrs: {}, children: [], text: '' }
  const stack: XmlNode[] = [root]
  const length = xml.length
  let index = 0

  const appendText = (value: string) => {
    if (!value) return
    stack[stack.length - 1].text += decodeXml(value)
  }

  while (index < length) {
    const start = xml.indexOf('<', index)
    if (start < 0) {
      appendText(xml.slice(index))
      break
    }
    if (start > index) appendText(xml.slice(index, start))

    if (xml.startsWith('<!--', start)) {
      const end = xml.indexOf('-->', start + 4)
      index = end < 0 ? length : end + 3
      continue
    }
    if (xml.startsWith('<![CDATA[', start)) {
      const end = xml.indexOf(']]>', start + 9)
      if (end < 0) {
        stack[stack.length - 1].text += xml.slice(start + 9)
        break
      }
      stack[stack.length - 1].text += xml.slice(start + 9, end)
      index = end + 3
      continue
    }
    if (xml.startsWith('<?', start)) {
      const end = xml.indexOf('?>', start + 2)
      index = end < 0 ? length : end + 2
      continue
    }
    if (xml.startsWith('<!', start)) {
      let depth = 0
      let cursor = start + 2
      while (cursor < length) {
        const char = xml[cursor]
        if (char === '[') depth += 1
        else if (char === ']') depth = Math.max(0, depth - 1)
        else if (char === '>' && depth === 0) {
          cursor += 1
          break
        }
        cursor += 1
      }
      index = cursor
      continue
    }
    if (xml[start + 1] === '/') {
      const end = xml.indexOf('>', start + 2)
      const rawName = xml.slice(start + 2, end < 0 ? length : end).trim()
      const target = localNameOf(rawName)
      for (let depth = stack.length - 1; depth > 0; depth -= 1) {
        if (stack[depth].localName === target) {
          stack.length = depth
          break
        }
      }
      index = end < 0 ? length : end + 1
      continue
    }

    let cursor = start + 1
    let quote = ''
    while (cursor < length) {
      const char = xml[cursor]
      if (quote) {
        if (char === quote) quote = ''
      } else if (char === '"' || char === "'") {
        quote = char
      } else if (char === '>') {
        break
      }
      cursor += 1
    }
    let inner = xml.slice(start + 1, cursor)
    const selfClosing = inner.endsWith('/')
    if (selfClosing) inner = inner.slice(0, -1)
    const nameMatch = /^([^\s/>]+)/.exec(inner)
    if (!nameMatch) {
      index = cursor < length ? cursor + 1 : length
      continue
    }
    const rawName = nameMatch[1]
    const attrs: Record<string, string> = {}
    const attributePattern = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
    const attributeSource = inner.slice(rawName.length)
    let match: RegExpExecArray | null
    while ((match = attributePattern.exec(attributeSource))) {
      const attrName = match[1]
      if (/^xmlns(:|$)/i.test(attrName)) continue
      attrs[localNameOf(attrName)] = decodeXml(match[2] !== undefined ? match[2] : match[3] ?? '')
    }
    const node: XmlNode = { name: rawName, localName: localNameOf(rawName), attrs, children: [], text: '' }
    stack[stack.length - 1].children.push(node)
    if (!selfClosing) stack.push(node)
    index = cursor < length ? cursor + 1 : length
  }
  return root
}

function sameLocal(node: XmlNode, local: string): boolean {
  return node.localName.toLowerCase() === local.toLowerCase()
}

function kids(node: XmlNode | undefined, local: string): XmlNode[] {
  if (!node) return []
  return node.children.filter((child) => sameLocal(child, local))
}

function kid(node: XmlNode | undefined, local: string): XmlNode | undefined {
  if (!node) return undefined
  return node.children.find((child) => sameLocal(child, local))
}

function findDescendant(node: XmlNode | undefined, local: string): XmlNode | undefined {
  if (!node) return undefined
  const queue: XmlNode[] = [...node.children]
  while (queue.length) {
    const current = queue.shift()
    if (!current) break
    if (sameLocal(current, local)) return current
    queue.push(...current.children)
  }
  return undefined
}

function attr(node: XmlNode | undefined, name: string): string | undefined {
  if (!node) return undefined
  if (Object.prototype.hasOwnProperty.call(node.attrs, name)) return node.attrs[name]
  const wanted = name.toLowerCase()
  for (const [key, value] of Object.entries(node.attrs)) {
    if (key.toLowerCase() === wanted) return value
  }
  return undefined
}

function rawText(node: XmlNode | undefined): string {
  if (!node) return ''
  let output = node.text
  for (const child of node.children) output += rawText(child)
  return output
}

function textOf(node: XmlNode | undefined): string {
  return rawText(node).trim()
}

/* -------------------------------------------------------------------------- */
/* SOAP / HTTP layer                                                          */
/* -------------------------------------------------------------------------- */

interface HttpResponse {
  status: number
  headers: http.IncomingHttpHeaders
  body: Buffer
}

interface RawRequestOptions {
  headers: Record<string, string>
  body: Buffer
  agent?: http.Agent | https.Agent
  rejectUnauthorized?: boolean
  timeoutMs?: number
}

function errorCodeOf(error: unknown): string {
  const candidate = error as { code?: unknown; cause?: { code?: unknown } } | undefined
  return String(candidate?.code ?? candidate?.cause?.code ?? '')
}

function errorMessageOf(error: unknown): string {
  return String((error as { message?: unknown } | undefined)?.message ?? '')
}

function isTlsCertificateError(error: unknown): boolean {
  const code = errorCodeOf(error)
  if (
    /^(DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT|UNABLE_TO_GET_ISSUER_CERT_LOCALLY|ERR_TLS_CERT_ALTNAME_INVALID|CERT_HAS_EXPIRED|CERT_NOT_YET_VALID|CERT_UNTRUSTED|CERT_REVOKED|HOSTNAME_MISMATCH)$/i.test(
      code
    )
  ) {
    return true
  }
  return /self[- ]signed certificate|certificate verify failed|unable to verify the first certificate|unable to get local issuer certificate|altnames? did not match/i.test(
    errorMessageOf(error)
  )
}

function tlsCertificateError(error: unknown): EwsError {
  const code = errorCodeOf(error) || 'TLSError'
  return new EwsError(
    `EWS TLS certificate verification failed (${code}): the server certificate looks self-signed or untrusted. Enable "trust self-signed certificate" (insecureTls / 信任自签名证书) or install a trusted certificate.`,
    code
  )
}

const NETWORK_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ECONNABORTED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'EADDRNOTAVAIL',
  'ERR_SOCKET_CLOSED',
  'ESOCKETTIMEDOUT'
])

function isNetworkFailure(error: unknown): boolean {
  if (error instanceof EwsError) return false
  if (NETWORK_ERROR_CODES.has(errorCodeOf(error))) return true
  return /socket hang up|ECONNRESET|ETIMEDOUT|ENOTFOUND|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH/i.test(
    errorMessageOf(error)
  )
}

function isRetryableConnectionError(error: unknown): boolean {
  if (error instanceof EwsError) return false
  const code = errorCodeOf(error)
  if (['ECONNRESET', 'EPIPE', 'ECONNABORTED', 'ERR_SOCKET_CLOSED'].includes(code)) return true
  return /socket hang up|connection.*reset|connection.*closed/i.test(errorMessageOf(error))
}

function rawRequest(urlString: string, options: RawRequestOptions): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    let url: URL
    try {
      url = new URL(urlString)
    } catch {
      reject(new EwsError(`Invalid EWS URL: ${urlString}`, 'ErrorInvalidUrl'))
      return
    }
    const isHttps = url.protocol === 'https:'
    if (!isHttps && url.protocol !== 'http:') {
      reject(new EwsError(`EWS only supports http/https URLs: ${urlString}`, 'ErrorInvalidUrl'))
      return
    }
    const transport = isHttps ? https : http
    let settled = false
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      if (isTlsCertificateError(error)) reject(tlsCertificateError(error))
      else reject(error)
    }
    const request = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: 'POST',
        headers: options.headers,
        agent: options.agent,
        ...(isHttps ? { rejectUnauthorized: options.rejectUnauthorized !== false } : {})
      },
      (response) => {
        const chunks: Buffer[] = []
        let total = 0
        response.on('data', (chunk: Buffer) => {
          total += chunk.length
          if (total > MAX_RESPONSE_BYTES) {
            response.destroy(Object.assign(new Error('EWS response too large'), { code: 'ERESPONSETOOLARGE' }))
            return
          }
          chunks.push(chunk)
        })
        response.on('end', () => {
          if (settled) return
          settled = true
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) })
        })
        response.on('error', fail)
        response.on('aborted', () => fail(Object.assign(new Error('EWS response aborted'), { code: 'ECONNRESET' })))
      }
    )
    request.setTimeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS, () => {
      request.destroy(Object.assign(new Error('EWS request timeout'), { code: 'ETIMEDOUT' }))
    })
    request.on('error', fail)
    if (options.body.length) request.write(options.body)
    request.end()
  })
}

function soapEnvelope(bodyXml: string): string {
  return `${SOAP_ENVELOPE_OPEN}${bodyXml}${SOAP_ENVELOPE_CLOSE}`
}

function responseMessageNodes(root: XmlNode): XmlNode[] {
  const messages: XmlNode[] = []
  for (const container of kids(root, 'ResponseMessages')) {
    for (const child of container.children) {
      if (child.localName.toLowerCase().endsWith('responsemessage')) messages.push(child)
    }
  }
  if (!messages.length) {
    for (const child of kids(root, 'ResponseMessage')) messages.push(child)
  }
  return messages
}

interface ResponseMessageInfo {
  code: string
  text: string
  error: boolean
}

function responseMessageInfo(message: XmlNode): ResponseMessageInfo {
  const codeNode = kid(message, 'ResponseCode') ?? findDescendant(message, 'ResponseCode')
  const code = textOf(codeNode) || 'NoError'
  const text =
    textOf(kid(message, 'MessageText')) ||
    textOf(findDescendant(message, 'MessageText')) ||
    textOf(kid(message, 'Message')) ||
    textOf(findDescendant(message, 'Message')) ||
    ''
  const responseClass = (attr(message, 'ResponseClass') ?? '').toLowerCase()
  const error = responseClass === 'error' || Boolean(code && code.toLowerCase() !== 'noerror')
  return { code, text, error }
}

function assertResponseOk(root: XmlNode, operation: string): XmlNode[] {
  const messages = responseMessageNodes(root)
  for (const message of messages) {
    const info = responseMessageInfo(message)
    if (info.error) {
      throw new EwsError(
        `EWS ${operation} failed: ${info.code}${info.text ? ` - ${info.text}` : ''}`,
        info.code
      )
    }
  }
  return messages
}

function faultError(fault: XmlNode): EwsError {
  const code =
    textOf(findDescendant(fault, 'ResponseCode')) ||
    textOf(kid(fault, 'faultcode')) ||
    textOf(findDescendant(fault, 'faultcode')) ||
    'SOAPFault'
  const message =
    textOf(findDescendant(fault, 'Message')) ||
    textOf(findDescendant(fault, 'MessageText')) ||
    textOf(kid(fault, 'faultstring')) ||
    textOf(findDescendant(fault, 'faultstring')) ||
    ''
  const cleanCode = code.includes(':') ? code.slice(code.indexOf(':') + 1) : code
  return new EwsError(`EWS SOAP Fault: ${code}${message ? ` - ${message}` : ''}`, cleanCode)
}

function parseSoapResponse(response: HttpResponse): XmlNode {
  const xml = response.body.toString('utf8')
  const document = parseXml(xml)
  const envelope = kid(document, 'Envelope') ?? document.children[0]
  const body = kid(envelope, 'Body')
  if (!body) {
    throw new EwsError(
      `EWS response did not contain a SOAP Body (HTTP ${response.status}): ${xml.slice(0, 200)}`,
      'ErrorInvalidResponse'
    )
  }
  const root = body.children[0]
  if (!root) {
    throw new EwsError(`EWS returned an empty SOAP Body (HTTP ${response.status})`, 'ErrorInvalidResponse')
  }
  if (root.localName.toLowerCase() === 'fault') throw faultError(root)
  return root
}

function authFailure(status: number, username: string, mode: string): EwsError {
  if (mode === 'Windows integrated') {
    return new EwsError(
      `EWS Windows integrated authentication failed (HTTP ${status}): the current Windows user cannot access this mailbox. Sign in as the mailbox owner in Windows or choose Basic/NTLM and provide explicit credentials.`,
      'ErrorAuthentication'
    )
  }
  return new EwsError(
    `EWS ${mode} authentication failed (HTTP ${status}) for "${username}": check username/password (用户名或密码错误，请检查用户名/密码).`,
    'ErrorAuthentication'
  )
}

function requireHttpSuccess(response: HttpResponse, username: string, mode: string): HttpResponse {
  if (response.status === 401 || response.status === 403) throw authFailure(response.status, username, mode)
  if (response.status < 200 || response.status >= 300) {
    const detail = response.body.toString('utf8').replace(/\s+/g, ' ').trim().slice(0, 300)
    throw new EwsError(`EWS HTTP ${response.status}${detail ? `: ${detail}` : ''}`, `HTTP${response.status}`)
  }
  return response
}

interface EwsContext {
  username: string
  password: string
  auth: 'integrated' | 'basic' | 'ntlm'
  insecureTls: boolean
}

function ewsContext(account: Account): EwsContext {
  const auth = account.ews?.auth === 'integrated'
    ? 'integrated'
    : account.ews?.auth === 'ntlm'
      ? 'ntlm'
      : 'basic'
  if (auth === 'integrated') {
    return {
      username: (account.ews?.username?.trim() || account.email).trim(),
      password: '',
      auth,
      insecureTls: account.ews?.insecureTls === true
    }
  }
  const secret = accountSecret(account)
  if (typeof secret !== 'string') {
    throw new EwsError(
      'EWS does not support OAuth tokens; use username/password (or NTLM) authentication (EWS 需要密码认证，不支持 OAuth 令牌).',
      'ErrorUnsupportedAuth'
    )
  }
  return {
    username: (account.ews?.username?.trim() || account.email).trim(),
    password: secret,
    auth,
    insecureTls: account.ews?.insecureTls === true
  }
}

/* -------------------------------------------------------------------------- */
/* NTLM (NTLMv2)                                                              */
/* -------------------------------------------------------------------------- */

const NTLMSSP_SIGNATURE = 'NTLMSSP'
const NTLM_NEGOTIATE_UNICODE = 0x00000001
const NTLM_NEGOTIATE_OEM = 0x00000002
const NTLM_REQUEST_TARGET = 0x00000004
const NTLM_NEGOTIATE_NTLM = 0x00000200
const NTLM_NEGOTIATE_ALWAYS_SIGN = 0x00008000
const NTLM_NEGOTIATE_EXTENDED_SESSIONSECURITY = 0x00080000
const NTLM_NEGOTIATE_TARGET_INFO = 0x00800000
const NTLM_NEGOTIATE_128 = 0x20000000
const NTLM_NEGOTIATE_56 = 0x80000000

const NTLM_TYPE1_FLAGS =
  (NTLM_NEGOTIATE_UNICODE |
    NTLM_NEGOTIATE_OEM |
    NTLM_REQUEST_TARGET |
    NTLM_NEGOTIATE_NTLM |
    NTLM_NEGOTIATE_ALWAYS_SIGN |
    NTLM_NEGOTIATE_EXTENDED_SESSIONSECURITY |
    NTLM_NEGOTIATE_TARGET_INFO |
    NTLM_NEGOTIATE_128 |
    NTLM_NEGOTIATE_56) >>>
  0

const NTLM_TYPE3_SUPPORTED_FLAGS =
  (NTLM_NEGOTIATE_UNICODE |
    NTLM_NEGOTIATE_NTLM |
    NTLM_NEGOTIATE_ALWAYS_SIGN |
    NTLM_NEGOTIATE_EXTENDED_SESSIONSECURITY |
    NTLM_NEGOTIATE_TARGET_INFO |
    NTLM_NEGOTIATE_128 |
    NTLM_NEGOTIATE_56) >>>
  0

function md4(input: Buffer): Buffer {
  const length = input.length
  const paddedLength = Math.ceil((length + 9) / 64) * 64
  const buffer = Buffer.alloc(paddedLength)
  input.copy(buffer, 0)
  buffer[length] = 0x80
  const bitLength = BigInt(length) * 8n
  buffer.writeUInt32LE(Number(bitLength & 0xffffffffn), paddedLength - 8)
  buffer.writeUInt32LE(Number((bitLength >> 32n) & 0xffffffffn), paddedLength - 4)
  let a = 0x67452301
  let b = 0xefcdab89
  let c = 0x98badcfe
  let d = 0x10325476
  const add = (...values: number[]): number => {
    let sum = 0
    for (const value of values) sum = (sum + (value >>> 0)) >>> 0
    return sum
  }
  const rotate = (value: number, bits: number): number => ((value << bits) | (value >>> (32 - bits))) >>> 0
  const f = (x: number, y: number, z: number): number => ((x & y) | (~x & z)) >>> 0
  const g = (x: number, y: number, z: number): number => ((x & y) | (x & z) | (y & z)) >>> 0
  const h = (x: number, y: number, z: number): number => (x ^ y ^ z) >>> 0
  for (let offset = 0; offset < paddedLength; offset += 64) {
    const x: number[] = []
    for (let i = 0; i < 16; i += 1) x.push(buffer.readUInt32LE(offset + i * 4))
    let aa = a
    let bb = b
    let cc = c
    let dd = d
    const ff = (a1: number, b1: number, c1: number, d1: number, k: number, s: number) =>
      rotate(add(a1, f(b1, c1, d1), x[k]), s)
    const gg = (a1: number, b1: number, c1: number, d1: number, k: number, s: number) =>
      rotate(add(a1, g(b1, c1, d1), x[k], 0x5a827999), s)
    const hh = (a1: number, b1: number, c1: number, d1: number, k: number, s: number) =>
      rotate(add(a1, h(b1, c1, d1), x[k], 0x6ed9eba1), s)
    a = ff(a, b, c, d, 0, 3)
    d = ff(d, a, b, c, 1, 7)
    c = ff(c, d, a, b, 2, 11)
    b = ff(b, c, d, a, 3, 19)
    a = ff(a, b, c, d, 4, 3)
    d = ff(d, a, b, c, 5, 7)
    c = ff(c, d, a, b, 6, 11)
    b = ff(b, c, d, a, 7, 19)
    a = ff(a, b, c, d, 8, 3)
    d = ff(d, a, b, c, 9, 7)
    c = ff(c, d, a, b, 10, 11)
    b = ff(b, c, d, a, 11, 19)
    a = ff(a, b, c, d, 12, 3)
    d = ff(d, a, b, c, 13, 7)
    c = ff(c, d, a, b, 14, 11)
    b = ff(b, c, d, a, 15, 19)
    a = gg(a, b, c, d, 0, 3)
    d = gg(d, a, b, c, 4, 5)
    c = gg(c, d, a, b, 8, 9)
    b = gg(b, c, d, a, 12, 13)
    a = gg(a, b, c, d, 1, 3)
    d = gg(d, a, b, c, 5, 5)
    c = gg(c, d, a, b, 9, 9)
    b = gg(b, c, d, a, 13, 13)
    a = gg(a, b, c, d, 2, 3)
    d = gg(d, a, b, c, 6, 5)
    c = gg(c, d, a, b, 10, 9)
    b = gg(b, c, d, a, 14, 13)
    a = gg(a, b, c, d, 3, 3)
    d = gg(d, a, b, c, 7, 5)
    c = gg(c, d, a, b, 11, 9)
    b = gg(b, c, d, a, 15, 13)
    a = hh(a, b, c, d, 0, 3)
    d = hh(d, a, b, c, 8, 9)
    c = hh(c, d, a, b, 4, 11)
    b = hh(b, c, d, a, 12, 15)
    a = hh(a, b, c, d, 2, 3)
    d = hh(d, a, b, c, 10, 9)
    c = hh(c, d, a, b, 6, 11)
    b = hh(b, c, d, a, 14, 15)
    a = hh(a, b, c, d, 1, 3)
    d = hh(d, a, b, c, 9, 9)
    c = hh(c, d, a, b, 5, 11)
    b = hh(b, c, d, a, 13, 15)
    a = hh(a, b, c, d, 3, 3)
    d = hh(d, a, b, c, 11, 9)
    c = hh(c, d, a, b, 7, 11)
    b = hh(b, c, d, a, 15, 15)
    a = add(a, aa)
    b = add(b, bb)
    c = add(c, cc)
    d = add(d, dd)
  }
  const output = Buffer.alloc(16)
  output.writeUInt32LE(a >>> 0, 0)
  output.writeUInt32LE(b >>> 0, 4)
  output.writeUInt32LE(c >>> 0, 8)
  output.writeUInt32LE(d >>> 0, 12)
  return output
}

function splitNtlmUsername(input: string): { domain: string; user: string } {
  const value = input.trim()
  const slash = value.indexOf('\\')
  if (slash >= 0) return { domain: value.slice(0, slash), user: value.slice(slash + 1) }
  const at = value.lastIndexOf('@')
  if (at > 0) return { domain: value.slice(at + 1), user: value.slice(0, at) }
  return { domain: '', user: value }
}

function buildNtlmType1(): string {
  const message = Buffer.alloc(32)
  Buffer.from(NTLMSSP_SIGNATURE, 'latin1').copy(message, 0)
  message[7] = 0
  message.writeUInt32LE(1, 8)
  message.writeUInt32LE(NTLM_TYPE1_FLAGS, 12)
  message.writeUInt16LE(0, 16)
  message.writeUInt16LE(0, 18)
  message.writeUInt32LE(32, 20)
  message.writeUInt16LE(0, 24)
  message.writeUInt16LE(0, 26)
  message.writeUInt32LE(32, 28)
  return message.toString('base64')
}

interface NtlmChallenge {
  flags: number
  serverChallenge: Buffer
  targetName: string
  targetInfo: Buffer
}

function parseNtlmType2(token: string): NtlmChallenge {
  const message = Buffer.from(token, 'base64')
  if (
    message.length < 32 ||
    message.toString('latin1', 0, 7) !== NTLMSSP_SIGNATURE ||
    message.readUInt32LE(8) !== 2
  ) {
    throw new EwsError('Invalid NTLM Type 2 challenge from server', 'ErrorAuthentication')
  }
  const flags = message.readUInt32LE(20)
  const serverChallenge = Buffer.from(message.subarray(24, 32))
  const targetNameLength = message.readUInt16LE(12)
  const targetNameOffset = message.readUInt32LE(16)
  let targetName = ''
  if (targetNameLength > 0 && targetNameOffset + targetNameLength <= message.length) {
    const slice = message.subarray(targetNameOffset, targetNameOffset + targetNameLength)
    targetName = (flags & NTLM_NEGOTIATE_UNICODE) !== 0 ? slice.toString('utf16le') : slice.toString('latin1')
  }
  let targetInfo = Buffer.alloc(0)
  if (message.length >= 48) {
    const targetInfoLength = message.readUInt16LE(40)
    const targetInfoOffset = message.readUInt32LE(44)
    if (targetInfoLength > 0 && targetInfoOffset + targetInfoLength <= message.length) {
      targetInfo = Buffer.from(message.subarray(targetInfoOffset, targetInfoOffset + targetInfoLength))
    }
  }
  return { flags, serverChallenge, targetName, targetInfo }
}

function ntlmV2Hash(password: string, user: string, domain: string): Buffer {
  const ntHash = md4(Buffer.from(password, 'utf16le'))
  return crypto
    .createHmac('md5', ntHash)
    .update(Buffer.from(user.toUpperCase() + domain, 'utf16le'))
    .digest()
}

function buildNtlmType3(
  challenge: NtlmChallenge,
  user: string,
  domain: string,
  workstation: string,
  password: string
): string {
  const flags =
    ((challenge.flags & NTLM_TYPE3_SUPPORTED_FLAGS) |
      NTLM_NEGOTIATE_UNICODE |
      NTLM_NEGOTIATE_NTLM |
      NTLM_NEGOTIATE_EXTENDED_SESSIONSECURITY) >>>
    0
  const domainBuffer = Buffer.from(domain, 'utf16le')
  const userBuffer = Buffer.from(user, 'utf16le')
  const workstationBuffer = Buffer.from(workstation, 'utf16le')
  const responseKeyNT = ntlmV2Hash(password, user, domain)
  const clientChallenge = crypto.randomBytes(8)
  const timestamp = Buffer.alloc(8)
  timestamp.writeBigUInt64LE(BigInt(Date.now()) * 10000n + 116444736000000000n, 0)
  const targetInfo = challenge.targetInfo.length ? challenge.targetInfo : Buffer.alloc(4)
  const blob = Buffer.concat([
    Buffer.from([0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
    timestamp,
    clientChallenge,
    Buffer.alloc(4),
    targetInfo,
    Buffer.alloc(4)
  ])
  const ntProof = crypto
    .createHmac('md5', responseKeyNT)
    .update(Buffer.concat([challenge.serverChallenge, blob]))
    .digest()
  const ntResponse = Buffer.concat([ntProof, blob])
  const lmProof = crypto
    .createHmac('md5', responseKeyNT)
    .update(Buffer.concat([challenge.serverChallenge, clientChallenge]))
    .digest()
  const lmResponse = Buffer.concat([lmProof, clientChallenge])

  const header = Buffer.alloc(64)
  Buffer.from(NTLMSSP_SIGNATURE, 'latin1').copy(header, 0)
  header[7] = 0
  header.writeUInt32LE(3, 8)
  let offset = 64
  const writeField = (buffer: Buffer, position: number) => {
    header.writeUInt16LE(buffer.length, position)
    header.writeUInt16LE(buffer.length, position + 2)
    header.writeUInt32LE(offset, position + 4)
    offset += buffer.length
  }
  writeField(domainBuffer, 28)
  writeField(userBuffer, 36)
  writeField(workstationBuffer, 44)
  writeField(lmResponse, 12)
  writeField(ntResponse, 20)
  writeField(Buffer.alloc(0), 52)
  header.writeUInt32LE(flags, 60)
  return Buffer.concat([header, domainBuffer, userBuffer, workstationBuffer, lmResponse, ntResponse]).toString('base64')
}

function extractNtlmToken(headers: http.IncomingHttpHeaders): string | undefined {
  const raw = headers['www-authenticate']
  const values = Array.isArray(raw) ? raw : raw ? [raw] : []
  for (const value of values) {
    const match = /NTLM\s+([A-Za-z0-9+/=]+)/i.exec(value)
    if (match) return match[1]
  }
  return undefined
}

async function postNtlm(
  urlString: string,
  payload: Buffer,
  baseHeaders: Record<string, string>,
  context: EwsContext,
  rejectUnauthorized: boolean
): Promise<HttpResponse> {
  const isHttps = new URL(urlString).protocol === 'https:'
  const { domain, user } = splitNtlmUsername(context.username)
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const agent = isHttps
      ? new https.Agent({ keepAlive: true, maxSockets: 1, rejectUnauthorized })
      : new http.Agent({ keepAlive: true, maxSockets: 1 })
    try {
      const type1 = buildNtlmType1()
      const first = await rawRequest(urlString, {
        headers: { ...baseHeaders, Authorization: `NTLM ${type1}`, Connection: 'keep-alive' },
        body: payload,
        agent,
        rejectUnauthorized
      })
      if (first.status !== 401) return requireHttpSuccess(first, context.username, 'NTLM')
      const challengeToken = extractNtlmToken(first.headers)
      if (!challengeToken) throw authFailure(401, context.username, 'NTLM')
      const challenge = parseNtlmType2(challengeToken)
      const type3 = buildNtlmType3(challenge, user, domain, '', context.password)
      const second = await rawRequest(urlString, {
        headers: { ...baseHeaders, Authorization: `NTLM ${type3}`, Connection: 'keep-alive' },
        body: payload,
        agent,
        rejectUnauthorized
      })
      return requireHttpSuccess(second, context.username, 'NTLM')
    } catch (error) {
      lastError = error
      if (attempt === 0 && isRetryableConnectionError(error)) continue
      throw error
    } finally {
      agent.destroy()
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}

async function postWindowsIntegrated(
  urlString: string,
  payload: Buffer,
  context: EwsContext
): Promise<HttpResponse> {
  try {
    const response = await postWithWindowsAuth(urlString, payload, context.insecureTls, REQUEST_TIMEOUT_MS)
    return requireHttpSuccess(response, context.username, 'Windows integrated')
  } catch (error) {
    if (errorCodeOf(error) === 'TLSError') throw tlsCertificateError(error)
    throw error
  }
}

async function postEwsRequest(
  context: EwsContext,
  urlString: string,
  bodyXml: string
): Promise<HttpResponse> {
  const payload = Buffer.from(soapEnvelope(bodyXml), 'utf8')
  const baseHeaders: Record<string, string> = {
    'Content-Type': 'text/xml; charset=utf-8',
    'Content-Length': String(payload.length),
    Accept: 'text/xml',
    'User-Agent': 'onemail-ews/1.0'
  }
  const rejectUnauthorized = !context.insecureTls
  if (context.auth === 'integrated') {
    return postWindowsIntegrated(urlString, payload, context)
  }
  if (context.auth === 'ntlm') {
    return postNtlm(urlString, payload, baseHeaders, context, rejectUnauthorized)
  }
  const credentials = Buffer.from(`${context.username}:${context.password}`, 'utf8').toString('base64')
  const response = await rawRequest(urlString, {
    headers: { ...baseHeaders, Authorization: `Basic ${credentials}` },
    body: payload,
    rejectUnauthorized
  })
  return requireHttpSuccess(response, context.username, 'Basic')
}

function ewsUrls(account: Account): string[] {
  const configured = account.ews?.url?.trim()
  const candidates = [configured, ...(account.ews?.fallbackUrls ?? []).map((value) => value?.trim())]
  const unique: string[] = []
  for (const candidate of candidates) {
    if (candidate && !unique.includes(candidate)) unique.push(candidate)
  }
  return unique
}

async function ewsPost(account: Account, bodyXml: string): Promise<XmlNode> {
  const urls = ewsUrls(account)
  if (!urls.length) throw new EwsError('EWS URL is not configured (ews.url)', 'ErrorMissingUrl')
  const context = ewsContext(account)
  let lastError: unknown
  for (const url of urls) {
    try {
      const response = await postEwsRequest(context, url, bodyXml)
      return parseSoapResponse(response)
    } catch (error) {
      lastError = error
      if (!isNetworkFailure(error)) throw error
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}

/* -------------------------------------------------------------------------- */
/* EWS response helpers                                                       */
/* -------------------------------------------------------------------------- */

function toNumber(value: string): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function hashId(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function collectFolderNodes(node: XmlNode, out: XmlNode[]): void {
  for (const child of node.children) {
    const local = child.localName.toLowerCase()
    if (local === 'folder') {
      out.push(child)
      const nested = kid(child, 'Folders')
      if (nested) collectFolderNodes(nested, out)
    } else if (local === 'folders') {
      collectFolderNodes(child, out)
    }
  }
}

function collectResponseItems(containers: XmlNode[]): XmlNode[] {
  const items: XmlNode[] = []
  for (const container of containers) {
    const rootFolder = kid(container, 'RootFolder') ?? container
    const itemList = kid(rootFolder, 'Items') ?? findDescendant(rootFolder, 'Items')
    if (!itemList) continue
    for (const child of itemList.children) {
      if (child.localName.toLowerCase() !== 'items') items.push(child)
    }
  }
  return items
}

function itemIdOf(item: XmlNode): string {
  const idNode = kid(item, 'ItemId') ?? findDescendant(item, 'ItemId')
  return (attr(idNode, 'Id') ?? textOf(idNode) ?? '').trim()
}

function mailboxFrom(mailbox: XmlNode | undefined): Address {
  if (!mailbox) return { name: '', email: '' }
  return {
    name: textOf(kid(mailbox, 'Name')),
    email: textOf(kid(mailbox, 'EmailAddress')) || textOf(kid(mailbox, 'Address'))
  }
}

function singleRecipient(container: XmlNode | undefined): Address {
  if (!container) return { name: '', email: '' }
  const mailbox = kid(container, 'Mailbox')
  return mailboxFrom(mailbox ?? container)
}

function recipientsOf(item: XmlNode, tag: string): Address[] {
  const container = kid(item, tag)
  if (!container) return []
  return kids(container, 'Mailbox')
    .map(mailboxFrom)
    .filter((address) => Boolean(address.email || address.name))
}

function headersFromEws(item: XmlNode): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const container of kids(item, 'InternetMessageHeaders')) {
    for (const node of container.children) {
      if (node.localName.toLowerCase() !== 'internetmessageheader') continue
      const name = (attr(node, 'HeaderName') ?? textOf(kid(node, 'Name'))).trim().toLowerCase()
      if (!name) continue
      const value = attr(node, 'HeaderName') !== undefined
        ? rawText(node).trim()
        : textOf(kid(node, 'Value')) || rawText(node).trim()
      headers[name] = headers[name] ? `${headers[name]}\n${value}` : value
    }
  }
  return headers
}

function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, entity: string) => {
    if (entity.startsWith('#')) {
      const code = entity[1] === 'x' || entity[1] === 'X'
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10)
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match
      try {
        return String.fromCodePoint(code)
      } catch {
        return match
      }
    }
    switch (entity.toLowerCase()) {
      case 'nbsp':
        return ' '
      case 'lt':
        return '<'
      case 'gt':
        return '>'
      case 'amp':
        return '&'
      case 'quot':
        return '"'
      case 'apos':
        return "'"
      default:
        return match
    }
  })
}

function stripHtml(html: string): string {
  const withoutBlocks = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
  return decodeHtmlEntities(withoutBlocks).replace(/\s+/g, ' ').trim()
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function bodyParts(bodyNode: XmlNode | undefined): { text: string; html: string } {
  if (!bodyNode) return { text: '', html: '' }
  const bodyType = (attr(bodyNode, 'BodyType') ?? 'HTML').toUpperCase()
  const content = rawText(bodyNode)
  if (bodyType === 'TEXT') {
    return { text: content, html: `<div style="white-space:pre-wrap">${escapeHtml(content)}</div>` }
  }
  return { text: stripHtml(content), html: content }
}

function parseAttachmentList(item: XmlNode): Attachment[] | undefined {
  const container = kid(item, 'Attachments')
  if (!container) return undefined
  const list: Attachment[] = []
  for (const node of container.children) {
    const local = node.localName.toLowerCase()
    if (!['fileattachment', 'itemattachment', 'referenceattachment'].includes(local)) continue
    const idNode = kid(node, 'AttachmentId') ?? findDescendant(node, 'AttachmentId')
    const id = (attr(idNode, 'Id') ?? textOf(idNode) ?? '').trim()
    if (!id) continue
    const contentId = textOf(kid(node, 'ContentId'))
    const attachment: Attachment = {
      id,
      filename: textOf(kid(node, 'Name')) || 'attachment',
      contentType: textOf(kid(node, 'ContentType')) || 'application/octet-stream',
      size: toNumber(textOf(kid(node, 'Size')))
    }
    if (contentId) attachment.contentId = contentId
    if (textOf(kid(node, 'IsInline')).toLowerCase() === 'true') attachment.inline = true
    list.push(attachment)
  }
  return list
}

function isDraftFolder(account: Account, folderPath: string): boolean {
  try {
    return getFolders(account.id).some((folder) => folder.path === folderPath && folder.kind === 'drafts')
  } catch {
    return false
  }
}

function summaryFromEws(
  account: Account,
  folderPath: string,
  item: XmlNode,
  draftFolder: boolean
): MessageSummary {
  const remoteId = itemIdOf(item)
  const uid = hashId(remoteId)
  const body = bodyParts(kid(item, 'Body'))
  const dateText =
    textOf(kid(item, 'DateTimeReceived')) ||
    textOf(kid(item, 'DateTimeSent')) ||
    textOf(kid(item, 'DateTimeCreated'))
  const parsedDate = dateText ? Date.parse(dateText) : Number.NaN
  const attachments = parseAttachmentList(item)
  const headers = headersFromEws(item)
  const labels = kids(kid(item, 'Categories'), 'String')
    .map((node) => textOf(node))
    .filter(Boolean)
  const flagStatus = textOf(kid(kid(item, 'Flag'), 'FlagStatus')).toLowerCase()
  const isRead = textOf(kid(item, 'IsRead')).toLowerCase()
  const hasAttachments =
    textOf(kid(item, 'HasAttachments')).toLowerCase() === 'true' || Boolean(attachments && attachments.length)
  const conversationId =
    attr(kid(item, 'ConversationId'), 'Id') || textOf(kid(item, 'ConversationId')) || undefined
  const snippet = (body.text || '').replace(/\s+/g, ' ').trim().slice(0, 200)
  const summary: MessageSummary = {
    id: messageKey(account.id, folderPath, uid),
    accountId: account.id,
    folderPath,
    uid,
    remoteId,
    messageId: textOf(kid(item, 'InternetMessageId')),
    threadId: conversationId,
    subject: textOf(kid(item, 'Subject')),
    from: singleRecipient(kid(item, 'From') ?? kid(item, 'Sender')),
    to: recipientsOf(item, 'ToRecipients'),
    cc: recipientsOf(item, 'CcRecipients'),
    date: Number.isFinite(parsedDate) ? parsedDate : Date.now(),
    snippet,
    unread: isRead === 'false',
    starred: flagStatus === 'flagged',
    answered: false,
    draft: draftFolder,
    hasAttachments,
    attachments: attachments && attachments.length ? attachments : undefined,
    labels,
    size: toNumber(textOf(kid(item, 'Size'))),
    accountColor: account.color,
    accountEmail: account.email
  }
  if (headers['list-unsubscribe']) summary.listUnsubscribe = headers['list-unsubscribe']
  return applyCategory(summary)
}

/* -------------------------------------------------------------------------- */
/* Folders                                                                    */
/* -------------------------------------------------------------------------- */

const WELL_KNOWN_FOLDERS: { id: string; kind: FolderKind; name: string }[] = [
  { id: 'inbox', kind: 'inbox', name: 'Inbox' },
  { id: 'sentitems', kind: 'sent', name: 'Sent Items' },
  { id: 'drafts', kind: 'drafts', name: 'Drafts' },
  { id: 'deleteditems', kind: 'trash', name: 'Deleted Items' },
  { id: 'junkemail', kind: 'spam', name: 'Junk Email' },
  { id: 'archive', kind: 'archive', name: 'Archive' }
]

const FOLDER_ADDITIONAL_PROPERTIES =
  '<t:AdditionalProperties>' +
  '<t:FieldURI FieldURI="folder:DisplayName"/>' +
  '<t:FieldURI FieldURI="folder:TotalCount"/>' +
  '<t:FieldURI FieldURI="folder:UnreadCount"/>' +
  '<t:FieldURI FieldURI="folder:ChildFolderCount"/>' +
  '<t:FieldURI FieldURI="folder:ParentFolderId"/>' +
  '</t:AdditionalProperties>'

interface ResolvedWellKnownFolder {
  path: string
  name: string
  total: number
  unread: number
  parentPath?: string
}

async function getWellKnownFolder(
  account: Account,
  distinguishedId: string
): Promise<ResolvedWellKnownFolder | undefined> {
  const body =
    '<m:GetFolder>' +
    `<m:FolderShape><t:BaseShape>IdOnly</t:BaseShape>${FOLDER_ADDITIONAL_PROPERTIES}</m:FolderShape>` +
    `<m:FolderIds><t:DistinguishedFolderId Id="${escapeXml(distinguishedId)}"/></m:FolderIds>` +
    '</m:GetFolder>'
  const root = await ewsPost(account, body)
  const messages = assertResponseOk(root, 'GetFolder')
  const container = messages[0] ?? root
  const folder = findDescendant(container, 'Folder')
  if (!folder) return undefined
  const path = attr(kid(folder, 'FolderId'), 'Id') ?? ''
  if (!path) return undefined
  return {
    path,
    name: textOf(kid(folder, 'DisplayName')),
    total: toNumber(textOf(kid(folder, 'TotalCount'))),
    unread: toNumber(textOf(kid(folder, 'UnreadCount'))),
    parentPath: attr(kid(folder, 'ParentFolderId'), 'Id') || undefined
  }
}

async function findEwsFolders(account: Account): Promise<Folder[]> {
  const body =
    '<m:FindFolder Traversal="Deep">' +
    `<m:FolderShape><t:BaseShape>IdOnly</t:BaseShape>${FOLDER_ADDITIONAL_PROPERTIES}</m:FolderShape>` +
    '<m:Restriction><t:IsEqualTo><t:FieldURI FieldURI="folder:FolderClass"/>' +
    '<t:FieldURIOrConstant><t:Constant Value="IPF.Note"/></t:FieldURIOrConstant></t:IsEqualTo></m:Restriction>' +
    '<m:ParentFolderIds><t:DistinguishedFolderId Id="msgfolderroot"/></m:ParentFolderIds>' +
    '</m:FindFolder>'
  const root = await ewsPost(account, body)
  const messages = assertResponseOk(root, 'FindFolder')
  const containers = messages.length ? messages : [root]
  const folderNodes: XmlNode[] = []
  for (const container of containers) {
    const rootFolder = kid(container, 'RootFolder') ?? findDescendant(container, 'RootFolder') ?? container
    collectFolderNodes(rootFolder, folderNodes)
  }
  const out: Folder[] = []
  const seen = new Set<string>()
  for (const node of folderNodes) {
    const path = attr(kid(node, 'FolderId'), 'Id') ?? ''
    if (!path || seen.has(path)) continue
    seen.add(path)
    out.push({
      accountId: account.id,
      path,
      name: textOf(kid(node, 'DisplayName')) || '(Unnamed)',
      delimiter: '/',
      kind: 'custom',
      total: toNumber(textOf(kid(node, 'TotalCount'))),
      unread: toNumber(textOf(kid(node, 'UnreadCount'))),
      parentPath: attr(kid(node, 'ParentFolderId'), 'Id') || undefined
    })
  }
  return out
}

export async function testEwsConnection(account: Account): Promise<void> {
  const body =
    '<m:GetFolder><m:FolderShape><t:BaseShape>IdOnly</t:BaseShape></m:FolderShape>' +
    '<m:FolderIds><t:DistinguishedFolderId Id="inbox"/></m:FolderIds></m:GetFolder>'
  const root = await ewsPost(account, body)
  const messages = assertResponseOk(root, 'GetFolder')
  const container = messages[0] ?? root
  if (!findDescendant(container, 'Folder')) {
    throw new EwsError('EWS connection test failed: inbox folder was not returned', 'ErrorFolderNotFound')
  }
}

export async function listEwsFolders(account: Account): Promise<Folder[]> {
  const resolved = new Map<string, Folder>()
  const order: string[] = []
  const add = (folder: Folder): void => {
    if (!folder.path || resolved.has(folder.path)) return
    resolved.set(folder.path, folder)
    order.push(folder.path)
  }
  const distinguishedKinds = new Map<string, FolderKind>()
  for (const wellKnown of WELL_KNOWN_FOLDERS) {
    try {
      const folder = await getWellKnownFolder(account, wellKnown.id)
      if (!folder) continue
      distinguishedKinds.set(folder.path, wellKnown.kind)
      add({
        accountId: account.id,
        path: folder.path,
        name: folder.name || wellKnown.name,
        delimiter: '/',
        kind: wellKnown.kind,
        total: folder.total,
        unread: folder.unread,
        parentPath: folder.parentPath
      })
    } catch (error) {
      if (wellKnown.id === 'inbox') throw error
    }
  }
  try {
    const discovered = await findEwsFolders(account)
    for (const folder of discovered) {
      const kind = distinguishedKinds.get(folder.path) ?? 'custom'
      add({ ...folder, kind })
    }
  } catch {
    // FindFolder is best effort; keep the well-known folders that resolved.
  }
  return order.map((path) => resolved.get(path)!).filter(Boolean)
}

/* -------------------------------------------------------------------------- */
/* FindItem / search                                                          */
/* -------------------------------------------------------------------------- */

const FIND_ITEM_SHAPE =
  '<m:ItemShape>' +
  '<t:BaseShape>AllProperties</t:BaseShape>' +
  '<t:IncludeMimeContent>false</t:IncludeMimeContent>' +
  '<t:BodyType>Text</t:BodyType>' +
  '<t:FilterHtmlContent>true</t:FilterHtmlContent>' +
  '</m:ItemShape>'

async function findEwsItems(
  account: Account,
  folderId: string,
  options: { query?: string; limit: number; draftFolder?: boolean }
): Promise<MessageSummary[]> {
  const max = Math.max(1, Math.floor(options.limit) || 1)
  const draftFolder = options.draftFolder ?? isDraftFolder(account, folderId)
  const queryXml = options.query ? `<m:QueryString>${escapeXml(options.query)}</m:QueryString>` : ''
  const body =
    '<m:FindItem Traversal="Shallow">' +
    FIND_ITEM_SHAPE +
    `<m:IndexedPageItemView MaxEntriesReturned="${max}" Offset="0" BasePoint="Beginning"/>` +
    '<m:SortOrder><t:FieldOrder Order="Descending"><t:FieldURI FieldURI="item:DateTimeReceived"/></t:FieldOrder></m:SortOrder>' +
    `<m:ParentFolderIds><t:FolderId Id="${escapeXml(folderId)}"/></m:ParentFolderIds>` +
    queryXml +
    '</m:FindItem>'
  const root = await ewsPost(account, body)
  const messages = assertResponseOk(root, 'FindItem')
  const items = collectResponseItems(messages.length ? messages : [root]).filter((item) => Boolean(itemIdOf(item)))
  const summaries: MessageSummary[] = []
  for (const item of items) {
    const summary = summaryFromEws(account, folderId, item, draftFolder)
    if (summary.remoteId) upsertMessage(summary)
    summaries.push(summary)
  }
  return summaries
}

export async function syncEwsFolder(
  account: Account,
  folderId: string,
  limit = 100
): Promise<MessageSummary[]> {
  return findEwsItems(account, folderId, { limit, draftFolder: isDraftFolder(account, folderId) })
}

async function searchFolders(account: Account): Promise<Folder[]> {
  let folders = getFolders(account.id)
  if (!folders.length) {
    const fallback: Folder[] = []
    for (const wellKnown of WELL_KNOWN_FOLDERS.filter((item) => item.kind === 'inbox' || item.kind === 'sent')) {
      try {
        const resolved = await getWellKnownFolder(account, wellKnown.id)
        if (!resolved) continue
        fallback.push({
          accountId: account.id,
          path: resolved.path,
          name: resolved.name || wellKnown.name,
          delimiter: '/',
          kind: wellKnown.kind,
          total: resolved.total,
          unread: resolved.unread,
          parentPath: resolved.parentPath
        })
      } catch {
        // try the other distinguished folder
      }
    }
    folders = fallback.length ? fallback : await listEwsFolders(account).catch(() => [])
  }
  const priority: Record<string, number> = {
    inbox: 0,
    sent: 1,
    archive: 2,
    custom: 3,
    drafts: 4,
    spam: 5,
    trash: 6
  }
  return [...folders].sort((a, b) => (priority[a.kind] ?? 3) - (priority[b.kind] ?? 3))
}

export async function searchEws(account: Account, query: string, limit = 50): Promise<MessageSummary[]> {
  const text = String(query ?? '').trim()
  if (!text) return []
  const max = Math.max(1, Math.floor(limit) || 50)
  const folders = (await searchFolders(account)).slice(0, 20)
  const perFolder = Math.min(20, max)
  const results: { found?: MessageSummary[]; error?: unknown }[] = new Array(folders.length)
  let cursor = 0
  const worker = async () => {
    while (cursor < folders.length) {
      const index = cursor
      cursor += 1
      const folder = folders[index]
      try {
        results[index] = {
          found: await findEwsItems(account, folder.path, {
            query: text,
            limit: perFolder,
            draftFolder: folder.kind === 'drafts'
          })
        }
      } catch (error) {
        results[index] = { error }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, folders.length) }, () => worker()))
  const merged: MessageSummary[] = []
  const seen = new Set<string>()
  let succeeded = 0
  let firstError: unknown
  for (const result of results) {
    if (result?.found) {
      succeeded += 1
      for (const summary of result.found) {
        if (seen.has(summary.id)) continue
        seen.add(summary.id)
        merged.push(summary)
      }
    } else if (result?.error !== undefined && firstError === undefined) {
      firstError = result.error
    }
  }
  if (!succeeded && firstError !== undefined) throw firstError
  merged.sort((a, b) => b.date - a.date)
  return merged.slice(0, max)
}

/* -------------------------------------------------------------------------- */
/* GetItem / message detail                                                   */
/* -------------------------------------------------------------------------- */

function parseReferences(value: string): string[] {
  return value
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function replyMessageText(settings: XmlNode, container: 'InternalReply' | 'ExternalReply'): string {
  const reply = kid(settings, container)
  if (!reply) return ''
  const message = kid(reply, 'Message') ?? findDescendant(reply, 'Message')
  return message ? rawText(message).trim() : rawText(reply).trim()
}

export async function fetchEwsMessage(
  account: Account,
  folderPath: string,
  id: string
): Promise<MessageDetail> {
  const body =
    '<m:GetItem><m:ItemShape>' +
    '<t:BaseShape>AllProperties</t:BaseShape>' +
    '<t:IncludeMimeContent>false</t:IncludeMimeContent>' +
    '<t:AdditionalProperties><t:FieldURI FieldURI="item:InternetMessageHeaders"/></t:AdditionalProperties>' +
    '</m:ItemShape>' +
    `<m:ItemIds><t:ItemId Id="${escapeXml(id)}"/></m:ItemIds>` +
    '</m:GetItem>'
  const root = await ewsPost(account, body)
  const messages = assertResponseOk(root, 'GetItem')
  const items = collectResponseItems(messages.length ? messages : [root])
  const item = items.find((candidate) => itemIdOf(candidate) === id) ?? items[0]
  if (!item) throw new EwsError(`EWS message not found: ${id}`, 'ErrorItemNotFound')
  const summary = summaryFromEws(account, folderPath, item, isDraftFolder(account, folderPath))
  const bodyNode = kid(item, 'Body')
  const parsedBody = bodyParts(bodyNode)
  const headers = headersFromEws(item)
  const attachments = parseAttachmentList(item) ?? []
  const detail: MessageDetail = {
    ...summary,
    bcc: recipientsOf(item, 'BccRecipients'),
    replyTo: recipientsOf(item, 'ReplyTo'),
    text: parsedBody.text,
    html: parsedBody.html,
    rawHeaders: headers,
    attachments,
    inReplyTo: headers['in-reply-to'] || textOf(kid(item, 'InReplyTo')) || undefined,
    references: parseReferences(headers.references || textOf(kid(item, 'References')) || ''),
    listUnsubscribe: headers['list-unsubscribe'] || textOf(kid(item, 'ListUnsubscribe')) || undefined,
    listUnsubscribePost: headers['list-unsubscribe-post'] || textOf(kid(item, 'ListUnsubscribePost')) || undefined,
    remoteImagesBlocked: true
  }
  if (attachments.length) detail.hasAttachments = true
  const calendar = attachments.find(
    (file) => /\.ics$/i.test(file.filename) || file.contentType.toLowerCase() === 'text/calendar'
  )
  if (calendar && calendar.size <= MAX_CALENDAR_BYTES) {
    try {
      const calendarData = await ewsDownloadAttachment(account, calendar.id)
      detail.calendarText = calendarData.toString('utf8')
    } catch {
      // Calendar text is optional detail; ignore download failures.
    }
  }
  upsertMessage(detail, detail)
  syncInvitation(detail)
  return detail
}

/* -------------------------------------------------------------------------- */
/* Flags / move / delete                                                      */
/* -------------------------------------------------------------------------- */

export async function ewsSetFlags(
  account: Account,
  ids: string[],
  flags: { seen?: boolean; flagged?: boolean }
): Promise<void> {
  const updates: string[] = []
  if (flags.seen !== undefined) {
    updates.push(
      '<t:SetItemField><t:FieldURI FieldURI="message:IsRead"/>' +
        `<t:Message><t:IsRead>${flags.seen ? 'true' : 'false'}</t:IsRead></t:Message></t:SetItemField>`
    )
  }
  if (flags.flagged !== undefined) {
    updates.push(
      '<t:SetItemField><t:FieldURI FieldURI="item:Flag"/>' +
        `<t:Message><t:Flag><t:FlagStatus>${flags.flagged ? 'Flagged' : 'NotFlagged'}</t:FlagStatus></t:Flag></t:Message></t:SetItemField>`
    )
  }
  if (!updates.length) return
  for (const id of ids) {
    if (!id) continue
    const body =
      '<m:UpdateItem MessageDisposition="SaveOnly" ConflictResolution="AlwaysOverwrite">' +
      '<m:ItemChanges><t:ItemChange>' +
      `<t:ItemId Id="${escapeXml(id)}"/>` +
      `<t:Updates>${updates.join('')}</t:Updates>` +
      '</t:ItemChange></m:ItemChanges></m:UpdateItem>'
    const root = await ewsPost(account, body)
    assertResponseOk(root, 'UpdateItem')
  }
}

export async function ewsMove(account: Account, ids: string[], destinationId: string): Promise<void> {
  const list = ids.filter(Boolean)
  if (!list.length) return
  for (let index = 0; index < list.length; index += 50) {
    const chunk = list.slice(index, index + 50)
    const body =
      '<m:MoveItem>' +
      `<m:ToFolderId><t:FolderId Id="${escapeXml(destinationId)}"/></m:ToFolderId>` +
      `<m:ItemIds>${chunk.map((id) => `<t:ItemId Id="${escapeXml(id)}"/>`).join('')}</m:ItemIds>` +
      '</m:MoveItem>'
    const root = await ewsPost(account, body)
    assertResponseOk(root, 'MoveItem')
  }
}

export async function ewsDelete(account: Account, ids: string[]): Promise<void> {
  const list = ids.filter(Boolean)
  if (!list.length) return
  for (let index = 0; index < list.length; index += 50) {
    const chunk = list.slice(index, index + 50)
    const body =
      '<m:DeleteItem DeleteType="MoveToDeletedItems">' +
      `<m:ItemIds>${chunk.map((id) => `<t:ItemId Id="${escapeXml(id)}"/>`).join('')}</m:ItemIds>` +
      '</m:DeleteItem>'
    const root = await ewsPost(account, body)
    assertResponseOk(root, 'DeleteItem')
  }
}

/* -------------------------------------------------------------------------- */
/* Send / drafts                                                              */
/* -------------------------------------------------------------------------- */

interface EwsMessageLike {
  from?: { emailAddress?: { address?: string; name?: string } }
  subject?: string
  body?: { contentType?: string; content?: string }
  toRecipients?: unknown[]
  ccRecipients?: unknown[]
  bccRecipients?: unknown[]
  attachments?: { name?: string; contentType?: string; contentBytes?: string; contentId?: string }[]
  internetMessageHeaders?: { name?: string; value?: string }[]
}

function mailboxXml(address: string, name?: string): string {
  const nameXml = name ? `<t:Name>${escapeXml(name)}</t:Name>` : '<t:Name/>'
  return `<t:Mailbox>${nameXml}<t:EmailAddress>${escapeXml(address)}</t:EmailAddress><t:RoutingType>SMTP</t:RoutingType></t:Mailbox>`
}

function recipientMailboxXml(recipient: unknown): string {
  if (typeof recipient === 'string') return mailboxXml(recipient)
  const value = recipient as { emailAddress?: { address?: string; name?: string }; address?: string; name?: string } | undefined
  const email = value?.emailAddress?.address ?? value?.address ?? ''
  if (!email) return ''
  const name = value?.emailAddress?.name ?? value?.name
  return mailboxXml(email, name)
}

function recipientsXml(tag: string, list: unknown): string {
  if (!Array.isArray(list)) return ''
  const items = list.map(recipientMailboxXml).filter(Boolean).join('')
  return `<t:${tag}>${items}</t:${tag}>`
}

function recipientsFieldXml(tag: string, list: unknown[]): string {
  const items = list.map(recipientMailboxXml).filter(Boolean).join('')
  return `<t:${tag}>${items}</t:${tag}>`
}

function ewsBodyXml(message: EwsMessageLike): string {
  const contentType = String(message.body?.contentType ?? '').toLowerCase()
  const content = String(message.body?.content ?? '')
  const bodyType = contentType === 'text' || contentType === 'text/plain' ? 'Text' : 'HTML'
  return `<t:Body BodyType="${bodyType}">${escapeXml(content)}</t:Body>`
}

function attachmentXml(attachment: {
  name?: string
  contentType?: string
  contentBytes?: string
  contentId?: string
}): string {
  const name = attachment.name || 'attachment'
  const contentType = attachment.contentType || 'application/octet-stream'
  const content = attachment.contentBytes ?? ''
  const contentId = attachment.contentId
    ? `<t:ContentId>${escapeXml(attachment.contentId)}</t:ContentId>`
    : ''
  const inline = attachment.contentId ? '<t:IsInline>true</t:IsInline>' : ''
  return (
    '<t:FileAttachment>' +
    `<t:Name>${escapeXml(name)}</t:Name>` +
    `<t:ContentType>${escapeXml(contentType)}</t:ContentType>` +
    contentId +
    inline +
    `<t:Content>${escapeXml(content)}</t:Content>` +
    '</t:FileAttachment>'
  )
}

function buildCreateMessageXml(raw: Record<string, unknown>): string {
  const message = raw as unknown as EwsMessageLike
  const parts: string[] = ['<t:ItemClass>IPM.Note</t:ItemClass>']
  parts.push(`<t:Subject>${escapeXml(typeof message.subject === 'string' ? message.subject : '')}</t:Subject>`)
  parts.push(ewsBodyXml(message))
  const attachments = (message.attachments ?? []).filter(Boolean)
  if (attachments.length) {
    parts.push(`<t:Attachments>${attachments.map(attachmentXml).join('')}</t:Attachments>`)
  }
  const headers = (message.internetMessageHeaders ?? []).filter((header) => header && header.name)
  const inReplyTo = headers.find((header) => String(header.name).toLowerCase() === 'in-reply-to')?.value
  const references = headers.find((header) => String(header.name).toLowerCase() === 'references')?.value
  if (inReplyTo) parts.push(`<t:InReplyTo>${escapeXml(String(inReplyTo))}</t:InReplyTo>`)
  const customHeaders = headers.filter((header) => !['in-reply-to', 'references'].includes(String(header.name).toLowerCase()))
  if (customHeaders.length) {
    const headerXml = customHeaders
      .map(
        (header) =>
          `<t:InternetMessageHeader HeaderName="${escapeXml(String(header.name))}">${escapeXml(String(header.value ?? ''))}</t:InternetMessageHeader>`
      )
      .join('')
    parts.push(`<t:InternetMessageHeaders>${headerXml}</t:InternetMessageHeaders>`)
  }
  const toXml = recipientsXml('ToRecipients', message.toRecipients)
  if (toXml) parts.push(toXml)
  const ccXml = recipientsXml('CcRecipients', message.ccRecipients)
  if (ccXml) parts.push(ccXml)
  const bccXml = recipientsXml('BccRecipients', message.bccRecipients)
  if (bccXml) parts.push(bccXml)
  const from = message.from?.emailAddress
  if (from?.address) parts.push(`<t:From>${mailboxXml(from.address, from.name)}</t:From>`)
  if (references) parts.push(`<t:References>${escapeXml(String(references))}</t:References>`)
  return parts.join('')
}

export async function ewsSend(account: Account, message: Record<string, unknown>): Promise<void> {
  const body =
    '<m:CreateItem MessageDisposition="SendAndSaveCopy">' +
    '<m:SavedItemFolderId><t:DistinguishedFolderId Id="sentitems"/></m:SavedItemFolderId>' +
    `<m:Items><t:Message>${buildCreateMessageXml(message)}</t:Message></m:Items>` +
    '</m:CreateItem>'
  const root = await ewsPost(account, body)
  assertResponseOk(root, 'CreateItem')
}

export async function ewsSendMime(account: Account, raw: Buffer): Promise<void> {
  const body =
    '<m:CreateItem MessageDisposition="SendAndSaveCopy">' +
    '<m:SavedItemFolderId><t:DistinguishedFolderId Id="sentitems"/></m:SavedItemFolderId>' +
    `<m:Items><t:Message><t:MimeContent CharacterSet="UTF-8">${raw.toString('base64')}</t:MimeContent></t:Message></m:Items>` +
    '</m:CreateItem>'
  const root = await ewsPost(account, body)
  assertResponseOk(root, 'CreateItem (MIME)')
}

function extractDraftItemId(root: XmlNode, messages: XmlNode[]): string {
  const containers = messages.length ? messages : [root]
  for (const container of containers) {
    for (const item of collectResponseItems([container])) {
      const id = itemIdOf(item)
      if (id) return id
    }
    const itemIdNode = findDescendant(container, 'ItemId')
    const fallback = attr(itemIdNode, 'Id') ?? textOf(itemIdNode)
    if (fallback) return fallback
  }
  return ''
}

export async function ewsCreateDraft(
  account: Account,
  folderId: string,
  message: Record<string, unknown>
): Promise<string> {
  const folderXml = folderId
    ? `<t:FolderId Id="${escapeXml(folderId)}"/>`
    : '<t:DistinguishedFolderId Id="drafts"/>'
  const body =
    '<m:CreateItem MessageDisposition="SaveOnly">' +
    `<m:SavedItemFolderId>${folderXml}</m:SavedItemFolderId>` +
    `<m:Items><t:Message>${buildCreateMessageXml(message)}</t:Message></m:Items>` +
    '</m:CreateItem>'
  const root = await ewsPost(account, body)
  const messages = assertResponseOk(root, 'CreateItem')
  const id = extractDraftItemId(root, messages)
  if (!id) throw new EwsError('EWS CreateItem did not return a draft ItemId', 'ErrorInvalidResponse')
  return id
}

function setItemField(fieldUri: string, innerXml: string): string {
  return `<t:SetItemField><t:FieldURI FieldURI="${fieldUri}"/><t:Message>${innerXml}</t:Message></t:SetItemField>`
}

function buildDraftUpdateFields(message: EwsMessageLike): string {
  const updates: string[] = []
  updates.push(
    setItemField('item:Subject', `<t:Subject>${escapeXml(typeof message.subject === 'string' ? message.subject : '')}</t:Subject>`)
  )
  const contentType = String(message.body?.contentType ?? '').toLowerCase()
  const bodyType = contentType === 'text' || contentType === 'text/plain' ? 'Text' : 'HTML'
  const content = String(message.body?.content ?? '')
  updates.push(setItemField('item:Body', `<t:Body BodyType="${bodyType}">${escapeXml(content)}</t:Body>`))
  if (Array.isArray(message.toRecipients)) {
    updates.push(setItemField('message:ToRecipients', recipientsFieldXml('ToRecipients', message.toRecipients)))
  }
  if (Array.isArray(message.ccRecipients)) {
    updates.push(setItemField('message:CcRecipients', recipientsFieldXml('CcRecipients', message.ccRecipients)))
  }
  if (Array.isArray(message.bccRecipients)) {
    updates.push(setItemField('message:BccRecipients', recipientsFieldXml('BccRecipients', message.bccRecipients)))
  }
  const from = message.from?.emailAddress
  if (from?.address) {
    updates.push(setItemField('message:From', `<t:From>${mailboxXml(from.address, from.name)}</t:From>`))
  }
  return updates.join('')
}

async function replaceDraft(
  account: Account,
  oldId: string,
  folderId: string,
  message: Record<string, unknown>
): Promise<string> {
  const newId = await ewsCreateDraft(account, folderId, message)
  try {
    await ewsDelete(account, [oldId])
  } catch {
    // Keep the new draft even if the old one could not be removed.
  }
  return newId
}

export async function ewsUpdateDraft(
  account: Account,
  id: string,
  folderId: string,
  message: Record<string, unknown>
): Promise<string> {
  const parsed = message as unknown as EwsMessageLike
  const hasAttachments = Array.isArray(parsed.attachments) && parsed.attachments.length > 0
  if (hasAttachments) return replaceDraft(account, id, folderId, message)
  try {
    const updates = buildDraftUpdateFields(parsed)
    if (updates.length) {
      const body =
        '<m:UpdateItem MessageDisposition="SaveOnly" ConflictResolution="AlwaysOverwrite">' +
        '<m:ItemChanges><t:ItemChange>' +
        `<t:ItemId Id="${escapeXml(id)}"/>` +
        `<t:Updates>${updates}</t:Updates>` +
        '</t:ItemChange></m:ItemChanges></m:UpdateItem>'
      const root = await ewsPost(account, body)
      assertResponseOk(root, 'UpdateItem')
    }
    return id
  } catch {
    return replaceDraft(account, id, folderId, message)
  }
}

/* -------------------------------------------------------------------------- */
/* Attachments / raw MIME                                                     */
/* -------------------------------------------------------------------------- */

export async function ewsDownloadAttachment(account: Account, attachmentId: string): Promise<Buffer> {
  const body =
    '<m:GetAttachment>' +
    '<m:AttachmentShape><t:IncludeMimeContent>false</t:IncludeMimeContent></m:AttachmentShape>' +
    `<m:AttachmentIds><t:AttachmentId Id="${escapeXml(attachmentId)}"/></m:AttachmentIds>` +
    '</m:GetAttachment>'
  const root = await ewsPost(account, body)
  const messages = assertResponseOk(root, 'GetAttachment')
  const containers = messages.length ? messages : [root]
  let mimeFallback: Buffer | undefined
  for (const container of containers) {
    const attachment =
      findDescendant(container, 'FileAttachment') ??
      findDescendant(container, 'ItemAttachment') ??
      findDescendant(container, 'ReferenceAttachment')
    if (!attachment) continue
    const contentNode = kid(attachment, 'Content') ?? findDescendant(attachment, 'Content')
    if (contentNode) {
      const encoded = rawText(contentNode).replace(/\s+/g, '')
      if (encoded) return Buffer.from(encoded, 'base64')
    }
    const mimeNode = kid(attachment, 'MimeContent') ?? findDescendant(attachment, 'MimeContent')
    if (mimeNode) {
      const encoded = rawText(mimeNode).replace(/\s+/g, '')
      if (encoded) {
        const decoded = Buffer.from(encoded, 'base64')
        if (decoded.length) mimeFallback = decoded
      }
    }
  }
  if (mimeFallback) return mimeFallback
  throw new EwsError(`EWS attachment content was not returned for ${attachmentId}`, 'ErrorInvalidResponse')
}

export async function ewsRawMessage(account: Account, messageId: string): Promise<Buffer> {
  const body =
    '<m:GetItem>' +
    '<m:ItemShape><t:BaseShape>IdOnly</t:BaseShape><t:IncludeMimeContent>true</t:IncludeMimeContent></m:ItemShape>' +
    `<m:ItemIds><t:ItemId Id="${escapeXml(messageId)}"/></m:ItemIds>` +
    '</m:GetItem>'
  const root = await ewsPost(account, body)
  const messages = assertResponseOk(root, 'GetItem')
  const containers = messages.length ? messages : [root]
  for (const container of containers) {
    const mimeNode = findDescendant(container, 'MimeContent')
    if (!mimeNode) continue
    const data = Buffer.from(rawText(mimeNode).replace(/\s+/g, ''), 'base64')
    if (data.length) return data
  }
  throw new EwsError(
    'EWS GetItem did not return MimeContent for the message (服务器未返回 MIME 内容)',
    'ErrorInvalidResponse'
  )
}

/* -------------------------------------------------------------------------- */
/* Folder mutations                                                           */
/* -------------------------------------------------------------------------- */

export async function ewsCreateFolder(account: Account, displayName: string): Promise<string> {
  const body =
    '<m:CreateFolder>' +
    '<m:ParentFolderId><t:DistinguishedFolderId Id="msgfolderroot"/></m:ParentFolderId>' +
    '<m:Folders><t:Folder>' +
    '<t:FolderClass>IPF.Note</t:FolderClass>' +
    `<t:DisplayName>${escapeXml(displayName)}</t:DisplayName>` +
    '</t:Folder></m:Folders>' +
    '</m:CreateFolder>'
  const root = await ewsPost(account, body)
  const messages = assertResponseOk(root, 'CreateFolder')
  const containers = messages.length ? messages : [root]
  for (const container of containers) {
    const folder = findDescendant(container, 'Folder')
    const id = attr(kid(folder, 'FolderId'), 'Id') ?? attr(findDescendant(container, 'FolderId'), 'Id')
    if (id) return id
  }
  throw new EwsError('EWS CreateFolder did not return a FolderId', 'ErrorInvalidResponse')
}

export async function ewsRenameFolder(
  account: Account,
  folderId: string,
  displayName: string
): Promise<void> {
  const body =
    '<m:UpdateFolder><m:FolderChanges><t:FolderChange>' +
    `<t:FolderId Id="${escapeXml(folderId)}"/>` +
    '<t:Updates><t:SetFolderField>' +
    '<t:FieldURI FieldURI="folder:DisplayName"/>' +
    `<t:Folder><t:DisplayName>${escapeXml(displayName)}</t:DisplayName></t:Folder>` +
    '</t:SetFolderField></t:Updates>' +
    '</t:FolderChange></m:FolderChanges></m:UpdateFolder>'
  const root = await ewsPost(account, body)
  assertResponseOk(root, 'UpdateFolder')
}

export async function ewsDeleteFolder(account: Account, folderId: string): Promise<void> {
  const body =
    '<m:DeleteFolder DeleteType="MoveToDeletedItems">' +
    `<m:FolderIds><t:FolderId Id="${escapeXml(folderId)}"/></m:FolderIds>` +
    '</m:DeleteFolder>'
  const root = await ewsPost(account, body)
  assertResponseOk(root, 'DeleteFolder')
}

/* -------------------------------------------------------------------------- */
/* Out of Office                                                              */
/* -------------------------------------------------------------------------- */

function oofStatusFromEws(value: string): AutoReplySettings['status'] {
  const lower = value.toLowerCase()
  if (lower === 'enabled') return 'alwaysEnabled'
  if (lower === 'scheduled') return 'scheduled'
  return 'disabled'
}

function oofStatusToEws(status: AutoReplySettings['status']): string {
  if (status === 'alwaysEnabled') return 'Enabled'
  if (status === 'scheduled') return 'Scheduled'
  return 'Disabled'
}

function oofAudienceFromEws(value: string): AutoReplySettings['externalAudience'] {
  const lower = value.toLowerCase()
  if (lower === 'all') return 'all'
  if (lower === 'known') return 'contactsOnly'
  return 'none'
}

function oofAudienceToEws(audience: AutoReplySettings['externalAudience']): string {
  if (audience === 'all') return 'All'
  if (audience === 'contactsOnly') return 'Known'
  return 'None'
}

function normalizeIsoDate(value: string | undefined): string | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) return trimmed
  const parsed = Date.parse(trimmed)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : trimmed
}

export async function ewsGetAutoReply(account: Account): Promise<AutoReplySettings> {
  const body =
    '<m:GetUserOofSettingsRequest>' +
    `<t:Mailbox><t:Address>${escapeXml(account.email)}</t:Address></t:Mailbox>` +
    '</m:GetUserOofSettingsRequest>'
  const root = await ewsPost(account, body)
  assertResponseOk(root, 'GetUserOofSettings')
  const settings = findDescendant(root, 'OofSettings') ?? root
  const state = textOf(kid(settings, 'OofState'))
  const audience = textOf(kid(settings, 'ExternalAudience'))
  const duration = kid(settings, 'Duration')
  const start = normalizeIsoDate(textOf(kid(duration, 'StartTime')))
  const end = normalizeIsoDate(textOf(kid(duration, 'EndTime')))
  const result: AutoReplySettings = {
    status: oofStatusFromEws(state),
    externalAudience: oofAudienceFromEws(audience),
    internalReplyMessage: replyMessageText(settings, 'InternalReply'),
    externalReplyMessage: replyMessageText(settings, 'ExternalReply')
  }
  if (start) result.scheduledStartDateTime = start
  if (end) result.scheduledEndDateTime = end
  return result
}

export async function ewsSetAutoReply(
  account: Account,
  config: AutoReplySettings
): Promise<AutoReplySettings> {
  const scheduled = config.status === 'scheduled'
  const start = normalizeIsoDate(config.scheduledStartDateTime) ?? config.scheduledStartDateTime ?? ''
  const end = normalizeIsoDate(config.scheduledEndDateTime) ?? config.scheduledEndDateTime ?? ''
  const durationXml = scheduled
    ? `<t:Duration><t:StartTime>${escapeXml(start)}</t:StartTime><t:EndTime>${escapeXml(end)}</t:EndTime></t:Duration>`
    : ''
  const body =
    '<m:SetUserOofSettingsRequest>' +
    `<t:Mailbox><t:Address>${escapeXml(account.email)}</t:Address></t:Mailbox>` +
    '<t:UserOofSettings>' +
    `<t:OofState>${oofStatusToEws(config.status)}</t:OofState>` +
    `<t:ExternalAudience>${oofAudienceToEws(config.externalAudience)}</t:ExternalAudience>` +
    durationXml +
    `<t:InternalReply><t:Message>${escapeXml(config.internalReplyMessage ?? '')}</t:Message></t:InternalReply>` +
    `<t:ExternalReply><t:Message>${escapeXml(config.externalReplyMessage ?? '')}</t:Message></t:ExternalReply>` +
    '</t:UserOofSettings>' +
    '</m:SetUserOofSettingsRequest>'
  const root = await ewsPost(account, body)
  assertResponseOk(root, 'SetUserOofSettings')
  const result: AutoReplySettings = {
    status: config.status,
    externalAudience: config.externalAudience,
    internalReplyMessage: config.internalReplyMessage ?? '',
    externalReplyMessage: config.externalReplyMessage ?? ''
  }
  if (scheduled) {
    if (start) result.scheduledStartDateTime = start
    if (end) result.scheduledEndDateTime = end
  }
  return result
}

/* -------------------------------------------------------------------------- */
/* Test seams (pure helpers)                                                  */
/* -------------------------------------------------------------------------- */

export const __test = {
  parseXml,
  decodeXml,
  escapeXml,
  parseSoapResponse,
  responseMessageNodes,
  md4,
  buildNtlmType1,
  parseNtlmType2,
  buildNtlmType3,
  ntlmV2Hash,
  splitNtlmUsername
}

import { app } from 'electron'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const MAX_HELPER_OUTPUT = 192 * 1024 * 1024

interface HelperCommand {
  executable: string
  prefixArgs: string[]
}

interface HelloHelperResult {
  ok: boolean
  result: string
}

interface EwsHelperResponse {
  ok: boolean
  status?: number
  headers?: Record<string, string[]>
  body?: string
  error?: string
  errorType?: string
}

function helperCommands(): HelperCommand[] {
  const appRoot = typeof app.getAppPath === 'function' ? app.getAppPath() : process.cwd()
  const root = app.isPackaged ? process.resourcesPath : appRoot
  const published = app.isPackaged
    ? path.join(root, 'hello', 'HelloHelper.exe')
    : path.join(
        root,
        'hello-helper',
        'bin',
        'Release',
        'net8.0-windows10.0.26100.0',
        'win-x64',
        'publish',
        'HelloHelper.exe'
      )
  const commands: HelperCommand[] = []
  if (fs.existsSync(published)) commands.push({ executable: published, prefixArgs: [] })

  const dll = app.isPackaged
    ? path.join(root, 'hello', 'HelloHelper.dll')
    : path.join(root, 'hello-helper', 'bin', 'Release', 'net8.0-windows10.0.26100.0', 'HelloHelper.dll')
  if (fs.existsSync(dll)) {
    const dotnet = fs.existsSync('C:\\Program Files\\dotnet\\dotnet.exe')
      ? 'C:\\Program Files\\dotnet\\dotnet.exe'
      : 'dotnet'
    commands.push({ executable: dotnet, prefixArgs: [dll] })
  }
  return commands
}

function helperErrorCode(errorType: string | undefined, message: string): string {
  if (/TaskCanceled|Timeout|OperationCanceled/i.test(errorType ?? '') || /\btimeout\b|timed out/i.test(message)) {
    return 'ETIMEDOUT'
  }
  if (/AuthenticationException|SslException/i.test(errorType ?? '') || /certificate|SSL|TLS/i.test(message)) {
    return 'TLSError'
  }
  if (/connection refused|actively refused/i.test(message)) return 'ECONNREFUSED'
  if (/connection (was )?reset|forcibly closed|aborted/i.test(message)) return 'ECONNRESET'
  if (/no such host|name or service not known|could not resolve/i.test(message)) return 'ENOTFOUND'
  if (/network is unreachable|host is unreachable/i.test(message)) return 'ENETUNREACH'
  return 'HelperError'
}

async function runHelper<T>(args: string[], input: string, timeoutMs: number): Promise<T> {
  if (process.platform !== 'win32') {
    throw new Error('Windows integrated authentication is only available on Windows')
  }
  const commands = helperCommands()
  if (!commands.length) {
    throw new Error('Windows helper is not built. Run "npm run build:hello" first.')
  }

  let lastError: unknown
  for (const command of commands) {
    try {
      const stdout = await new Promise<string>((resolve, reject) => {
        const child = execFile(
          command.executable,
          [...command.prefixArgs, ...args],
          {
            encoding: 'utf8',
            timeout: timeoutMs + 10_000,
            windowsHide: true,
            maxBuffer: MAX_HELPER_OUTPUT
          },
          (error, output, stderr) => {
            if (error) {
              reject(new Error(stderr.trim() || error.message))
              return
            }
            resolve(output)
          }
        )
        child.stdin?.on('error', () => undefined)
        child.stdin?.end(input, 'utf8')
      })
      return JSON.parse(stdout.trim()) as T
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}

export async function runWindowsHello(mode: 'check' | 'verify'): Promise<HelloHelperResult> {
  return await runHelper<HelloHelperResult>([mode], '', 130_000)
}

export interface WindowsAuthResponse {
  status: number
  headers: Record<string, string[]>
  body: Buffer
}

export async function postWithWindowsAuth(
  url: string,
  body: Buffer,
  insecureTls: boolean,
  timeoutMs = 60_000
): Promise<WindowsAuthResponse> {
  const response = await runHelper<EwsHelperResponse>(
    ['ews'],
    JSON.stringify({
      url,
      body: body.toString('base64'),
      insecureTls,
      timeoutMs
    }),
    timeoutMs + 15_000
  )
  if (!response.ok) {
    const message = response.error || 'Windows integrated authentication request failed'
    throw Object.assign(new Error(message), {
      code: helperErrorCode(response.errorType, message)
    })
  }
  return {
    status: response.status ?? 0,
    headers: response.headers ?? {},
    body: Buffer.from(response.body ?? '', 'base64')
  }
}

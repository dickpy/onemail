import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { loginProviders, type LoginProvider } from '../shared/aiProviders'
import { localUrl } from './aiRuntime'
import { isNativeLogin } from '../shared/aiProviders'
import { signInNative } from './aiLogin'

const run = promisify(execFile)

export function localAIEndpoint(service: 'magpie' | 'ollama') {
  if (service === 'ollama') {
    const host = process.env.OLLAMA_HOST?.trim()
    if (host) {
      const url = host.includes('://') ? host : 'http://' + host
      if (localUrl(url)) return new URL(url).origin + '/v1'
    }
    return 'http://127.0.0.1:11434/v1'
  }
  const config = process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config')
  try {
    const { port } = JSON.parse(readFileSync(path.join(config, 'magpie', 'settings.json'), 'utf8'))
    if (Number.isInteger(port) && port > 0 && port <= 65535) return 'http://127.0.0.1:' + port + '/v1'
  } catch {
    // The default port also works before Magpie has written any settings.
  }
  return 'http://127.0.0.1:3425/v1'
}

async function magpieBinary() {
  if (process.platform === 'win32') {
    try {
      const { stdout } = await run('reg.exe', ['query', 'HKCR\\magpie\\shell\\open\\command', '/ve'], { windowsHide: true, encoding: 'buffer' })
      // The registered executable may be a portable download outside PATH.
      for (const encoding of ['utf-8', 'gb18030']) {
        const file = /"([^"]*\\magpie(?:-windows-(?:amd64|arm64))?\.exe)"/i.exec(new TextDecoder(encoding).decode(stdout))?.[1]
        if (file && path.isAbsolute(file) && existsSync(file)) return file
      }
    } catch {
      // CLI installations can be available on PATH alone.
    }
  }
  return process.platform === 'win32' ? 'magpie.exe' : 'magpie'
}

let pendingLogin = false
const builtInLogin = new Set<LoginProvider>(['codex', 'claude', 'gemini', 'copilot'])

export async function signInAI(provider: LoginProvider, inputs?: Record<string, string>): Promise<{ ok: boolean; message?: string }> {
  if (isNativeLogin(provider)) return signInNative(provider, inputs)
  if (!Object.values(loginProviders).includes(provider)) return { ok: false, message: 'unsupported provider' }
  if (pendingLogin) return { ok: false, message: 'sign-in already in progress' }
  pendingLogin = true
  try {
    // Built-in subscriptions and community plugins keep their credentials in Magpie.
    const args = builtInLogin.has(provider)
      ? ['accounts', 'add', provider]
      : ['plugin', 'login', provider]
    await run(await magpieBinary(), args, { windowsHide: true, timeout: 180_000 })
    return { ok: true }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  } finally {
    pendingLogin = false
  }
}

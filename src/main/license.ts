import os from 'node:os'
import type { LicenseStatus } from '../shared/types'
import { readJson, readSecret, writeJson, writeSecret } from './store'

const ORGANIZATION_ID = '9b7a299c-7c29-4e4e-adb7-35c9a4176fee'
const WINDOWS_BENEFIT_ID = 'f8165679-4a7a-4f87-b040-f53a14daf48f'
const BASE = 'https://api.polar.sh/v1/customer-portal/license-keys/'

interface StoredLicense {
  activationId?: string
  status?: string
  benefitId?: string
  customerEmail?: string
  lastValidatedAt?: number
}

function load(): StoredLicense {
  return readJson<StoredLicense>('license', {})
}

function save(value: StoredLicense): void {
  writeJson('license', value)
}

function currentStatus(message = '未激活'): LicenseStatus {
  const value = load()
  return {
    active: ['granted', 'active'].includes(value.status ?? ''),
    status: value.status,
    benefitId: value.benefitId,
    customerEmail: value.customerEmail,
    lastValidatedAt: value.lastValidatedAt,
    message
  }
}

async function polar(path: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ organization_id: ORGANIZATION_ID, ...body })
  })
  const text = await response.text()
  let json: Record<string, unknown> = {}
  try {
    json = JSON.parse(text) as Record<string, unknown>
  } catch {
    // keep raw
  }
  if (!response.ok) {
    const detail = (json.detail ?? json.error ?? text).toString()
    throw new Error(`授权服务器返回 ${response.status}：${detail.slice(0, 300)}`)
  }
  return json
}

export function getLicenseStatus(): LicenseStatus {
  const key = readSecret('polar-key')
  if (!key) return currentStatus('未激活')
  return currentStatus('已保存授权')
}

export async function activateLicense(key: string): Promise<LicenseStatus> {
  const trimmed = key.trim()
  if (!trimmed) throw new Error('请输入授权码')
  const activation = await polar('activate', { key: trimmed, label: os.hostname() })
  const licenseKey = (activation.license_key ?? {}) as Record<string, unknown>
  const customer = (activation.customer ?? licenseKey.customer ?? {}) as Record<string, unknown>
  const benefit = (activation.benefit ?? licenseKey.benefit ?? {}) as Record<string, unknown>
  const stored: StoredLicense = {
    activationId: activation.id ? String(activation.id) : undefined,
    status: String(licenseKey.status ?? 'granted'),
    benefitId: benefit.id ? String(benefit.id) : WINDOWS_BENEFIT_ID,
    customerEmail: customer.email ? String(customer.email) : undefined,
    lastValidatedAt: Date.now()
  }
  writeSecret('polar-key', trimmed)
  save(stored)
  return currentStatus('授权已激活')
}

export async function deactivateLicense(): Promise<LicenseStatus> {
  const key = readSecret('polar-key')
  const stored = load()
  if (key && stored.activationId) {
    try {
      await polar('deactivate', { key, activation_id: stored.activationId })
    } catch {
      // deactivate is best effort
    }
  }
  writeSecret('polar-key', undefined)
  save({})
  return currentStatus('已移除授权')
}

export async function validateLicense(): Promise<LicenseStatus> {
  const key = readSecret('polar-key')
  if (!key) return currentStatus('未激活')
  try {
    const result = await polar('validate', { key })
    const licenseKey = (result.license_key ?? result) as Record<string, unknown>
    const status = String(licenseKey.status ?? '')
    const stored = load()
    save({ ...stored, status, lastValidatedAt: Date.now() })
    return currentStatus(status === 'granted' ? '授权有效' : `授权状态：${status}`)
  } catch (error) {
    return { ...currentStatus(error instanceof Error ? error.message : String(error)), active: false }
  }
}

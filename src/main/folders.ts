import type { Folder, Label } from '../shared/types'
import { loadLabels, readJson, saveLabels, writeJson } from './store'

export function getFolders(accountId?: string): Folder[] {
  const folders = readJson<Folder[]>('folders', [])
  return accountId ? folders.filter((folder) => folder.accountId === accountId) : folders
}

export function saveFolders(accountId: string, next: Folder[]): void {
  const all = readJson<Folder[]>('folders', []).filter((folder) => folder.accountId !== accountId)
  writeJson('folders', [...all, ...next])
}

export function removeFolders(accountId: string): void {
  writeJson('folders', readJson<Folder[]>('folders', []).filter((folder) => folder.accountId !== accountId))
}

export function getLabels(accountId?: string): Label[] {
  const labels = loadLabels()
  return accountId ? labels.filter((label) => label.accountId === accountId) : labels
}

export function saveLabel(label: Label): Label {
  const labels = loadLabels()
  const index = labels.findIndex((item) => item.id === label.id)
  if (index >= 0) labels[index] = label
  else labels.push(label)
  saveLabels(labels)
  return label
}

export function removeLabel(id: string): void {
  saveLabels(loadLabels().filter((label) => label.id !== id))
}

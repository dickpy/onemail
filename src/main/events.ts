import type { AppEvent } from '../shared/types'

const listeners = new Set<(event: AppEvent) => void>()

export function emit(event: AppEvent): void {
  for (const listener of listeners) {
    try {
      listener(event)
    } catch (error) {
      console.error('[event]', error)
    }
  }
}

export function onEvent(listener: (event: AppEvent) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

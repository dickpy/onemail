import type { onemailAPI } from '../../shared/types'

declare global {
  interface Window {
    onemail: onemailAPI
  }
}

export {}

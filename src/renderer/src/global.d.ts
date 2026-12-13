import type { OnemailAPI } from '../../shared/types'

declare global {
  interface Window {
    onemail: OnemailAPI
  }
}

export {}

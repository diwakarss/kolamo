import type { SsgApi } from '../shared/ipc'

declare global {
  interface Window {
    ssg: SsgApi
  }
}

export {}

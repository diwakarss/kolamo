import type { SsgApi } from '../shared/ipc'
import type { StudyApi } from '../shared/pack'

declare global {
  interface Window {
    /** Legacy SQL sandbox bridge (channels `ssg:*`). */
    ssg: SsgApi
    /** Pack system bridge (channels `study:*`, job events on `study:job`). */
    study: StudyApi
  }
}

export {}

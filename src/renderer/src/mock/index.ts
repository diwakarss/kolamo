import { ssgMock } from './ssg'
import { studyMock } from './study'

/** Installs window.study and window.ssg backed by in-memory mocks (browser preview only). */
export function installMock(): void {
  const w = window as unknown as { study: typeof studyMock; ssg: typeof ssgMock }
  w.study = studyMock
  w.ssg = ssgMock
}

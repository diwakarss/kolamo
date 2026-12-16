// Which browser permissions the app's own window may use. Electron grants every permission by default; this closes that.
// Only the top-level app page may use the few the app needs (timer notifications, copying text, fullscreen); any frame
// inside it (a custom tool's sealed frame) and every other permission (camera, microphone, location, USB, MIDI, ...) is
// refused. Pure, so it is tested without Electron. See docs/SECURITY.md.
const ALLOWED = new Set(['notifications', 'clipboard-sanitized-write', 'fullscreen'])

export function permissionAllowed(permission: string, isMainFrame: boolean | undefined): boolean {
  return isMainFrame === true && ALLOWED.has(permission)
}

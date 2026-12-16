import { describe, expect, it } from 'vitest'
import { permissionAllowed } from '../src/main/permissions'

describe('browser permissions', () => {
  it('the top-level page may use notifications, copying and fullscreen only', () => {
    for (const p of ['notifications', 'clipboard-sanitized-write', 'fullscreen']) expect(permissionAllowed(p, true)).toBe(true)
    for (const p of ['media', 'geolocation', 'midi', 'midiSysex', 'usb', 'serial', 'hid', 'clipboard-read', 'display-capture', 'openExternal', 'pointerLock', 'idle-detection', 'unknown']) expect(permissionAllowed(p, true), p).toBe(false)
  })
  it('a frame inside the page (a custom tool) gets nothing, and an unknown frame is treated as a frame', () => {
    for (const p of ['notifications', 'clipboard-sanitized-write', 'fullscreen', 'media', 'geolocation']) { expect(permissionAllowed(p, false), p).toBe(false); expect(permissionAllowed(p, undefined), p).toBe(false) }
  })
})

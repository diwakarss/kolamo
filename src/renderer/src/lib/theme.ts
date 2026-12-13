import { useSyncExternalStore } from 'react'

export type ThemeMode = 'system' | 'light' | 'dark'

const KEY = 'ssg.theme'
const listeners = new Set<() => void>()
const media = window.matchMedia('(prefers-color-scheme: dark)')

function read(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch {
    /* storage unavailable */
  }
  return 'system'
}

let mode: ThemeMode = read()

function apply(): void {
  const el = document.documentElement
  if (mode === 'system') el.removeAttribute('data-theme')
  else el.setAttribute('data-theme', mode)
}
const emit = (): void => listeners.forEach((l) => l())
media.addEventListener('change', emit)

export function initTheme(): void {
  apply()
}

export function setThemeMode(m: ThemeMode): void {
  mode = m
  try {
    localStorage.setItem(KEY, m)
  } catch {
    /* ignore */
  }
  apply()
  emit()
}

const subscribe = (cb: () => void): (() => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
const isDark = (): boolean => mode === 'dark' || (mode === 'system' && media.matches)

export function useTheme(): { mode: ThemeMode; dark: boolean; setMode: (m: ThemeMode) => void } {
  const m = useSyncExternalStore(subscribe, () => mode)
  const dark = useSyncExternalStore(subscribe, isDark)
  return { mode: m, dark, setMode: setThemeMode }
}

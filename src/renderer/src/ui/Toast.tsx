import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export type ToastTone = 'info' | 'success' | 'error'
export interface ToastOptions {
  title: string
  message?: string
  tone?: ToastTone
  /** ms; 0 = sticky. Default 4500 (errors 8000). */
  duration?: number
  action?: { label: string; onClick: () => void }
}
interface ToastItem extends ToastOptions {
  id: number
}
export interface ToastApi {
  toast: (o: ToastOptions) => void
  success: (title: string, message?: string) => void
  error: (title: string, message?: string) => void
  info: (title: string, message?: string) => void
}

const Ctx = createContext<ToastApi | null>(null)

export function ToastProvider({ children }: { children: ReactNode }): JSX.Element {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)
  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), [])
  const toast = useCallback(
    (o: ToastOptions) => {
      const id = ++seq.current
      setItems((l) => [...l.slice(-3), { ...o, id }])
      const d = o.duration ?? (o.tone === 'error' ? 8000 : 4500)
      if (d > 0) window.setTimeout(() => dismiss(id), d)
    },
    [dismiss]
  )
  const api = useMemo<ToastApi>(
    () => ({
      toast,
      success: (title, message) => toast({ title, message, tone: 'success' }),
      error: (title, message) => toast({ title, message, tone: 'error' }),
      info: (title, message) => toast({ title, message, tone: 'info' })
    }),
    [toast]
  )
  return (
    <Ctx.Provider value={api}>
      {children}
      {createPortal(
        <div className="ui-toasts" role="region" aria-label="Notifications" aria-live="polite">
          {items.map((t) => (
            <div key={t.id} className={`ui-toast ui-toast-${t.tone ?? 'info'}`} role={t.tone === 'error' ? 'alert' : 'status'}>
              {t.tone === 'success' ? <CheckCircle2 size={18} /> : t.tone === 'error' ? <AlertCircle size={18} /> : <Info size={18} />}
              <div className="ui-toast-text">
                <div className="ui-toast-title">{t.title}</div>
                {t.message && <div className="ui-toast-msg">{t.message}</div>}
              </div>
              {t.action && (
                <button className="ui-toast-action" onClick={() => { t.action?.onClick(); dismiss(t.id) }}>
                  {t.action.label}
                </button>
              )}
              <button className="ui-toast-x" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
                <X size={14} />
              </button>
            </div>
          ))}
        </div>,
        document.body
      )}
    </Ctx.Provider>
  )
}

export function useToast(): ToastApi {
  const c = useContext(Ctx)
  if (!c) throw new Error('useToast must be used inside <ToastProvider>')
  return c
}

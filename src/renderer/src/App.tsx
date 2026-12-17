import { Compass, Home, Moon, PanelRight, RotateCcw, Settings as SettingsIcon, Sparkles, Sun } from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { APP_NAME } from '../../shared/pack'
import { isPageTab, packTabs } from '../../shared/tabs'
import { AppBar } from './components/AppBar'
import { CommandPalette } from './components/CommandPalette'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Onboarding } from './components/Onboarding'
import { Rail } from './components/Rail'
import { TutorPanel } from './components/TutorPanel'
import { useCommands } from './lib/commands'
import { storeGet, storeSet } from './lib/format'
import { PackIcon } from './lib/icons'
import { packPlace, useScrollMemory } from './lib/place'
import { navigate, paths, useRoute } from './lib/router'
import { saveSettings, usePack, usePacks, useSettings } from './lib/study'
import { setThemeMode, useTheme } from './lib/theme'
import { TutorContextProvider, useTutorCommands } from './lib/tutorContext'
import { ToolVerifierHost } from './instruments/custom/ToolVerifierHost'
import { Library } from './pages/Library'
import { PackLayout } from './pages/pack/PackLayout'
import { Settings } from './pages/Settings'
import { Button, EmptyState, Skeleton, ToastProvider } from './ui'

function PageSkeleton(): JSX.Element {
  return <div className="page"><div className="u-stack-lg"><Skeleton height={34} width="46%" /><Skeleton lines={4} /><Skeleton height={140} radius={12} /></div></div>
}

const Studio = lazy(() => import('./pages/studio/Studio').then((m) => ({ default: m.Studio })))
const DevKit = import.meta.env.VITE_WEB_PREVIEW ? lazy(() => import('./pages/DevKit')) : null
const SealedLab = import.meta.env.VITE_WEB_PREVIEW ? lazy(() => import('./pages/SealedLab')) : null

const RAIL_KEY = 'payirchi.rail.collapsed'
const TUTOR_KEY = 'payirchi.tutor.open'

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable || !!el.closest?.('.cm-editor')
}

function Shell(): JSX.Element {
  const route = useRoute()
  const settings = useSettings()
  const packs = usePacks()
  const theme = useTheme()
  const [collapsed, setCollapsed] = useState(() => storeGet(RAIL_KEY) === '1')
  const [tutorOpen, setTutorOpen] = useState(() => storeGet(TUTOR_KEY) === '1')
  const [palette, setPalette] = useState(false)
  const currentPackId = route.name === 'pack' ? route.packId ?? null : null
  const currentPack = usePack(currentPackId ?? undefined)
  const lastPackId = settings.data?.lastPackId ?? null

  useEffect(() => {
    document.title = APP_NAME
  }, [])
  // theme from persisted settings
  useEffect(() => {
    if (settings.data) setThemeMode(settings.data.theme)
  }, [settings.data?.theme]) // eslint-disable-line react-hooks/exhaustive-deps
  // remember the last pack
  useEffect(() => {
    if (currentPackId && settings.data && settings.data.lastPackId !== currentPackId) void saveSettings({ lastPackId: currentPackId })
  }, [currentPackId]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleTutor = (): void =>
    setTutorOpen((o) => {
      storeSet(TUTOR_KEY, o ? '0' : '1')
      return !o
    })
  const [prefill, setPrefill] = useState<{ text: string; n: number } | null>(null)
  useTutorCommands((c) => {
    if (!stateRef.current.isPack) return
    setTutorOpen(c.open)
    storeSet(TUTOR_KEY, c.open ? '1' : '0')
    if (c.open && c.prefill) setPrefill((p) => ({ text: c.prefill as string, n: (p?.n ?? 0) + 1 }))
  })
  const toggleRail = (): void =>
    setCollapsed((c) => {
      storeSet(RAIL_KEY, c ? '0' : '1')
      return !c
    })

  const pickedPackId = currentPackId ?? lastPackId ?? packs.data?.[0]?.manifest.id ?? null
  // `g r` needs a pack with something to review.
  const reviewable = (p: { counts: { items: number }; manifest: { tabs?: { id: string; hidden?: boolean }[] } }): boolean => p.counts.items > 0 && !p.manifest.tabs?.some((t) => t.id === 'review' && t.hidden)
  const picked = packs.data?.find((p) => p.manifest.id === pickedPackId)
  const reviewPackId = picked && reviewable(picked) ? pickedPackId : null

  // Global shortcuts: ctrl+k palette, ctrl+/ tutor, g l / g r chords.
  const chord = useRef<number>(0)
  const stateRef = useRef({ reviewPackId, isPack: route.name === 'pack' })
  stateRef.current = { reviewPackId, isPack: route.name === 'pack' }
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((p) => !p)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault()
        if (stateRef.current.isPack) toggleTutor()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
      const k = e.key.toLowerCase()
      if (chord.current && Date.now() - chord.current < 900) {
        chord.current = 0
        if (k === 'l') { e.preventDefault(); navigate(paths.library()) }
        else if (k === 'r' && stateRef.current.reviewPackId) { e.preventDefault(); navigate(paths.pack(stateRef.current.reviewPackId, 'review')) }
        return
      }
      if (k === 'g') chord.current = Date.now()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Built-in palette commands.
  useCommands(
    () => [
      { id: 'go:library', title: 'Go to Library', group: 'Navigate', icon: <Home size={15} />, shortcut: 'g l', run: () => navigate(paths.library()) },
      { id: 'go:settings', title: 'Open Settings', group: 'Navigate', icon: <SettingsIcon size={15} />, run: () => navigate(paths.settings()) },
      { id: 'go:studio', title: 'New pack with Pack Studio', group: 'Actions', icon: <Sparkles size={15} />, keywords: 'create generate', run: () => navigate(paths.studio()) },
      { id: 'act:theme', title: theme.dark ? 'Switch to light theme' : 'Switch to dark theme', group: 'Actions', icon: theme.dark ? <Sun size={15} /> : <Moon size={15} />, run: () => { const m = theme.dark ? 'light' : 'dark'; setThemeMode(m); void saveSettings({ theme: m }) } },
      ...(packs.data ?? []).flatMap((p) => [
        { id: `pack:${p.manifest.id}`, title: p.manifest.title, subtitle: 'Open pack', group: 'Packs', icon: <PackIcon name={p.manifest.icon} size={15} />, run: () => navigate(packPlace(p.manifest.id)) },
        ...(reviewable(p) ? [{ id: `review:${p.manifest.id}`, title: `Review: ${p.manifest.title}`, subtitle: `${p.progress.dueNow} due`, group: 'Actions', icon: <RotateCcw size={15} />, keywords: 'spaced review due', run: () => navigate(paths.pack(p.manifest.id, 'review')) }] : [])
      ])
    ],
    [packs.data, theme.dark]
  )
  const cp = currentPack.data
  useCommands(
    () =>
      cp
        ? [
            ...[{ id: 'overview', label: 'Overview' }, ...packTabs(cp).filter((t) => t.id !== 'sandbox')].map((t) => ({ id: `tab:${t.id}`, title: `${cp.manifest.title}: ${t.label}`, group: 'Navigate', run: () => navigate(isPageTab(t.id) ? paths.pack(cp.manifest.id, 'page', t.id.slice(5)) : paths.pack(cp.manifest.id, t.id as 'overview')) })),
            ...cp.lessons.map((l) => ({ id: `lesson:${l.id}`, title: l.title, subtitle: 'Lesson', group: 'Lessons', run: () => navigate(paths.pack(cp.manifest.id, 'learn', l.id)) })),
            ...cp.items.map((i) => ({ id: `item:${i.id}`, title: i.title, subtitle: i.type, group: 'Practice items', run: () => navigate(paths.pack(cp.manifest.id, 'practise', i.id)) })),
            { id: 'act:tutor', title: 'Toggle tutor panel', group: 'Actions', icon: <PanelRight size={15} />, shortcut: 'Ctrl /', run: toggleTutor }
          ]
        : [],
    [cp]
  )
  // Packs scroll inside their own body; every other page scrolls the view.
  const viewRef = useRef<HTMLElement>(null)
  useScrollMemory(viewRef, route.name === 'pack' ? null : route.path)
  const content = useMemo(() => {
    switch (route.name) {
      case 'library':
        return <Library />
      case 'settings':
        return <Settings />
      case 'studio':
        return <Suspense fallback={<PageSkeleton />}><Studio packId={route.packId} /></Suspense>
      case 'pack':
        return <PackLayout packId={route.packId as string} tab={route.tab ?? 'overview'} rest={route.rest} query={route.query} />
      default:
        if (DevKit && route.path === '/_kit') return <Suspense fallback={null}><DevKit /></Suspense>
        if (SealedLab && route.path === '/_sealed') return <Suspense fallback={null}><SealedLab /></Suspense>
        return <div className="page"><EmptyState icon={<Compass size={22} />} title="Page not found" description="That address does not match anything in the app." action={<Button variant="primary" onClick={() => navigate(paths.library())}>Back to Library</Button>} /></div>
    }
  }, [route.path, JSON.stringify(route.query)]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="shell">
      <Rail route={route} collapsed={collapsed} onToggle={toggleRail} onPalette={() => setPalette(true)} />
      <div className="main-col">
        <AppBar route={route} tutorOpen={tutorOpen && route.name === 'pack'} onToggleTutor={toggleTutor} />
        <main className="view" id="main" ref={viewRef}>
          <ErrorBoundary resetKey={route.path}>{content}</ErrorBoundary>
        </main>
      </div>
      <TutorPanel open={tutorOpen && route.name === 'pack'} onClose={toggleTutor} packId={currentPackId} prefill={prefill} />
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <Onboarding open={!!settings.data && !settings.data.onboarded} />
      <ToolVerifierHost />
    </div>
  )
}

export function App(): JSX.Element {
  return (
    <ToastProvider>
      <TutorContextProvider>
        <Shell />
      </TutorContextProvider>
    </ToastProvider>
  )
}

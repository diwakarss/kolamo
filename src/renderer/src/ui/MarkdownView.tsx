import { memo, useEffect, useId, useState, type ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { EmbedBlock } from '../instruments/EmbedBlock'
import { CodeBlock } from './CodeBlock'
import { cx } from './cx'

export interface MarkdownViewProps {
  /** GitHub-flavoured markdown. Fenced ```mermaid blocks render as diagrams (lazy-loaded); fenced ```instrument blocks render the named instrument's Embed. */
  source: string
  /** Larger reading style (16px / 1.65) used for lesson bodies. Default false = UI size. */
  prose?: boolean
  className?: string
}

let mermaidPromise: Promise<typeof import('mermaid').default> | null = null
function loadMermaid(): Promise<typeof import('mermaid').default> {
  mermaidPromise ??= import('mermaid').then((m) => m.default)
  return mermaidPromise
}

/** Drawn diagrams by theme and source, so reopening a lesson shows them at once at their final height. */
const drawn = new Map<string, string>()

function currentThemeIsDark(): boolean {
  const t = document.documentElement.getAttribute('data-theme')
  return t === 'dark' || (t !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
}

function Mermaid({ code }: { code: string }): JSX.Element {
  const rid = useId().replace(/:/g, '')
  const [dark, setDark] = useState(currentThemeIsDark)
  const key = `${dark ? 'd' : 'l'}:${code}`
  const [svg, setSvg] = useState<string | null>(() => drawn.get(key) ?? null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(currentThemeIsDark()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])
  useEffect(() => {
    let alive = true
    setErr(null)
    const done = drawn.get(key)
    if (done) {
      setSvg(done)
      return
    }
    void loadMermaid()
      .then(async (mermaid) => {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          fontFamily: getComputedStyle(document.body).fontFamily,
          themeVariables: dark
            ? { background: '#212a2d', primaryColor: '#2a3438', primaryTextColor: '#eeefe9', primaryBorderColor: '#7f8c90', lineColor: '#a1adaf', secondaryColor: '#2a3438', tertiaryColor: '#212a2d', noteBkgColor: '#3a3622', noteTextColor: '#eeefe9' }
            : { background: '#ffffff', primaryColor: '#ebefed', primaryTextColor: '#1b2326', primaryBorderColor: '#7d898d', lineColor: '#58656a', secondaryColor: '#f4f6f5', tertiaryColor: '#ffffff', noteBkgColor: '#f8efd6', noteTextColor: '#1b2326' }
        })
        const out = await mermaid.render(`mmd-${rid}-${dark ? 'd' : 'l'}`, code)
        drawn.set(key, out.svg)
        if (alive) setSvg(out.svg)
      })
      .catch((e: unknown) => alive && setErr(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
    }
  }, [code, dark, key, rid])
  if (err) return <CodeBlock code={code} language="mermaid (could not render)" />
  if (!svg) return <div className="ui-mermaid is-loading">Rendering diagram…</div>
  return <div className="ui-mermaid" dangerouslySetInnerHTML={{ __html: svg }} />
}

// Module-level on purpose. react-markdown uses these functions as component types, so creating them during render would
// give every block a new type and remount it (diagrams redrawn, embeds reset) each time a parent re-renders.
const PLUGINS = [remarkGfm]
const COMPONENTS: Components = {
  a: ({ href, children }) => (
    <a
      href={href}
      onClick={(e) => {
        if (href && /^https?:/i.test(href)) {
          e.preventDefault()
          void window.study.openExternal(href)
        }
      }}
    >
      {children}
    </a>
  ),
  table: ({ children }) => <div className="ui-md-table"><table>{children}</table></div>,
  pre: ({ children }) => <>{children}</>,
  code: ({ className: cls, children }) => {
    const text = String(children ?? '')
    const lang = /language-([\w-]+)/.exec(cls ?? '')?.[1]
    const isBlock = !!lang || text.includes('\n')
    if (!isBlock) return <code className="ui-md-inline">{children as ReactNode}</code>
    if (lang === 'mermaid') return <Mermaid code={text.replace(/\n$/, '')} />
    if (lang === 'instrument') return <EmbedBlock source={text} />
    return <CodeBlock code={text} language={lang} />
  }
}

export const MarkdownView = memo(function MarkdownView({ source, prose, className }: MarkdownViewProps): JSX.Element {
  return (
    <div className={cx('ui-md', prose && 'is-prose', className)}>
      <ReactMarkdown remarkPlugins={PLUGINS} components={COMPONENTS}>
        {source}
      </ReactMarkdown>
    </div>
  )
})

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
            ? { background: '#161a23', primaryColor: '#232a3b', primaryTextColor: '#eceef4', primaryBorderColor: '#8d93ff', lineColor: '#9aa3b4', secondaryColor: '#1d222d', tertiaryColor: '#161a23', noteBkgColor: '#232a3b', noteTextColor: '#eceef4' }
            : { background: '#ffffff', primaryColor: '#eef0ff', primaryTextColor: '#151a24', primaryBorderColor: '#4f46e5', lineColor: '#5d6676', secondaryColor: '#f0f2f6', tertiaryColor: '#ffffff', noteBkgColor: '#fff8e6', noteTextColor: '#151a24' }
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

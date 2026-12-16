import { Loader2, Play, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { formatValue, type CodeLanguage } from '../../../../shared/code'
import { PackIcon } from '../../lib/icons'
import { Button, Kbd } from '../../ui'
import type { EmbedProps } from '../registry'
import { CodeEditor } from './CodeEditor'
import { runOnce, type RunOutcome } from './engine'
import { PythonStatus } from './PythonStatus'
import './code.css'

/**
 * A live example for lessons: edit the code and run it. Nothing is graded or recorded.
 * config: { language, code, stdin?, entry?, args? }. With `entry` the function is called with `args` and its return value is shown;
 * without it the program runs and its output is shown. Python is loaded the first time Run is pressed.
 */
export interface CodeEmbedConfig { language?: unknown; code?: unknown; source?: unknown; starter?: unknown; stdin?: unknown; entry?: unknown; args?: unknown }

export function readEmbedConfig(c: CodeEmbedConfig | undefined): { language: CodeLanguage; code: string; stdin: string; entry?: string; args: unknown[] } | string {
  if (!c || typeof c !== 'object') return 'It needs { "language", "code" }.'
  if (c.language !== 'python' && c.language !== 'javascript') return 'The language must be "python" or "javascript".'
  const code = [c.code, c.source, c.starter].find((x) => typeof x === 'string') as string | undefined
  if (code === undefined) return 'It needs "code": the text to show in the editor.'
  if (code.length > 8000) return 'The example is too long (at most 8000 characters).'
  const entry = typeof c.entry === 'string' && /^[A-Za-z_$][\w$]*$/.test(c.entry) ? c.entry : undefined
  return { language: c.language, code, stdin: typeof c.stdin === 'string' ? c.stdin : '', entry, args: Array.isArray(c.args) ? c.args : [] }
}

export function CodeEmbed({ config, caption }: EmbedProps<CodeEmbedConfig>): JSX.Element {
  const cfg = readEmbedConfig(config)
  if (typeof cfg === 'string') return <div className="in-embed is-error" role="alert">This code example is not set up correctly. {cfg}</div>
  return <Snippet key={`${cfg.language}:${cfg.code}`} cfg={cfg} caption={caption} />
}

function Snippet({ cfg, caption }: { cfg: Exclude<ReturnType<typeof readEmbedConfig>, string>; caption?: string }): JSX.Element {
  const [source, setSource] = useState(cfg.code)
  const [out, setOut] = useState<RunOutcome | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      setOut(await runOnce({ language: cfg.language, source, entry: cfg.entry, args: cfg.args, stdin: cfg.stdin }))
    } finally {
      setBusy(false)
    }
  }
  const lines = Math.max(3, source.split('\n').length)
  return (
    <div className="in-embed">
      <div className="in-embed-head"><PackIcon name="Code" size={14} /> Try it: {cfg.language === 'python' ? 'Python' : 'JavaScript'}</div>
      <CodeEditor value={source} onChange={setSource} language={cfg.language} onRun={() => void run()} label="Example code" minHeight={`${Math.min(lines, 14) * 21 + 12}px`} maxHeight="360px" />
      <div className="in-code-embed-bar">
        <Button size="sm" variant="secondary" icon={busy ? <Loader2 size={14} className="ui-spin" /> : <Play size={14} />} disabled={busy} onClick={() => void run()}>Run <Kbd keys="Ctrl Enter" /></Button>
        <Button size="sm" variant="ghost" icon={<RotateCcw size={14} />} disabled={busy || source === cfg.code} onClick={() => { setSource(cfg.code); setOut(null) }}>Reset</Button>
      </div>
      {cfg.language === 'python' && <PythonStatus />}
      <div className="in-code-embed-out" role="status" aria-label="Output" aria-live="polite">
        {!out && <span className="t-muted" style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--fs-sm)' }}>The output appears here.</span>}
        {out?.stdout && <pre>{out.stdout}</pre>}
        {out?.stderr && <pre className="is-stderr">{out.stderr}</pre>}
        {out && 'returned' in out && !out.error && <pre className="is-ret">{`${cfg.entry}(${cfg.args.map((a) => formatValue(a, cfg.language, 40)).join(', ')}) returned ${formatValue(out.returned, cfg.language)}`}</pre>}
        {out?.error && <pre className="is-err">{out.error}</pre>}
        {out && !out.error && !out.stdout && !out.stderr && !('returned' in out) && <span className="t-muted" style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--fs-sm)' }}>It ran and printed nothing.</span>}
      </div>
      {caption && <div className="in-embed-caption">{caption}</div>}
    </div>
  )
}

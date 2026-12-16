import { Code2, Flag, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { InstrumentItem, Pack } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { Badge, Button, CodeBlock, Textarea, useToast } from '../../ui'
import { SealedFrame, type SealedSubmit } from './SealedFrame'
import type { ItemState } from '../../../../shared/pack'

interface Props {
  pack: Pack
  item: InstrumentItem
  disabled: boolean
  /** Receives { submission, score?, summary } exactly as the main-process custom grader expects. */
  onSubmit(submission: unknown, opts?: { selfScore?: number }): void
  previous?: ItemState
}

const SAVE_DELAY_MS = 800

/** Runs a pack's custom instrument for one item inside the sealed frame, with its trust badge, source view and problem report. */
export function CustomRunner({ pack, item, disabled, onSubmit }: Props): JSX.Element {
  const toast = useToast()
  const inst = pack.customInstruments.find((c) => c.id === item.instrument)
  const packId = pack.manifest.id
  const [saved, setSaved] = useState<{ loaded: boolean; value: unknown }>({ loaded: false, value: null })
  const [showSource, setShowSource] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [note, setNote] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef<unknown>(undefined)
  const done = useRef(false)

  useEffect(() => {
    let alive = true
    window.study.getItemScratch(packId, item.id).then(
      (v) => alive && setSaved({ loaded: true, value: v }),
      () => alive && setSaved({ loaded: true, value: null })
    )
    return () => {
      alive = false
    }
  }, [packId, item.id])

  const flush = (): void => {
    if (latest.current === undefined) return
    const state = latest.current
    latest.current = undefined
    window.study.saveItemScratch(packId, item.id, state).catch(() => undefined)
  }
  useEffect(() => () => {
    window.clearTimeout(timer.current)
    if (!done.current) flush()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (!inst) return <div className="in-error" role="alert">This item uses a tool ({item.instrument}) that is not in the pack.</div>

  const onState = (state: unknown): void => {
    latest.current = state
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, SAVE_DELAY_MS)
  }
  const onFrameSubmit = (m: SealedSubmit): void => {
    if (disabled) return
    done.current = true
    window.clearTimeout(timer.current)
    latest.current = undefined
    window.study.saveItemScratch(packId, item.id, null).catch(() => undefined) // a finished attempt starts fresh next time
    onSubmit({ submission: m.submission, summary: m.summary, ...(m.score !== undefined ? { score: m.score } : {}) })
  }
  const report = async (): Promise<void> => {
    setReporting(true)
    try {
      await window.study.generateInstrument(packId, `Fix this problem in the tool "${inst.title}": ${note.trim() || 'it does not work as expected'}`, inst.id)
      toast.info('Sent to Pack Studio', 'The tool will be regenerated with your note.')
      setNote('')
    } catch (e) {
      toast.error('Could not ask for a new version', errMsg(e))
    } finally {
      setReporting(false)
    }
  }

  return (
    <div className="u-stack">
      <div className="in-badge-row">
        {inst.origin === 'generated' ? <Badge tone="info" icon={<Sparkles size={12} />}>AI-built tool</Badge> : <Badge icon={<Code2 size={12} />}>Custom tool</Badge>}
        <strong>{inst.title}</strong>
        <span className="u-spacer" />
        <Button size="sm" variant="ghost" icon={<Code2 size={13} />} onClick={() => setShowSource((v) => !v)}>{showSource ? 'Hide source' : 'View source'}</Button>
      </div>
      {showSource && <div className="in-source"><CodeBlock language="html" code={inst.html} maxHeight={300} /></div>}
      {saved.loaded ? (
        <div style={disabled ? { pointerEvents: 'none', opacity: 0.85 } : undefined}>
          <SealedFrame html={inst.html} config={item.config} saved={saved.value} title={inst.title} onState={onState} onSubmit={onFrameSubmit} onRegenerate={() => void report()} />
        </div>
      ) : (
        <div className="in-note">Loading…</div>
      )}
      {inst.grading === 'computed' ? null : <div className="in-note">{inst.grading === 'judged' ? 'This tool is judged against a rubric.' : 'You rate your own result when you finish.'}</div>}
      <details className="ir-details">
        <summary><Flag size={12} style={{ verticalAlign: '-1px' }} /> Report a problem with this tool</summary>
        <div className="ir-details-body u-stack">
          <Textarea rows={3} placeholder="What went wrong? This is sent to Pack Studio with the request for a new version." value={note} onChange={(e) => setNote(e.target.value)} />
          <div><Button size="sm" loading={reporting} onClick={() => void report()}>Ask for a new version</Button></div>
        </div>
      </details>
    </div>
  )
}

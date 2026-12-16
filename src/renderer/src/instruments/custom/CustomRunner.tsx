import { AlertTriangle, Clock, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { InstrumentItem, ItemState, Pack } from '../../../../shared/pack'
import { Button } from '../../ui'
import { SealedFrame, type SealedSubmit } from './SealedFrame'
import { ToolBadge, ToolPanel } from './ToolPanel'
import './custom.css'

interface Props {
  pack: Pack
  item: InstrumentItem
  disabled: boolean
  /** Receives { submission, score?, summary } exactly as the main-process custom grader expects. */
  onSubmit(submission: unknown, opts?: { selfScore?: number }): void
  previous?: ItemState
}

const SAVE_DELAY_MS = 800
/** After this long with the tool ready and no result, say so quietly (a tool that never submits must not trap the learner). */
const NO_RESULT_HINT_MS = 120_000

/**
 * Runs a pack's custom instrument for one item inside the sealed frame, with its trust badge and panel. Failure states are
 * never a blank box: the tool did not start, the tool hit an error while running, the tool never reports a result.
 */
export function CustomRunner({ pack, item, disabled, onSubmit }: Props): JSX.Element {
  const inst = pack.customInstruments.find((c) => c.id === item.instrument)
  const packId = pack.manifest.id
  const [saved, setSaved] = useState<{ loaded: boolean; value: unknown }>({ loaded: false, value: null })
  const [panel, setPanel] = useState<null | 'about' | 'report'>(null)
  const [runtimeError, setRuntimeError] = useState<string | null>(null)
  const [quiet, setQuiet] = useState(false)
  const [reload, setReload] = useState(0)
  const [ready, setReady] = useState(false)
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

  // a new document (the tool was amended or reverted) clears the old error and hint
  useEffect(() => {
    setRuntimeError(null)
    setQuiet(false)
  }, [inst?.html])

  useEffect(() => {
    if (!ready || disabled || done.current) return
    const t = window.setTimeout(() => setQuiet(true), NO_RESULT_HINT_MS)
    return () => window.clearTimeout(t)
  }, [ready, disabled, inst?.html, reload])

  if (!inst) return <div className="in-error" role="alert">This item uses a tool ({item.instrument}) that is not in the pack. It may have been removed; ask Pack Studio for a new one or delete this item in the editor.</div>

  const onState = (state: unknown): void => {
    latest.current = state
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, SAVE_DELAY_MS)
  }
  const onFrameSubmit = (m: SealedSubmit): void => {
    if (disabled) return
    done.current = true
    setQuiet(false)
    window.clearTimeout(timer.current)
    latest.current = undefined
    window.study.saveItemScratch(packId, item.id, null).catch(() => undefined) // a finished attempt starts fresh next time
    onSubmit({ submission: m.submission, summary: m.summary, ...(m.score !== undefined ? { score: m.score } : {}) })
  }

  return (
    <div className="u-stack">
      <div className="in-badge-row">
        <ToolBadge tool={inst} onClick={() => setPanel('about')} />
        <strong>{inst.title}</strong>
        <span className="u-spacer" />
        <Button size="sm" variant="ghost" onClick={() => setPanel('report')}>Report a problem</Button>
      </div>
      {saved.loaded ? (
        <div style={disabled ? { pointerEvents: 'none', opacity: 0.85 } : undefined}>
          <SealedFrame
            key={reload}
            html={inst.html}
            config={item.config}
            saved={saved.value}
            grading={inst.grading}
            title={inst.title}
            onState={onState}
            onSubmit={onFrameSubmit}
            onReady={() => setReady(true)}
            onStatus={(s) => { if (s !== 'ready') setReady(false) }}
            onError={(msg) => setRuntimeError((cur) => cur ?? msg)}
            onRegenerate={() => setPanel('report')}
          />
        </div>
      ) : (
        <div className="in-note">Loading…</div>
      )}
      {runtimeError && !disabled && (
        <div className="ct-banner" role="alert">
          <AlertTriangle size={16} />
          <div className="ct-banner-main">
            <div><strong>This tool hit an error while running.</strong> It may not work properly now.</div>
            <code>{runtimeError}</code>
            <div className="u-row">
              <Button size="sm" icon={<RotateCcw size={13} />} onClick={() => { setRuntimeError(null); setReload((n) => n + 1) }}>Start it again</Button>
              <Button size="sm" variant="primary" onClick={() => setPanel('report')}>Report a problem</Button>
            </div>
          </div>
        </div>
      )}
      {quiet && !runtimeError && !disabled && (
        <div className="ct-banner is-soft" role="status">
          <Clock size={16} />
          <div className="ct-banner-main">
            <div>Finished but nothing happened? This tool has not sent a result yet. Look for its own finish or check button; if there is none, it is probably broken.</div>
            <div className="u-row"><Button size="sm" variant="primary" onClick={() => setPanel('report')}>Report a problem</Button><Button size="sm" variant="ghost" onClick={() => setQuiet(false)}>Dismiss</Button></div>
          </div>
        </div>
      )}
      {inst.grading === 'computed' ? null : <div className="in-note">{inst.grading === 'judged' ? 'This tool is judged against a rubric.' : 'You rate your own result when you finish.'}</div>}
      <ToolPanel open={panel !== null} onClose={() => setPanel(null)} pack={pack} tool={inst} focusReport={panel === 'report'} />
    </div>
  )
}

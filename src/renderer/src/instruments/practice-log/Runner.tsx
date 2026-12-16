import { Bot, Camera, ImagePlus, Lock, Send, UserCheck, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PracticeLogConfig } from '../../../../shared/instruments'
import { MAX_PHOTOS_PER_ENTRY, PRIVACY_NOTE, validatePracticeLogConfig } from '../../../../shared/practiceLog'
import { SelfCheck } from '../../components/items/shared'
import { errMsg } from '../../lib/format'
import { useAiStatus } from '../../lib/study'
import { Button, MarkdownView, Textarea } from '../../ui'
import type { RunnerProps } from '../registry'
import { imageSupport } from './aiSupport'
import { downscalePhoto } from './photos'
import './practiceLog.css'

interface Pic { key: string; url: string }

export function PracticeLogRunner({ pack, config, item, disabled, onSubmit }: RunnerProps<PracticeLogConfig>): JSX.Element {
  const cfg = useMemo(() => validatePracticeLogConfig(config, 'item').ok ?? { photo: 'optional' as const }, [config])
  const rubric = item.rubric ?? []
  const ai = useAiStatus()
  const support = imageSupport(ai.data)
  const [pics, setPics] = useState<Pic[]>([])
  const [notes, setNotes] = useState('')
  const [mode, setMode] = useState<'ai' | 'self'>('ai')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [over, setOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const photosOn = cfg.photo !== 'none'
  const frozen = disabled || busy
  const needPhoto = cfg.photo === 'required' && pics.length === 0
  const aiOk = support.state !== 'no'
  // an AI engine that cannot work: fall back to the self-assessment choice
  useEffect(() => { if (!ai.loading && support.state === 'no') setMode('self') }, [ai.loading, support.state])

  const add = useCallback(async (files: File[]): Promise<void> => {
    const images = files.filter((f) => /^image\//.test(f.type))
    if (files.length && !images.length) { setMsg('Only photos can be added here (JPEG, PNG, WebP or a phone photo).'); return }
    setMsg(null)
    const next: Pic[] = []
    for (const f of images) {
      try {
        next.push({ key: Math.random().toString(36).slice(2), url: await downscalePhoto(f) })
      } catch (e) {
        setMsg(errMsg(e))
      }
    }
    setPics((cur) => {
      const merged = [...cur, ...next]
      if (merged.length > MAX_PHOTOS_PER_ENTRY) setMsg(`An entry holds up to ${MAX_PHOTOS_PER_ENTRY} photos; the extra ones were left out.`)
      return merged.slice(0, MAX_PHOTOS_PER_ENTRY)
    })
  }, [])

  useEffect(() => {
    if (!photosOn || disabled) return
    const onPaste = (e: ClipboardEvent): void => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
      if (!files.length) return
      e.preventDefault()
      void add(files)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [photosOn, disabled, add])

  const send = async (selfScore?: number, selfPoints?: ('covered' | 'partial' | 'missed')[]): Promise<void> => {
    if (frozen) return
    if (needPhoto) { setMsg('This task needs a photo of what you made. Add one first.'); return }
    setBusy(true)
    setMsg(null)
    try {
      const photoIds: string[] = []
      if (photosOn) for (const p of pics) photoIds.push((await window.study.savePracticePhoto(pack.manifest.id, p.url)).id)
      onSubmit({ photoIds, notes: notes.trim(), ...(selfPoints ? { selfPoints } : {}) }, selfScore !== undefined ? { selfScore } : undefined)
    } catch (e) {
      setMsg(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pl">
      {cfg.guidanceMd && (
        <aside className="pl-guide" aria-label="What to photograph">
          <Camera size={16} />
          <div><MarkdownView source={cfg.guidanceMd} /></div>
        </aside>
      )}

      {photosOn && (
        <section aria-label="Photos" className="pl-sec">
          <div className="pl-sec-head"><h4>Photos{cfg.photo === 'required' ? '' : ' (optional)'}</h4><span className="t-xs t-muted">{pics.length} of {MAX_PHOTOS_PER_ENTRY}</span></div>
          <div
            className={`pl-drop${over ? ' is-over' : ''}${pics.length ? ' has-pics' : ''}`}
            onDragOver={(e) => { if (!frozen) { e.preventDefault(); setOver(true) } }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); if (!frozen) void add([...e.dataTransfer.files]) }}
          >
            {pics.length > 0 && (
              <ul className="pl-thumbs">
                {pics.map((p, i) => (
                  <li key={p.key}>
                    <img src={p.url} alt={`Your photo ${i + 1}`} />
                    <button type="button" className="pl-thumb-x" aria-label={`Remove photo ${i + 1}`} disabled={frozen} onClick={() => setPics((c) => c.filter((x) => x.key !== p.key))}><X size={13} /></button>
                  </li>
                ))}
              </ul>
            )}
            <div className="pl-drop-row">
              <ImagePlus size={20} />
              <div className="pl-drop-text"><b>Drop photos here, paste one, or choose files</b><span>Photos are shrunk to 1600 px on this computer first.</span></div>
              <Button size="sm" disabled={frozen || pics.length >= MAX_PHOTOS_PER_ENTRY} onClick={() => fileRef.current?.click()}>Choose photos</Button>
              <input ref={fileRef} type="file" accept="image/*" multiple hidden aria-label="Choose photos" data-testid="pl-file" onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = '' }} />
            </div>
          </div>
        </section>
      )}

      <section className="pl-sec">
        <label className="pl-sec-head" htmlFor="pl-notes"><h4>Notes</h4><span className="t-xs t-muted">What you did, what happened, what you would change</span></label>
        <Textarea id="pl-notes" rows={4} value={notes} disabled={frozen} onChange={(e) => setNotes(e.target.value)} placeholder="For example: the dough felt slack at first. I gave it two extra folds. The crust browned fast, so next time I will lower the oven." />
      </section>

      {photosOn && <div className="pl-privacy" role="note"><Lock size={15} /><p>{PRIVACY_NOTE}</p></div>}

      <section className="pl-sec" aria-label="How to assess it">
        <div className="pl-sec-head"><h4>Who assesses it?</h4></div>
        <div className="pl-modes" role="radiogroup" aria-label="Assessment">
          <button type="button" role="radio" aria-checked={mode === 'ai'} className={`pl-mode${mode === 'ai' ? ' is-on' : ''}`} disabled={frozen || !aiOk} onClick={() => setMode('ai')}>
            <Bot size={18} />
            <span><b>Ask the AI to assess</b><small>{support.state === 'no' ? support.reason : `${support.label} looks at ${photosOn ? 'your photos' : 'your notes'} against the rubric.${support.state === 'maybe' ? ' ' + support.reason : ''}`}</small></span>
          </button>
          <button type="button" role="radio" aria-checked={mode === 'self'} className={`pl-mode${mode === 'self' ? ' is-on' : ''}`} disabled={frozen} onClick={() => setMode('self')}>
            <UserCheck size={18} />
            <span><b>Assess it myself</b><small>Tick each rubric point honestly. Nothing is sent anywhere.</small></span>
          </button>
        </div>
        {mode === 'ai' ? (
          <div className="pl-submit">
            <Button variant="primary" size="lg" icon={<Send size={15} />} loading={busy} disabled={disabled || needPhoto} onClick={() => void send()}>Submit for assessment</Button>
            {needPhoto && <span className="t-small t-muted">Add a photo first.</span>}
          </div>
        ) : rubric.length > 0 ? (
          <SelfCheck rubric={rubric} busy={busy} heading="Mark yourself against the rubric" submitLabel="Save entry" onSubmit={(score, points) => void send(score, points.map((p) => p.verdict))} />
        ) : (
          <p className="t-small t-muted">This item has no rubric to mark yourself against.</p>
        )}
        {msg && <div className="in-error" role="alert">{msg}</div>}
      </section>
    </div>
  )
}

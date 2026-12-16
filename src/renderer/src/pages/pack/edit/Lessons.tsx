import { AlertTriangle, CheckCircle2, FileText, Globe, Plus, RotateCw, Save, Search, Trash2, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { FetchedSource, Pack, PackLesson, SourceRef } from '../../../../../shared/pack'
import { errMsg } from '../../../lib/format'
import { paths } from '../../../lib/router'
import { hasAiEngine, invalidatePack, trackJob, useAiStatus, useJob } from '../../../lib/study'
import { Badge, Button, Card, Checkbox, EmptyState, Field, IconButton, Input, MarkdownView, SegmentedControl, Select, Textarea, cx, useToast } from '../../../ui'
import { Modal } from '../../../ui'
import { NumberStepper, isHttpUrl, uniqueId } from '../../studio/common'
import { InlineJob } from '../../studio/Extend'
import { ConfirmModal, ListEditor, SectionTitle, useDirtyGuard, type SectionProps } from './common'
import { DIFFICULTIES, checkLesson } from './validate'

export function Lessons(props: SectionProps & { pack: Pack; subId?: string }): JSX.Element {
  const { pack, subId, packId, go } = props
  const [q, setQ] = useState('')
  const mods = [...pack.manifest.modules].sort((a, b) => a.order - b.order)
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return mods
      .map((m) => ({ m, lessons: pack.lessons.filter((l) => l.moduleId === m.id && (!needle || l.title.toLowerCase().includes(needle))).sort((a, b) => a.order - b.order) }))
      .filter((g) => g.lessons.length > 0)
  }, [pack, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const orphans = pack.lessons.filter((l) => !mods.some((m) => m.id === l.moduleId))
  const selected = subId && subId !== 'new' ? pack.lessons.find((l) => l.id === subId) : undefined
  const isNew = subId === 'new'

  return (
    <div className="ed-split">
      <aside className="ed-listcol">
        <div className="ed-list-tools">
          <Input icon={<Search size={14} />} aria-label="Search lessons" placeholder="Search lessons" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button size="md" icon={<Plus size={15} />} onClick={() => go(paths.pack(packId, 'edit', 'lessons', 'new'))}>New</Button>
        </div>
        <div className="ed-list-scroll">
          {pack.lessons.length === 0 && <p className="t-muted t-small" style={{ padding: 'var(--s-3)' }}>No lessons yet. Press New to write the first one.</p>}
          {groups.map((g) => (
            <div key={g.m.id} className="ed-group">
              <div className="ed-group-title">{g.m.title}</div>
              {g.lessons.map((l) => (
                <button key={l.id} type="button" className={cx('ed-li', subId === l.id && 'is-on')} onClick={() => go(paths.pack(packId, 'edit', 'lessons', l.id))}>
                  <span className="ed-li-title">{l.title}</span>
                  <span className="ed-li-meta">{l.minutes} min{!l.verified ? ' · unverified' : ''}{l.sources.length === 0 ? ' · unsourced' : ''}</span>
                </button>
              ))}
            </div>
          ))}
          {orphans.length > 0 && (
            <div className="ed-group">
              <div className="ed-group-title is-warn">No module</div>
              {orphans.map((l) => <button key={l.id} type="button" className={cx('ed-li', subId === l.id && 'is-on')} onClick={() => go(paths.pack(packId, 'edit', 'lessons', l.id))}><span className="ed-li-title">{l.title}</span></button>)}
            </div>
          )}
          {q && groups.length === 0 && <p className="t-muted t-small" style={{ padding: 'var(--s-3)' }}>No lesson matches "{q}".</p>}
        </div>
      </aside>
      <div className="ed-editcol">
        {isNew || selected ? (
          <LessonForm key={subId} lesson={selected} {...props} />
        ) : subId ? (
          <EmptyState icon={<AlertTriangle size={22} />} title="That lesson was not found" description="It may have been deleted. Pick another from the list." />
        ) : (
          <EmptyState icon={<FileText size={22} />} title="Pick a lesson to edit" description="Choose one on the left, or create a new lesson. Lessons are written in Markdown; fenced mermaid blocks become diagrams." action={<Button variant="primary" icon={<Plus size={15} />} onClick={() => go(paths.pack(packId, 'edit', 'lessons', 'new'))}>New lesson</Button>} />
        )}
      </div>
    </div>
  )
}

function blank(pack: Pack): PackLesson {
  const m = [...pack.manifest.modules].sort((a, b) => a.order - b.order)[0]
  const order = pack.lessons.filter((l) => l.moduleId === m?.id).reduce((a, l) => Math.max(a, l.order), 0) + 1
  return { id: '', moduleId: m?.id ?? '', order, title: '', minutes: 5, difficulty: 'basic', bodyMd: '', keyPoints: ['', '', ''], sources: [], verified: false }
}

function LessonForm(props: SectionProps & { pack: Pack; lesson?: PackLesson }): JSX.Element {
  const { pack, packId, go, onDirty } = props
  const toast = useToast()
  const ai = useAiStatus()
  const isNew = !props.lesson
  const propBase = props.lesson ?? blank(pack)
  const [base, setBase] = useState<PackLesson>(propBase)
  const [f, setF] = useState<PackLesson>(propBase)
  const [mode, setMode] = useState<'split' | 'write' | 'preview'>('split')
  const [tried, setTried] = useState(false)
  const [saving, setSaving] = useState(false)
  const [del, setDel] = useState(false)
  const [delBusy, setDelBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const [fetched, setFetched] = useState<Record<string, FetchedSource>>({})
  const [rewrite, setRewrite] = useState(false)
  const [instr, setInstr] = useState('')
  const [jobId, setJobId] = useState<string | null>(null)
  const [rwBusy, setRwBusy] = useState(false)
  const job = useJob(jobId)

  const dirty = JSON.stringify(f) !== JSON.stringify(base) || (isNew && (!!f.title || !!f.bodyMd))
  useDirtyGuard(dirty, onDirty)
  const sig = JSON.stringify(propBase)
  useEffect(() => {
    if (!dirty && !isNew) {
      setBase(propBase)
      setF(propBase)
    }
  }, [sig]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (p: Partial<PackLesson>): void => setF((x) => ({ ...x, ...p }))
  const mods = [...pack.manifest.modules].sort((a, b) => a.order - b.order)
  const checked = useMemo(() => checkLesson(f, mods), [f, pack]) // eslint-disable-line react-hooks/exhaustive-deps
  const err = (k: string): string | undefined => (tried ? checked.errors[k] : undefined)
  const linkedItems = pack.items.filter((i) => i.lessonId === f.id)
  const aiOk = hasAiEngine(ai.data)

  const save = async (): Promise<void> => {
    setTried(true)
    if (Object.keys(checked.errors).length) {
      toast.error('Fix the highlighted fields first')
      return
    }
    setSaving(true)
    try {
      const lesson: PackLesson = { ...f, title: f.title.trim(), keyPoints: f.keyPoints.map((k) => k.trim()).filter(Boolean), id: f.id || uniqueId(f.title, pack.lessons.map((l) => l.id)) }
      await window.study.saveLesson(packId, lesson)
      setBase(lesson)
      setF(lesson)
      invalidatePack(packId)
      toast.success('Lesson saved', lesson.title)
      if (isNew) {
        onDirty(false)
        go(paths.pack(packId, 'edit', 'lessons', lesson.id))
      }
    } catch (e) {
      toast.error('Could not save the lesson', errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (): Promise<void> => {
    setDelBusy(true)
    try {
      for (const it of linkedItems) await window.study.saveItem(packId, { ...it, lessonId: undefined })
      await window.study.deleteLesson(packId, f.id)
      invalidatePack(packId)
      toast.success('Lesson deleted')
      setDel(false)
      onDirty(false)
      go(paths.pack(packId, 'edit', 'lessons'))
    } catch (e) {
      toast.error('Could not delete', errMsg(e))
    } finally {
      setDelBusy(false)
    }
  }

  const checkSources = async (): Promise<void> => {
    const urls = f.sources.map((s) => s.url.trim()).filter(isHttpUrl)
    if (!urls.length) return
    setChecking(true)
    try {
      const r = await window.study.fetchSources(urls)
      const m = Object.fromEntries(r.map((x) => [x.url, x]))
      setFetched(m)
      const now = new Date().toISOString()
      set({ sources: f.sources.map((s) => (m[s.url.trim()] ? { ...s, reachable: m[s.url.trim()].ok, checkedAt: now } : s)) })
    } catch (e) {
      toast.error('Could not check the pages', errMsg(e))
    } finally {
      setChecking(false)
    }
  }

  const startRewrite = async (): Promise<void> => {
    setRwBusy(true)
    try {
      const j = await window.study.regenerateLesson(packId, f.id, instr.trim())
      trackJob(j)
      setJobId(j.id)
      setRewrite(false)
      setInstr('')
    } catch (e) {
      toast.error('Could not start the rewrite', errMsg(e))
    } finally {
      setRwBusy(false)
    }
  }

  const setSource = (i: number, p: Partial<SourceRef>): void => set({ sources: f.sources.map((s, j) => (j === i ? { ...s, ...p, reachable: p.url !== undefined ? null : s.reachable } : s)) })

  return (
    <div className="ed-form">
      <div className="ed-form-head">
        <div>
          <div className="t-eyebrow">{isNew ? 'New lesson' : 'Lesson'}</div>
          <h2 className="ed-form-title">{f.title || 'Untitled lesson'}</h2>
        </div>
        <div className="u-row">
          {dirty && <Badge tone="warn" dot>Unsaved</Badge>}
          {!isNew && <Button icon={<RotateCw size={14} />} disabled={!aiOk || job?.state === 'running'} title={aiOk ? undefined : 'Connect an AI engine in Settings'} onClick={() => setRewrite(true)}>Rewrite with AI</Button>}
          {!isNew && <Button variant="danger" icon={<Trash2 size={14} />} onClick={() => setDel(true)}>Delete</Button>}
          <Button variant="primary" icon={<Save size={15} />} loading={saving} disabled={!dirty} onClick={() => void save()}>Save lesson</Button>
        </div>
      </div>

      {jobId && <Card padding="md" className="ed-jobcard"><InlineJob jobId={jobId} onCancel={(id) => void window.study.cancelJob(id)} doneAction={<span className="t-small t-muted">{dirty ? 'The rewrite is saved on the pack. You have unsaved edits here, so this form was not refreshed.' : 'The lesson below now shows the rewrite.'}</span>} /></Card>}

      <Card padding="lg">
        <div className="ed-fields">
          <Field label="Title" error={err('title')} className="ed-span2">{(id) => <Input id={id} value={f.title} invalid={!!err('title')} onChange={(e) => set({ title: e.target.value })} />}</Field>
          <Field label="Module" error={err('moduleId')}>{(id) => <Select id={id} value={f.moduleId} invalid={!!err('moduleId')} onChange={(e) => set({ moduleId: e.target.value })}>{mods.length === 0 && <option value="">No modules yet</option>}{mods.map((m) => <option key={m.id} value={m.id}>{m.title || 'Untitled module'}</option>)}</Select>}</Field>
          <Field label="Difficulty">{(id) => <Select id={id} value={f.difficulty} onChange={(e) => set({ difficulty: e.target.value as PackLesson['difficulty'] })} options={DIFFICULTIES.map((d) => ({ value: d, label: d[0].toUpperCase() + d.slice(1) }))} />}</Field>
          <Field label="Position in module" hint="Lower numbers come first.">{() => <NumberStepper label="Order" value={f.order} min={1} max={999} onChange={(n) => set({ order: n })} />}</Field>
          <Field label="Reading time (minutes)" error={err('minutes')}>{() => <NumberStepper label="Minutes" value={f.minutes} min={1} max={90} onChange={(n) => set({ minutes: n })} />}</Field>
        </div>
      </Card>

      <Card padding="lg">
        <SectionTitle title="Key points" hint="3 to 6 one-line takeaways. They show in a summary box and feed review." />
        <ListEditor label="Key point" value={f.keyPoints} onChange={(v) => set({ keyPoints: v })} addLabel="Add key point" placeholder="One sentence the learner should remember" />
        {checked.warnings.filter((w) => /key points/.test(w)).map((w) => <div key={w} className="t-xs" style={{ color: 'var(--warn)', marginTop: 6 }}>{w}</div>)}
      </Card>

      <Card padding="lg">
        <SectionTitle title="Lesson body" hint="GitHub-flavoured Markdown. Use a fenced block with the language mermaid for diagrams." actions={<SegmentedControl size="sm" ariaLabel="Editor layout" value={mode} onChange={setMode} options={[{ value: 'write', label: 'Write' }, { value: 'split', label: 'Split' }, { value: 'preview', label: 'Preview' }]} />} />
        <div className={cx('ed-md', `is-${mode}`)}>
          {mode !== 'preview' && (
            <div className="ed-md-in">
              <Textarea mono rows={18} aria-label="Lesson body in Markdown" value={f.bodyMd} invalid={!!err('bodyMd')} onChange={(e) => set({ bodyMd: e.target.value })} placeholder={'## Heading\n\nExplain it here...'} />
              {err('bodyMd') && <div className="ui-field-error">{err('bodyMd')}</div>}
            </div>
          )}
          {mode !== 'write' && <div className="ed-md-out">{f.bodyMd.trim() ? <MarkdownView prose source={f.bodyMd} /> : <p className="t-muted t-small">The preview appears here as you type.</p>}</div>}
        </div>
      </Card>

      <Card padding="lg">
        <SectionTitle title="Sources" hint="Where the facts come from. A lesson without sources shows an Unsourced label to the learner." actions={<Button size="sm" loading={checking} disabled={f.sources.length === 0} onClick={() => void checkSources()}>Check pages</Button>} />
        <div className="ed-list">
          {f.sources.map((s, i) => {
            const r = fetched[s.url.trim()]
            return (
              <div key={i} className="ed-src">
                <span className="ed-src-ico">{s.reachable === true ? <CheckCircle2 size={16} className="st-ico-ok" /> : s.reachable === false ? <XCircle size={16} className="st-ico-bad" /> : <Globe size={16} className="st-ico-wait" />}</span>
                <div className="ed-src-fields">
                  <Input aria-label={`Source ${i + 1} title`} placeholder="Title of the page" value={s.title} invalid={!!err(`source.${i}.title`)} onChange={(e) => setSource(i, { title: e.target.value })} />
                  <Input aria-label={`Source ${i + 1} address`} placeholder="https://" value={s.url} invalid={!!err(`source.${i}.url`)} onChange={(e) => setSource(i, { url: e.target.value })} />
                  {err(`source.${i}.title`) && <div className="ui-field-error">{err(`source.${i}.title`)}</div>}
                  {err(`source.${i}.url`) && <div className="ui-field-error">{err(`source.${i}.url`)}</div>}
                  {r && <div className={cx('t-xs', r.ok ? 't-muted' : 'ed-bad')}>{r.ok ? `Loads: ${r.title || 'untitled'} (${Math.round(r.chars / 100) / 10}k characters)` : `Could not load${r.error ? `: ${r.error}` : ''}`}</div>}
                  {!r && s.reachable === null && <div className="t-xs t-muted">Not checked yet.</div>}
                </div>
                <IconButton icon={<Trash2 size={14} />} label="Remove source" size="sm" onClick={() => set({ sources: f.sources.filter((_, j) => j !== i) })} />
              </div>
            )
          })}
          <div><Button size="sm" icon={<Plus size={14} />} onClick={() => set({ sources: [...f.sources, { title: '', url: '', reachable: null }] })}>Add source</Button></div>
        </div>
      </Card>

      <Card padding="lg">
        <Checkbox checked={f.verified} onChange={(v) => set({ verified: v })} label="Verified" hint="Tick this when you have checked the lesson against its sources. AI-written lessons start unverified, and the learner sees the difference." />
      </Card>

      {tried && checked.warnings.length > 0 && Object.keys(checked.errors).length === 0 && <div className="t-xs" style={{ color: 'var(--warn)' }}>{checked.warnings.join(' ')}</div>}

      <ConfirmModal
        open={del}
        title="Delete this lesson?"
        danger
        confirm="Delete lesson"
        busy={delBusy}
        onClose={() => setDel(false)}
        onConfirm={() => void remove()}
        body={<>"{f.title}" will be removed for good.{linkedItems.length > 0 && <> {linkedItems.length} practice item{linkedItems.length === 1 ? ' is' : 's are'} linked to it; they stay in the pack but lose the link.</>}</>}
      />
      <Modal
        open={rewrite}
        onClose={() => !rwBusy && setRewrite(false)}
        title="Rewrite this lesson with AI"
        description="The AI rewrites the body and key points from your instruction. The new version is marked unverified. Your unsaved edits here are not sent."
        footer={<><Button onClick={() => setRewrite(false)} disabled={rwBusy}>Cancel</Button><Button variant="primary" loading={rwBusy} disabled={instr.trim().length < 5 || dirty} onClick={() => void startRewrite()}>Rewrite</Button></>}
      >
        {dirty && <p className="t-small" style={{ color: 'var(--warn)', marginBottom: 8 }}>Save your changes first; the rewrite replaces the saved lesson.</p>}
        <Field label="What should change?">{(id) => <Textarea id={id} autoFocus rows={4} value={instr} placeholder="e.g. Simplify the language and add a worked example" onChange={(e) => setInstr(e.target.value)} />}</Field>
      </Modal>
    </div>
  )
}

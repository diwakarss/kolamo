import { Eye, Lightbulb, Pause, Play, Plus, RotateCcw, Search, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { Pack, PackItem, Story } from '../../../../../shared/pack'
import { link, paths } from '../../../lib/router'
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Tag, Textarea } from '../../../ui'

const uid = (): string => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
const parseTags = (s: string): string[] => [...new Set(s.split(/[,\n]/).map((t) => t.trim().toLowerCase()).filter(Boolean))]

/** Personal explain items whose tags overlap the story's tags. */
export function matchingItems(pack: Pack, story: Story): PackItem[] {
  const tags = new Set(story.tags.map((t) => t.toLowerCase()))
  if (tags.size === 0) return []
  return pack.items.filter((i) => i.type === 'explain' && i.personal && i.tags.some((t) => tags.has(t.toLowerCase())))
}

function UseFor({ pack, story }: { pack: Pack; story: Story }): JSX.Element | null {
  const items = matchingItems(pack, story)
  if (items.length === 0) return null
  return (
    <div className="st-usefor">
      <Lightbulb size={14} />
      <span>
        Use this story for:{' '}
        {items.map((i, n) => (
          <span key={i.id}>{n > 0 && ', '}<a href={link(paths.pack(pack.manifest.id, 'practise', i.id))}>{i.title}</a></span>
        ))}
      </span>
    </div>
  )
}

function fmt(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function PractiseAloud({ pack, story, onClose }: { pack: Pack; story: Story; onClose: () => void }): JSX.Element {
  const TOTAL = 120
  const [left, setLeft] = useState(TOTAL)
  const [running, setRunning] = useState(false)
  const [revealed, setRevealed] = useState(false)
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000)
    return () => window.clearInterval(id)
  }, [running])
  useEffect(() => {
    if (left === 0) {
      setRunning(false)
      setRevealed(true)
    }
  }, [left])
  return (
    <Card padding="lg" className="st-aloud">
      <p className="t-eyebrow">Practise aloud</p>
      <h2 className="st-aloud-title">{story.title || 'Untitled story'}</h2>
      {!revealed ? (
        <>
          <p className="t-muted">Tell it out loud, as you would in the interview: situation, what you did, what happened. Your text stays hidden until the time is up.</p>
          <div className={'st-timer' + (left <= 15 && running ? ' is-low' : '')} role="timer" aria-live="off">{fmt(left)}</div>
          <div className="u-row">
            <Button variant="primary" icon={running ? <Pause size={15} /> : <Play size={15} />} onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : left === TOTAL ? 'Start 2 minutes' : 'Resume'}</Button>
            <Button variant="ghost" icon={<RotateCcw size={15} />} onClick={() => { setRunning(false); setLeft(TOTAL) }}>Reset</Button>
            <Button variant="ghost" icon={<Eye size={15} />} onClick={() => setRevealed(true)}>Reveal my text</Button>
          </div>
        </>
      ) : (
        <>
          <div className="st-reveal">
            {(['situation', 'action', 'result'] as const).map((k) => (
              <div key={k}>
                <h3>{k}</h3>
                <p>{story[k] || <span className="t-muted">Nothing written yet.</span>}</p>
              </div>
            ))}
          </div>
          <UseFor pack={pack} story={story} />
          <div className="u-row">
            <Button onClick={() => { setRevealed(false); setLeft(TOTAL) }} icon={<RotateCcw size={15} />}>Go again</Button>
            <Button variant="ghost" onClick={onClose}>Back to editing</Button>
          </div>
        </>
      )}
    </Card>
  )
}

function Editor({ pack, story, onChange, onDelete, onAloud }: { pack: Pack; story: Story; onChange: (s: Story) => void; onDelete: () => void; onAloud: () => void }): JSX.Element {
  const [tagText, setTagText] = useState('')
  const addTags = (): void => {
    const t = parseTags(tagText)
    if (t.length) onChange({ ...story, tags: [...new Set([...story.tags, ...t])] })
    setTagText('')
  }
  const set = (k: 'title' | 'situation' | 'action' | 'result', v: string): void => onChange({ ...story, [k]: v })
  return (
    <Card padding="lg" className="st-editor">
      <div className="st-editor-head">
        <Field label="Title" hint="A handle for you, like 'The outage I diagnosed at 2 a.m.'">{(id) => <Input id={id} value={story.title} onChange={(e) => set('title', e.target.value)} placeholder="Story title" />}</Field>
      </div>
      <div className="st-sar">
        <Field label="Situation" hint="Context and the problem. Two or three sentences.">{(id) => <Textarea id={id} rows={3} value={story.situation} onChange={(e) => set('situation', e.target.value)} />}</Field>
        <Field label="Action" hint="What you personally did, step by step.">{(id) => <Textarea id={id} rows={4} value={story.action} onChange={(e) => set('action', e.target.value)} />}</Field>
        <Field label="Result" hint="The outcome, with a number if you can.">{(id) => <Textarea id={id} rows={3} value={story.result} onChange={(e) => set('result', e.target.value)} />}</Field>
      </div>
      <Field label="Tags" hint="Press Enter to add. Tags link this story to practice questions with the same tags.">
        {(id) => (
          <div className="st-tags">
            {story.tags.map((t) => <Tag key={t} onRemove={() => onChange({ ...story, tags: story.tags.filter((x) => x !== t) })}>{t}</Tag>)}
            <input id={id} className="st-taginput" value={tagText} placeholder={story.tags.length ? 'Add tag' : 'e.g. conflict, ownership'} onChange={(e) => setTagText(e.target.value)} onBlur={addTags} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTags() } else if (e.key === 'Backspace' && !tagText && story.tags.length) onChange({ ...story, tags: story.tags.slice(0, -1) }) }} />
          </div>
        )}
      </Field>
      <UseFor pack={pack} story={story} />
      <div className="st-editor-foot">
        <Button variant="primary" icon={<Play size={15} />} onClick={onAloud} disabled={!story.title.trim() && !story.situation.trim()}>Practise aloud</Button>
        <span className="u-spacer" />
        <Button variant="ghost" icon={<Trash2 size={15} />} onClick={onDelete}>Delete story</Button>
      </div>
    </Card>
  )
}

export function Stories({ pack, stories, onChange }: { pack: Pack; stories: Story[]; onChange: (s: Story[]) => void }): JSX.Element {
  const [selectedId, setSelectedId] = useState<string | null>(stories[0]?.id ?? null)
  const [tag, setTag] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [aloud, setAloud] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const allTags = useMemo(() => [...new Set(stories.flatMap((s) => s.tags))].sort(), [stories])
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase()
    return stories.filter((s) => (!tag || s.tags.includes(tag)) && (!n || `${s.title} ${s.situation} ${s.action} ${s.result}`.toLowerCase().includes(n)))
  }, [stories, tag, q])
  const selected = stories.find((s) => s.id === selectedId) ?? null

  const add = (): void => {
    const s: Story = { id: uid(), title: '', situation: '', action: '', result: '', tags: tag ? [tag] : [], updatedAt: new Date().toISOString() }
    onChange([s, ...stories])
    setSelectedId(s.id)
    setAloud(false)
  }
  const edit = (s: Story): void => onChange(stories.map((x) => (x.id === s.id ? { ...s, updatedAt: new Date().toISOString() } : x)))
  const remove = (): void => {
    if (!selected) return
    const rest = stories.filter((s) => s.id !== selected.id)
    onChange(rest)
    setSelectedId(rest[0]?.id ?? null)
    setConfirm(false)
  }

  if (stories.length === 0) {
    return (
      <Card padding="lg">
        <EmptyState
          icon={<Plus size={22} />}
          title="Write your first story"
          description="Interviewers ask for real examples: 'tell me about a time...'. Keep a few short stories as situation, action, result, tag them, and rehearse them aloud. Items in this pack that ask about your own experience will point you to the right one."
          action={<Button variant="primary" icon={<Plus size={15} />} onClick={add}>New story</Button>}
        />
      </Card>
    )
  }

  return (
    <div className="st">
      <aside className="st-list" aria-label="My stories">
        <div className="st-list-tools">
          <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={add}>New story</Button>
          <span className="t-muted t-small">{stories.length} stor{stories.length === 1 ? 'y' : 'ies'}</span>
        </div>
        {stories.length > 4 && <Input size="sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search stories" icon={<Search size={13} />} aria-label="Search stories" />}
        {allTags.length > 0 && (
          <div className="st-filter" role="group" aria-label="Filter by tag">
            <button type="button" className={'ref-chip' + (tag === null ? ' is-on' : '')} onClick={() => setTag(null)}>All</button>
            {allTags.map((t) => <button key={t} type="button" className={'ref-chip' + (tag === t ? ' is-on' : '')} aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)}>{t}</button>)}
          </div>
        )}
        <ul className="st-cards">
          {shown.map((s) => {
            const matches = matchingItems(pack, s).length
            return (
              <li key={s.id}>
                <button type="button" className={'st-card' + (s.id === selectedId ? ' is-on' : '')} aria-current={s.id === selectedId} onClick={() => { setSelectedId(s.id); setAloud(false) }}>
                  <span className="st-card-title">{s.title || 'Untitled story'}</span>
                  <span className="st-card-sum">{s.result || s.situation || 'Empty'}</span>
                  <span className="st-card-foot">
                    {s.tags.slice(0, 3).map((t) => <Badge key={t}>{t}</Badge>)}
                    {s.tags.length > 3 && <span className="t-xs t-muted">+{s.tags.length - 3}</span>}
                    {matches > 0 && <span className="st-card-match"><Lightbulb size={11} /> {matches}</span>}
                  </span>
                </button>
              </li>
            )
          })}
          {shown.length === 0 && <li className="t-muted t-small st-none">No story matches this filter.</li>}
        </ul>
      </aside>
      <div className="st-main">
        {selected ? (
          aloud ? <PractiseAloud pack={pack} story={selected} onClose={() => setAloud(false)} /> : <Editor key={selected.id} pack={pack} story={selected} onChange={edit} onDelete={() => setConfirm(true)} onAloud={() => setAloud(true)} />
        ) : (
          <EmptyState compact title="Pick a story" description="Choose one from the list or write a new one." action={<Button icon={<Plus size={15} />} onClick={add}>New story</Button>} />
        )}
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} size="sm" title="Delete this story?" description={selected?.title || 'Untitled story'} footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button><Button variant="danger" onClick={remove}>Delete</Button></>}>
        <p className="t-muted t-small">It is removed from your private notes on this computer.</p>
      </Modal>
    </div>
  )
}

import { Bot, Flag, SkipForward } from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import type { AnswerPayload, GradeOutcome, ItemState, Pack, PackItem } from '../../../../shared/pack'
import '../../pages/pack/practise.css'
import { link, paths } from '../../lib/router'
import { invalidateProgress, useProgress } from '../../lib/study'
import { useTutorContext } from '../../lib/tutorContext'
import { Badge, Button, EmptyState, Skeleton, Tag } from '../../ui'
import { openTutor } from '../../lib/tutorContext'
import { DIFF_LABEL, itemPrompt, itemTypeLabel, pct } from './itemMeta'
import { InstrumentRunner } from './InstrumentRunner'
import { McqRunner } from './McqRunner'
import { OpenRunner } from './OpenRunner'
import { RecallRunner } from './RecallRunner'
import { SequenceRunner } from './SequenceRunner'
const SqlRunner = lazy(() => import('./SqlRunner').then((m) => ({ default: m.SqlRunner })))

export interface ItemRunnerProps {
  pack: Pack
  item: PackItem
  /** Called once an answer is graded and its feedback is on screen (again after a retry). */
  onDone?: (o: GradeOutcome) => void
  /** When given, a "Skip" button is shown until the item is answered. */
  onSkip?: () => void
}

/** Renders one item and runs the answer -> grade -> feedback cycle. Remounts its state when the item changes. */
export function ItemRunner(props: ItemRunnerProps): JSX.Element {
  return <Runner key={`${props.pack.manifest.id}/${props.item.id}`} {...props} />
}

function Runner({ pack, item, onDone, onSkip }: ItemRunnerProps): JSX.Element {
  const packId = pack.manifest.id
  const progress = useProgress(packId)
  const [prior, setPrior] = useState<ItemState | null | undefined>(undefined)
  const [answered, setAnswered] = useState(false)
  const [extra, setExtra] = useState<{ context: string; suggestions: string[] } | null>(null)

  const articleRef = useRef<HTMLElement>(null)
  // Move focus into the item so Space, 1-4 and a-f work straight after picking it from a list or starting a session.
  useEffect(() => {
    const el = articleRef.current
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    if (prior === undefined && progress.data) setPrior(progress.data.items[item.id] ?? null)
  }, [prior, progress.data, item.id])

  const module = pack.manifest.modules.find((m) => m.id === item.moduleId)
  useTutorContext({
    itemId: item.id,
    label: `Item: ${item.title}`,
    context: extra?.context ?? `Item "${item.title}" (${itemTypeLabel(item, pack)}). Question:\n${itemPrompt(item)}`,
    suggestions: extra?.suggestions ?? ['Give me a hint without the answer', 'Why does this matter in practice?', 'What should I read before retrying this?']
  })

  const submit = useCallback(
    async (payload: AnswerPayload): Promise<GradeOutcome> => {
      const o = await window.study.answer(packId, item.id, payload)
      invalidateProgress(packId)
      if (!o.error) {
        setAnswered(true)
        onDone?.(o)
      }
      return o
    },
    [packId, item.id, onDone]
  )

  const askTutor = (): void => {
    setExtra(null)
    openTutor()
  }
  const followUp = (q: string, context: string): void => {
    setExtra({ context, suggestions: [q, 'Critique my answer to the first question', 'Give me a model answer to this follow-up'] })
    openTutor(q)
  }

  let body: JSX.Element
  switch (item.type) {
    case 'recall': body = <RecallRunner item={item} submit={submit} />; break
    case 'mcq': body = <McqRunner item={item} submit={submit} />; break
    case 'sequence': body = <SequenceRunner item={item} submit={submit} />; break
    case 'explain':
    case 'diagnose': body = <OpenRunner item={item} submit={submit} onFollowUp={followUp} />; break
    case 'sql':
      body = pack.manifest.capabilities.includes('sql')
        ? <Suspense fallback={<Skeleton height={180} radius={10} />}><SqlRunner item={item} submit={submit} /></Suspense>
        : <EmptyState compact tone="error" title="This item needs the SQL sandbox" description="The pack does not declare the sql capability, so this item cannot be run." />
      break
 case 'instrument': body = <InstrumentRunner pack={pack} item={item} previous={prior ?? undefined} submit={submit} />; break
    default:
      body = <EmptyState compact tone="error" title="Unknown item type" description="This item cannot be shown by this version of the app." />
  }

  const editable = pack.manifest.origin !== 'builtin'
  const prev = prior
  return (
    <article className="ir" aria-label={item.title} tabIndex={-1} ref={articleRef}>
      <header className="ir-head">
        <div className="ir-badges">
          {module && <Badge tone="accent">{module.title}</Badge>}
          <Badge>{DIFF_LABEL[item.difficulty]}</Badge>
          <Badge tone="info">{itemTypeLabel(item, pack)}</Badge>
          <span className="u-spacer" />
          {prev === undefined ? null : prev && prev.bestScore != null ? (
            <span className="ir-best" title={`${prev.attempts} attempt${prev.attempts === 1 ? '' : 's'}`}>Previous best <strong>{pct(prev.bestScore)}</strong> · {prev.attempts} {prev.attempts === 1 ? 'attempt' : 'attempts'}</span>
          ) : (
            <span className="ir-best">First time</span>
          )}
        </div>
        <h2 className="ir-title">{item.title}</h2>
        {item.tags.length > 0 && <div className="ir-tags">{item.tags.map((t) => <Tag key={t}>{t}</Tag>)}</div>}
      </header>
      <div className="ir-body">{body}</div>
      <footer className="ir-foot">
        <Button size="sm" variant="ghost" icon={<Bot size={14} />} onClick={askTutor}>Ask tutor</Button>
        {onSkip && !answered && <Button size="sm" variant="ghost" icon={<SkipForward size={14} />} onClick={onSkip}>Skip</Button>}
        <span className="u-spacer" />
        {editable && (
          <a className="ir-report" href={link(paths.pack(packId, 'edit', 'items', item.id))}><Flag size={13} /> Report a problem with this item</a>
        )}
      </footer>
    </article>
  )
}

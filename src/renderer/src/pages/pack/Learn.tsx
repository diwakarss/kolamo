import { AlertTriangle, ArrowRight, BookOpen, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Pack } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { navigate, paths } from '../../lib/router'
import { invalidateProgress, useProgress } from '../../lib/study'
import { useStudyTimer } from '../../lib/useStudyTimer'
import { useTutorContext } from '../../lib/tutorContext'
import { Badge, Button, Card, EmptyState, Skeleton, useToast } from '../../ui'
import { LessonNav } from './learn/LessonNav'
import { LessonReader } from './learn/LessonReader'
import { Inline, orderedLessons, orderedModules, readLastLesson, writeLastLesson } from './learn/util'
import { usePackCommands } from './learn/usePackCommands'
import './learn.css'

export function Learn({ pack, lessonId }: { pack: Pack; lessonId?: string }): JSX.Element {
  const m = pack.manifest
  const toast = useToast()
  const progress = useProgress(m.id)
  const lessons = useMemo(() => orderedLessons(pack), [pack])
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  useStudyTimer(m.id)

  // Server data is the truth again once it reloads.
  useEffect(() => setOverrides({}), [progress.data])
  const read = useMemo(() => {
    const s = new Set(progress.data?.lessonsRead ?? [])
    for (const [id, v] of Object.entries(overrides)) v ? s.add(id) : s.delete(id)
    return s
  }, [progress.data, overrides])

  const idx = lessonId ? lessons.findIndex((l) => l.id === lessonId) : -1
  const lesson = idx >= 0 ? lessons[idx] : undefined
  const prev = idx > 0 ? lessons[idx - 1] : undefined
  const next = idx >= 0 && idx < lessons.length - 1 ? lessons[idx + 1] : undefined

  useEffect(() => {
    if (lesson) writeLastLesson(m.id, lesson.id)
  }, [m.id, lesson])

  useTutorContext(
    lesson
      ? { lessonId: lesson.id, label: `Lesson: ${lesson.title}`, suggestions: ['Explain this lesson more simply', 'Quiz me on the key points', 'What would an interviewer ask about this?'] }
      : { label: `Learn: ${m.title}` }
  )

  const go = useCallback((id: string) => navigate(paths.pack(m.id, 'learn', id)), [m.id])
  const setRead = useCallback(
    (id: string, v: boolean) => {
      setOverrides((o) => ({ ...o, [id]: v }))
      window.study.markLessonRead(m.id, id, v).then(
        () => invalidateProgress(m.id),
        (e) => {
          setOverrides((o) => {
            const { [id]: _drop, ...rest } = o
            return rest
          })
          toast.error('Could not save your progress', errMsg(e))
        }
      )
    },
    [m.id, toast]
  )

  usePackCommands(
    m.id,
    m.title,
    () =>
      lesson
        ? [
            ...(next ? [{ id: 'learn:next', title: 'Next lesson', subtitle: next.title, group: 'Lessons', shortcut: 'J', run: () => go(next.id) }] : []),
            ...(prev ? [{ id: 'learn:prev', title: 'Previous lesson', subtitle: prev.title, group: 'Lessons', shortcut: 'K', run: () => go(prev.id) }] : []),
            { id: 'learn:toggle-read', title: read.has(lesson.id) ? 'Mark lesson as unread' : 'Mark lesson as read', subtitle: lesson.title, group: 'Lessons', shortcut: 'M', run: () => setRead(lesson.id, !read.has(lesson.id)) }
          ]
        : [],
    [lesson?.id, next?.id, prev?.id, read.has(lesson?.id ?? '')]
  )

  if (lessons.length === 0) {
    return (
      <div className="page">
        <EmptyState
          icon={<BookOpen size={22} />}
          title="No lessons in this pack yet"
          description={m.origin === 'builtin' ? 'This built-in pack has no lessons.' : 'Let the AI write lessons for a new sub-topic, or add them by hand in the editor.'}
          action={m.origin !== 'builtin' ? <><Button variant="primary" icon={<Sparkles size={15} />} onClick={() => navigate(paths.studio(m.id))}>Extend with AI</Button><Button onClick={() => navigate(paths.pack(m.id, 'edit'))}>Open the editor</Button></> : undefined}
        />
      </div>
    )
  }

  return (
    <div className="lc lc-learn">
      <LessonNav pack={pack} lessons={lessons} activeId={lesson?.id} read={read} loading={progress.loading && !progress.data} onOpen={go} />
      {lessonId && !lesson ? (
        <div className="lc-pane">
          <EmptyState
            tone="error"
            icon={<AlertTriangle size={22} />}
            title="That lesson does not exist"
            description={`There is no lesson "${lessonId}" in this pack. It may have been renamed or removed.`}
            action={<Button variant="primary" onClick={() => navigate(paths.pack(m.id, 'learn'))}>Back to all lessons</Button>}
          />
        </div>
      ) : lesson ? (
        <LessonReader
          key={lesson.id}
          pack={pack}
          lesson={lesson}
          prev={prev}
          next={next}
          isRead={read.has(lesson.id)}
          readKnown={!!progress.data}
          itemCount={pack.items.filter((i) => i.lessonId === lesson.id).length}
          onSetRead={(v) => setRead(lesson.id, v)}
          onGo={go}
        />
      ) : (
        <Resume pack={pack} read={read} loading={progress.loading && !progress.data} error={progress.error} retry={progress.reload} />
      )}
    </div>
  )
}

function Resume({ pack, read, loading, error, retry }: { pack: Pack; read: Set<string>; loading: boolean; error: string | null; retry: () => void }): JSX.Element {
  const m = pack.manifest
  const lessons = useMemo(() => orderedLessons(pack), [pack])
  const mods = orderedModules(pack)
  const lastId = readLastLesson(m.id)
  const last = lessons.find((l) => l.id === lastId)
  const firstUnread = lessons.find((l) => !read.has(l.id))
  const target = last && !read.has(last.id) ? last : firstUnread ?? last ?? lessons[0]
  const doneAll = lessons.every((l) => read.has(l.id))
  const remaining = lessons.filter((l) => !read.has(l.id)).reduce((a, l) => a + l.minutes, 0)
  const started = read.size > 0 || !!last

  return (
    <div className="lc-pane">
      <div className="lc-resume">
        <p className="t-eyebrow">{doneAll ? 'All lessons read' : started ? 'Pick up where you left off' : 'Start here'}</p>
        {loading ? (
          <div className="u-stack-lg"><Skeleton height={30} width="70%" /><Skeleton lines={3} /></div>
        ) : (
          <Card padding="lg" accent={m.accent} className="lc-resume-card">
            <div className="lc-crumb">{mods.find((x) => x.id === target.moduleId)?.title}</div>
            <h2 className="lc-resume-title">{target.title}</h2>
            <div className="lc-meta">
              <span className="lc-meta-i">{target.minutes} min</span>
              <Badge>{target.difficulty}</Badge>
              {!target.verified && <Badge tone="warn">Unverified</Badge>}
            </div>
            {target.keyPoints.length > 0 && <ul className="lc-resume-points">{target.keyPoints.slice(0, 3).map((k, i) => <li key={i}><Inline text={k} /></li>)}</ul>}
            <div className="u-row">
              <Button variant="primary" size="lg" icon={<ArrowRight size={16} />} onClick={() => navigate(paths.pack(m.id, 'learn', target.id))}>{started ? 'Continue' : 'Start reading'}</Button>
              <span className="t-muted t-small">{doneAll ? 'Open any lesson on the left to revisit it.' : `${lessons.length - lessons.filter((l) => read.has(l.id)).length} lessons and about ${remaining} min left`}</span>
            </div>
          </Card>
        )}
        {error && <EmptyState compact tone="error" icon={<AlertTriangle size={18} />} title="Could not load your reading progress" description={error} action={<Button size="sm" onClick={retry}>Try again</Button>} />}
        <p className="lc-keyhint">Pick any lesson from the list. Inside a lesson, J and K (or the arrow keys) move between lessons and M marks it read.</p>
      </div>
    </div>
  )
}

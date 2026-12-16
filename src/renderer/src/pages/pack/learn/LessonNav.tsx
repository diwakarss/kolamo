import { Check } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { Pack, PackLesson } from '../../../../../shared/pack'
import { Bar, Skeleton, Tooltip } from '../../../ui'
import { orderedModules } from './util'

export function LessonNav({ pack, lessons, activeId, read, loading, onOpen }: { pack: Pack; lessons: PackLesson[]; activeId?: string; read: Set<string>; loading: boolean; onOpen: (id: string) => void }): JSX.Element {
  const mods = orderedModules(pack)
  const groups = mods.map((m) => ({ m, ls: lessons.filter((l) => l.moduleId === m.id) })).filter((g) => g.ls.length > 0)
  const orphans = lessons.filter((l) => !mods.some((m) => m.id === l.moduleId))
  if (orphans.length) groups.push({ m: { id: '_', title: 'Other', summary: '', order: 999 }, ls: orphans })
  const total = lessons.length
  const done = lessons.filter((l) => read.has(l.id)).length
  const ref = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest' })
  }, [activeId])

  return (
    <nav className="lc-nav" aria-label="Lessons">
      <div className="lc-nav-head">
        <div className="lc-nav-count">{loading ? <Skeleton width={90} height={14} /> : <><b>{done}</b> of {total} read</>}</div>
        <Bar value={total ? done / total : 0} color="var(--pack-accent)" height={4} label="Lessons read" />
      </div>
      <div className="lc-nav-scroll">
        {groups.map(({ m, ls }) => {
          const n = ls.filter((l) => read.has(l.id)).length
          return (
            <section key={m.id} className="lc-nav-group">
              <h3 className="lc-nav-mod"><span>{m.title}</span><em>{loading ? '' : `${n}/${ls.length}`}</em></h3>
              <ul>
                {ls.map((l) => {
                  const isRead = read.has(l.id)
                  const active = l.id === activeId
                  return (
                    <li key={l.id}>
                      <button ref={active ? ref : undefined} type="button" className={'lc-nav-item' + (active ? ' is-active' : '') + (isRead ? ' is-read' : '')} aria-current={active ? 'page' : undefined} onClick={() => onOpen(l.id)}>
                        <span className={'lc-tick' + (isRead ? ' is-on' : '')} aria-label={isRead ? 'Read' : 'Not read'}>{isRead && <Check size={10} strokeWidth={3.4} />}</span>
                        <span className="lc-nav-title">{l.title}</span>
                        {!l.verified && (
                          <Tooltip content="Unverified: not yet checked by you"><span className="lc-udot" aria-label="Unverified" /></Tooltip>
                        )}
                        <span className="lc-nav-min">{l.minutes}m</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </div>
    </nav>
  )
}

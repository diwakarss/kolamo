import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Pack, PackLesson } from '../../../../../shared/pack'
import { Kolam, Skeleton } from '../../../ui'
import { orderedModules } from './util'

export function LessonNav({ pack, lessons, activeId, read, loading, onOpen }: { pack: Pack; lessons: PackLesson[]; activeId?: string; read: Set<string>; loading: boolean; onOpen: (id: string) => void }): JSX.Element {
  const mods = orderedModules(pack)
  const groups = mods.map((m) => ({ m, ls: lessons.filter((l) => l.moduleId === m.id) })).filter((g) => g.ls.length > 0)
  const orphans = lessons.filter((l) => !mods.some((m) => m.id === l.moduleId))
  if (orphans.length) groups.push({ m: { id: '_', title: 'Other', summary: '', order: 999 }, ls: orphans })
  const total = lessons.length
  const done = lessons.filter((l) => read.has(l.id)).length
  const ref = useRef<HTMLButtonElement | null>(null)
  // One module is open at a time by default: the one being read, else the first with something left to read.
  const current = groups.find((g) => g.ls.some((l) => l.id === activeId)) ?? groups.find((g) => g.ls.some((l) => !read.has(l.id))) ?? groups[0]
  const currentId = current?.m.id
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const isOpen = (id: string): boolean => toggled[id] ?? id === currentId
  useEffect(() => setToggled((t) => (currentId && t[currentId] === false ? { ...t, [currentId]: true } : t)), [currentId])
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest' })
  }, [activeId, currentId])

  return (
    <nav className="lc-nav" aria-label="Lessons">
      <div className="lc-nav-head">
        <div className="lc-nav-count">{loading ? <Skeleton width={90} height={14} /> : <>{done} of {total} lessons read</>}</div>
        <Kolam done={loading ? 0 : done} total={total} label={`${done} of ${total} lessons read`} />
      </div>
      <div className="lc-nav-scroll">
        {groups.map(({ m, ls }) => {
          const n = ls.filter((l) => read.has(l.id)).length
          return (
            <section key={m.id} className="lc-nav-group">
              <h3>
                <button type="button" className="lc-nav-mod" aria-expanded={isOpen(m.id)} onClick={() => setToggled((t) => ({ ...t, [m.id]: !isOpen(m.id) }))}>
                  <ChevronRight size={14} /><span>{m.title}</span><em>{loading ? '' : `${n}/${ls.length}`}</em>
                </button>
              </h3>
              {isOpen(m.id) && <ul>
                {ls.map((l) => {
                  const isRead = read.has(l.id)
                  const active = l.id === activeId
                  return (
                    <li key={l.id}>
                      <button ref={active ? ref : undefined} type="button" className={'lc-nav-item' + (active ? ' is-active' : '') + (isRead ? ' is-read' : '')} aria-current={active ? 'page' : undefined} onClick={() => onOpen(l.id)}>
                        <span className={'lc-tick' + (isRead ? ' is-on' : '')} role="img" aria-label={isRead ? 'Read' : 'Not read'} />
                        <span className="lc-nav-title">{l.title}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>}
            </section>
          )
        })}
      </div>
    </nav>
  )
}

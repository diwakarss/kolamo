import { CheckCheck, Copy, FileText, LayoutList, ListChecks, Lock, Settings2, Sparkles, Table2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Pack, ValidationIssue } from '../../../../shared/pack'
import { errMsg } from '../../lib/format'
import { navigate, paths, useNavigationGuard } from '../../lib/router'
import { invalidate } from '../../lib/study'
import { Badge, Button, Card, Drawer, EmptyState, Tabs, useToast } from '../../ui'
import { VALIDATE_FLAG } from '../studio/studioCommands'
import { IssueGroup } from '../studio/ReviewStep'
import { type SectionProps } from './edit/common'
import { Details } from './edit/Details'
import { Items } from './edit/Items'
import { Lessons } from './edit/Lessons'
import { Reference } from './edit/Reference'
import { Tabs as TabsEditor } from './edit/Tabs'
import '../studio/studio.css'

const SECTIONS = ['details', 'lessons', 'items', 'tabs', 'reference'] as const
type Section = (typeof SECTIONS)[number]

/** Manual pack editor: details and modules, lessons, items, tabs, reference sheet. Built-in packs are read-only. */
export function Edit({ pack, section, subId }: { pack: Pack; section?: string; subId?: string }): JSX.Element {
  const toast = useToast()
  const packId = pack.manifest.id
  const sec: Section = (SECTIONS as readonly string[]).includes(section ?? '') ? (section as Section) : 'details'
  const dirtyRef = useRef(false)
  const [issues, setIssues] = useState<ValidationIssue[] | null>(null)
  const [vOpen, setVOpen] = useState(false)
  const [vBusy, setVBusy] = useState(false)
  const [dupBusy, setDupBusy] = useState(false)

  const onDirty = useCallback((d: boolean) => {
    dirtyRef.current = d
  }, [])
  const go = useCallback((path: string) => navigate(path), [])
  useNavigationGuard(() => dirtyRef.current, 'You have unsaved changes in the editor. Leave without saving?')

  const validate = useCallback(async (): Promise<void> => {
    setVBusy(true)
    try {
      setIssues(await window.study.validatePack(packId))
      setVOpen(true)
    } catch (e) {
      toast.error('Could not validate', errMsg(e))
    } finally {
      setVBusy(false)
    }
  }, [packId]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Validate current pack" from the command palette.
  useEffect(() => {
    const run = (): void => {
      try {
        if (sessionStorage.getItem(VALIDATE_FLAG) === packId) {
          sessionStorage.removeItem(VALIDATE_FLAG)
          void validate()
        }
      } catch {
        /* ignore */
      }
    }
    run()
    window.addEventListener('studio:validate', run)
    return () => window.removeEventListener('studio:validate', run)
  }, [packId, validate])

  if (pack.manifest.origin === 'builtin') {
    const duplicate = async (): Promise<void> => {
      setDupBusy(true)
      try {
        const s = await window.study.duplicatePack(packId, `${pack.manifest.title} (my copy)`)
        invalidate('packs')
        toast.success('Copy created', s.manifest.title)
        navigate(paths.pack(s.manifest.id, 'edit'))
      } catch (e) {
        toast.error('Could not duplicate the pack', errMsg(e))
      } finally {
        setDupBusy(false)
      }
    }
    return (
      <div className="page">
        <Card padding="lg">
          <EmptyState icon={<Lock size={22} />} title="Built-in packs are read-only" description="This pack ships with the app, so it cannot be edited. Duplicate it to your library and you can change anything in the copy; the original stays as it is." action={<Button variant="primary" icon={<Copy size={15} />} loading={dupBusy} onClick={() => void duplicate()}>Duplicate to edit</Button>} />
        </Card>
      </div>
    )
  }

  const sp: SectionProps = { packId, onDirty, go }
  const errors = issues?.filter((i) => i.severity === 'error') ?? []
  const warnings = issues?.filter((i) => i.severity === 'warning') ?? []

  let body: JSX.Element
  switch (sec) {
    case 'lessons': body = <Lessons pack={pack} subId={subId} {...sp} />; break
    case 'items': body = <Items pack={pack} subId={subId} {...sp} />; break
    case 'tabs': body = <TabsEditor pack={pack} {...sp} />; break
    case 'reference': body = <Reference pack={pack} {...sp} />; break
    default: body = <Details pack={pack} {...sp} />
  }

  return (
    <div className="ed page-wide">
      <div className="ed-bar">
        <Tabs
          ariaLabel="Editor sections"
          value={sec}
          onChange={(id) => go(paths.pack(packId, 'edit', id))}
          items={[
            { id: 'details', label: 'Details', icon: <Settings2 size={15} /> },
            { id: 'lessons', label: 'Lessons', icon: <FileText size={15} />, badge: pack.lessons.length },
            { id: 'items', label: 'Items', icon: <ListChecks size={15} />, badge: pack.items.length },
            { id: 'tabs', label: 'Tabs', icon: <LayoutList size={15} /> },
            { id: 'reference', label: 'Reference', icon: <Table2 size={15} />, badge: pack.cheatsheet.length || undefined }
          ]}
        />
        <span className="u-spacer" />
        <div className="u-row ed-bar-actions">
          <Button size="sm" icon={<Sparkles size={14} />} onClick={() => go(paths.studio(packId))}>Extend with AI</Button>
          <Button size="sm" icon={<CheckCheck size={14} />} loading={vBusy} onClick={() => void validate()}>Validate pack</Button>
        </div>
      </div>
      <div className="ed-body">{body}</div>

      <Drawer open={vOpen} onClose={() => setVOpen(false)} title="Validation" width={480}>
        <div className="u-stack-lg" onClickCapture={(e) => { if ((e.target as HTMLElement).closest('a')) setVOpen(false) }}>
          {issues && errors.length === 0 && warnings.length === 0 && (
            <div className="u-row"><CheckCheck size={18} className="st-ico-ok" /><span>No problems found. The pack is structurally sound.</span></div>
          )}
          {errors.length > 0 && <IssueGroup title="Errors: fix these" tone="danger" packId={packId} list={errors} max={50} />}
          {warnings.length > 0 && <IssueGroup title="Warnings" tone="warn" packId={packId} list={warnings} max={50} />}
          {issues && <div className="t-xs t-muted"><Badge>{errors.length} {errors.length === 1 ? 'error' : 'errors'}</Badge> <Badge>{warnings.length} {warnings.length === 1 ? 'warning' : 'warnings'}</Badge> Warnings do not stop the pack from working.</div>}
        </div>
      </Drawer>

    </div>
  )
}


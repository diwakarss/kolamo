import { ArrowDown, ArrowUp, ClipboardPaste, Plus, Save, Table2, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CheatEntry, Pack } from '../../../../../shared/pack'
import { errMsg } from '../../../lib/format'
import { invalidatePack } from '../../../lib/study'
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, Textarea, useToast } from '../../../ui'
import { useDirtyGuard, type SectionProps } from './common'

/** Tab-separated lines: section, term, meaning, example. 3 columns: section, term, meaning. 2 columns: term, meaning. */
export function parseBulk(text: string, defaultSection: string): CheatEntry[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l) => l.trim())
    .map((line) => {
      const c = line.split('\t').map((x) => x.trim())
      if (c.length >= 4) return { section: c[0] || defaultSection, term: c[1], meaningMd: c[2], example: c.slice(3).join(' ') || undefined }
      if (c.length === 3) return { section: c[0] || defaultSection, term: c[1], meaningMd: c[2] }
      if (c.length === 2) return { section: defaultSection, term: c[0], meaningMd: c[1] }
      return { section: defaultSection, term: c[0], meaningMd: '' }
    })
}

export function Reference({ pack, packId, onDirty }: SectionProps & { pack: Pack }): JSX.Element {
  const toast = useToast()
  const [base, setBase] = useState<CheatEntry[]>(pack.cheatsheet)
  const [rows, setRows] = useState<CheatEntry[]>(pack.cheatsheet)
  const [saving, setSaving] = useState(false)
  const [tried, setTried] = useState(false)
  const [bulk, setBulk] = useState(false)
  const [text, setText] = useState('')
  const [defSection, setDefSection] = useState('General')

  const dirty = JSON.stringify(rows) !== JSON.stringify(base)
  useDirtyGuard(dirty, onDirty)
  const sig = JSON.stringify(pack.cheatsheet)
  useEffect(() => {
    if (!dirty) {
      setBase(pack.cheatsheet)
      setRows(pack.cheatsheet)
    }
  }, [sig]) // eslint-disable-line react-hooks/exhaustive-deps

  const setRow = (i: number, p: Partial<CheatEntry>): void => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const move = (i: number, d: number): void => setRows((r) => {
    const n = [...r]
    ;[n[i], n[i + d]] = [n[i + d], n[i]]
    return n
  })
  const bad = (r: CheatEntry): boolean => !r.term.trim() || !r.meaningMd.trim() || !r.section.trim()
  const invalid = rows.filter(bad).length
  const sections = [...new Set(rows.map((r) => r.section).filter(Boolean))]
  const parsed = parseBulk(text, defSection.trim() || 'General')

  const save = async (): Promise<void> => {
    setTried(true)
    if (invalid) {
      toast.error('Every entry needs a section, a term and a meaning')
      return
    }
    setSaving(true)
    try {
      const out = rows.map((r) => ({ ...r, example: r.example?.trim() || undefined }))
      await window.study.saveCheatsheet(packId, out)
      setBase(out)
      setRows(out)
      invalidatePack(packId)
      toast.success('Reference saved', `${out.length} entries`)
    } catch (e) {
      toast.error('Could not save', errMsg(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="ed-pane">
      <div className="ed-form-head">
        <div>
          <div className="t-eyebrow">Reference sheet</div>
          <h2 className="ed-form-title">{rows.length} {rows.length === 1 ? "entry" : "entries"} in {sections.length} {sections.length === 1 ? "section" : "sections"}</h2>
          <p className="t-muted t-small">Short definitions the learner can search while studying. One row per term.</p>
        </div>
        <div className="u-row">
          {dirty && <Badge tone="warn" dot>Unsaved</Badge>}
          <Button icon={<ClipboardPaste size={14} />} onClick={() => setBulk(true)}>Paste from a table</Button>
          <Button icon={<Plus size={15} />} onClick={() => setRows((r) => [...r, { section: r[r.length - 1]?.section ?? 'General', term: '', meaningMd: '' }])}>Add entry</Button>
          <Button variant="primary" icon={<Save size={15} />} loading={saving} disabled={!dirty} onClick={() => void save()}>Save reference</Button>
        </div>
      </div>

      {rows.length === 0 ? (
        <Card padding="lg"><EmptyState icon={<Table2 size={22} />} title="No reference entries yet" description="Add terms one at a time, or paste a table from a spreadsheet: columns are section, term, meaning and an optional example, separated by tabs." action={<><Button variant="primary" icon={<Plus size={15} />} onClick={() => setRows([{ section: 'General', term: '', meaningMd: '' }])}>Add the first entry</Button><Button icon={<ClipboardPaste size={14} />} onClick={() => setBulk(true)}>Paste from a table</Button></>} /></Card>
      ) : (
        <Card padding="none" className="ed-table-card">
          <div className="ed-table" role="table" aria-label="Reference entries">
            <div className="ed-trow ed-thead" role="row"><span>Section</span><span>Term</span><span>Meaning</span><span>Example</span><span /></div>
            {rows.map((r, i) => {
              const e = tried && bad(r)
              return (
                <div key={i} className="ed-trow" role="row">
                  <Input list="ed-sections" aria-label={`Section ${i + 1}`} size="sm" value={r.section} invalid={e && !r.section.trim()} onChange={(ev) => setRow(i, { section: ev.target.value })} />
                  <Input aria-label={`Term ${i + 1}`} size="sm" value={r.term} invalid={e && !r.term.trim()} onChange={(ev) => setRow(i, { term: ev.target.value })} />
                  <Textarea aria-label={`Meaning ${i + 1}`} rows={2} value={r.meaningMd} invalid={e && !r.meaningMd.trim()} onChange={(ev) => setRow(i, { meaningMd: ev.target.value })} />
                  <Textarea aria-label={`Example ${i + 1}`} rows={2} mono value={r.example ?? ''} onChange={(ev) => setRow(i, { example: ev.target.value })} />
                  <span className="ed-row-tools is-col">
                    <IconButton icon={<ArrowUp size={14} />} label="Move up" size="sm" disabled={i === 0} onClick={() => move(i, -1)} />
                    <IconButton icon={<ArrowDown size={14} />} label="Move down" size="sm" disabled={i === rows.length - 1} onClick={() => move(i, 1)} />
                    <IconButton icon={<Trash2 size={14} />} label="Delete entry" size="sm" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} />
                  </span>
                </div>
              )
            })}
          </div>
          <datalist id="ed-sections">{sections.map((s) => <option key={s} value={s} />)}</datalist>
        </Card>
      )}
      {tried && invalid > 0 && <div className="ui-field-error" style={{ marginTop: 8 }}>{invalid} entr{invalid === 1 ? 'y is' : 'ies are'} incomplete: each needs a section, a term and a meaning.</div>}

      <Modal
        open={bulk}
        onClose={() => setBulk(false)}
        size="lg"
        title="Paste from a table"
        description="Copy rows from a spreadsheet and paste them here. Columns, separated by tabs: section, term, meaning, example (optional). Two columns are read as term and meaning."
        footer={<><Button onClick={() => setBulk(false)}>Cancel</Button><Button variant="primary" disabled={parsed.length === 0} onClick={() => { setRows((r) => [...r, ...parsed]); setBulk(false); setText('') }}>Add {parsed.length} entr{parsed.length === 1 ? 'y' : 'ies'}</Button></>}
      >
        <div className="u-stack">
          <Field label="Rows">{(id) => <Textarea id={id} mono rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Build\tlinker\tCombines object files into one program\tld main.o -o app\nBuild\tcompiler\tTurns source into object files'} />}</Field>
          <Field label="Section for rows that have none" hint="Used when you paste only a term and a meaning.">{(id) => <Input id={id} value={defSection} onChange={(e) => setDefSection(e.target.value)} />}</Field>
          {parsed.length > 0 && <div className="t-small t-muted">Preview: {parsed.slice(0, 3).map((p) => `${p.term || '?'} (${p.section})`).join(', ')}{parsed.length > 3 ? `, and ${parsed.length - 3} more` : ''}</div>}
        </div>
      </Modal>
    </div>
  )
}

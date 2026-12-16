// Browser-preview only (#/_kit): every ui/ component on one page for design review. Not reachable in the Electron build.
import { Download, Plus, Settings } from 'lucide-react'
import { useState } from 'react'
import { AI_LESSONS } from '../mock/aiPack'
import {
  Badge, Bar, Button, Card, Checkbox, CodeBlock, Drawer, EmptyState, Field, IconButton, Input, Kbd, MarkdownView, Modal, Ring, SegmentedControl, Select,
  Skeleton, SourceList, Stepper, Tabs, Tag, Textarea, Tree, useToast, type TreeNode
} from '../ui'

const initial: TreeNode[] = [
  { id: 'm1', label: 'Foundations', meta: '3 lessons', children: [{ id: 'l1', label: 'Core concepts' }, { id: 'l2', label: 'How the pieces fit' }] },
  { id: 'm2', label: 'Troubleshooting', meta: '2 lessons', children: [{ id: 'l3', label: 'A diagnostic method' }] }
]

function Sec({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <section style={{ marginBottom: 'var(--s-7)' }}>
      <h2 className="t-eyebrow" style={{ marginBottom: 'var(--s-3)' }}>{title}</h2>
      {children}
    </section>
  )
}

export default function DevKit(): JSX.Element {
  const [seg, setSeg] = useState('a')
  const [tab, setTab] = useState('one')
  const [chk, setChk] = useState(true)
  const [modal, setModal] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [tree, setTree] = useState(initial)
  const [sel, setSel] = useState<string | null>('l1')
  const toast = useToast()
  const lesson = AI_LESSONS[3]
  return (
    <div className="page-wide">
      <h1 className="t-title" style={{ marginBottom: 'var(--s-6)' }}>UI kit</h1>
      <Sec title="Buttons">
        <div className="u-row-wrap">
          <Button variant="primary">Primary</Button><Button>Secondary</Button><Button variant="ghost">Ghost</Button><Button variant="danger">Danger</Button>
          <Button variant="primary" icon={<Plus size={15} />}>With icon</Button><Button loading>Loading</Button><Button disabled>Disabled</Button><Button size="sm">Small</Button><Button size="lg" variant="primary">Large</Button>
          <IconButton icon={<Settings size={16} />} label="Settings" /><IconButton icon={<Download size={16} />} label="Download" variant="secondary" active />
        </div>
      </Sec>
      <Sec title="Badges, tags, keys">
        <div className="u-row-wrap">
          <Badge>Neutral</Badge><Badge tone="accent" dot>3 due</Badge><Badge tone="ok">Verified</Badge><Badge tone="warn">Unverified</Badge><Badge tone="danger">Failed</Badge><Badge tone="info">Info</Badge>
          <Tag>networking</Tag><Tag color="#0d9488">rag</Tag><Tag onRemove={() => undefined}>removable</Tag><Kbd keys="Ctrl K" /><Kbd keys="g l" />
        </div>
      </Sec>
      <Sec title="Progress">
        <div className="u-row-wrap" style={{ gap: 24 }}>
          <Ring value={0.46} color="#0d9488">46%</Ring><Ring value={0.8} size={80} stroke={7} /><Ring value={0.2} size={32} stroke={4}>{false}</Ring>
          <div style={{ width: 260 }} className="u-stack"><Bar value={0.35} color="var(--accent)" /><Bar value={0.7} color="#0d9488" height={10} /><Bar value={0.5} active /></div>
        </div>
      </Sec>
      <Sec title="Navigation">
        <div className="u-stack">
          <Tabs items={[{ id: 'one', label: 'Overview' }, { id: 'two', label: 'Review', badge: 7 }, { id: 'three', label: 'Disabled', disabled: true }]} value={tab} onChange={setTab} />
          <div><SegmentedControl value={seg} onChange={setSeg} options={[{ value: 'a', label: 'System' }, { value: 'b', label: 'Light' }, { value: 'c', label: 'Dark' }]} /></div>
          <Stepper steps={[{ id: '1', label: 'Brief' }, { id: '2', label: 'Outline' }, { id: '3', label: 'Generate' }, { id: '4', label: 'Review' }]} current={1} />
        </div>
      </Sec>
      <Sec title="Form controls">
        <div style={{ maxWidth: 520 }} className="u-stack">
          <Field label="Topic" hint="What do you want to learn?">{(id) => <Input id={id} placeholder="Supporting AI and developer tools" />}</Field>
          <Field label="Deadline" optional error="Pick a date in the future">{(id) => <Input id={id} type="date" invalid />}</Field>
          <Field label="Depth">{(id) => <Select id={id} options={[{ value: 'quick', label: 'Quick (about 2h)' }, { value: 'standard', label: 'Standard (about 8h)' }]} />}</Field>
          <Field label="Your answer">{(id) => <Textarea id={id} placeholder="Type your answer…" />}</Field>
          <Checkbox checked={chk} onChange={setChk} label="Include follow-up questions" hint="Asks one probing question when a point is missed." />
        </div>
      </Sec>
      <Sec title="Outline tree">
        <div style={{ maxWidth: 560 }}>
          <Tree nodes={tree} onChange={setTree} selectedId={sel} onSelect={setSel} createNode={(_p, depth) => ({ id: 'n' + Math.random().toString(36).slice(2, 6), label: depth === 0 ? 'New module' : 'New lesson', children: depth === 0 ? [] : undefined })} addLabel={(_p, d) => (d === 0 ? 'Add module' : 'Add lesson')} />
        </div>
      </Sec>
      <Sec title="Cards and states">
        <div className="u-grid-cards">
          <Card title="Card with header" actions={<Badge tone="ok">Done</Badge>}>Body text inside a card.</Card>
          <Card accent="#0d9488" interactive>Interactive card with accent</Card>
          <Card padding="sm"><Skeleton lines={3} /></Card>
          <Card><EmptyState compact title="Nothing due" description="Come back tomorrow or practise something new." action={<Button size="sm">Practise</Button>} /></Card>
        </div>
      </Sec>
      <Sec title="Overlays">
        <div className="u-row-wrap">
          <Button onClick={() => setModal(true)}>Open modal</Button><Button onClick={() => setDrawer(true)}>Open drawer</Button>
          <Button onClick={() => toast.success('Saved', 'Your changes were stored.')}>Success toast</Button><Button onClick={() => toast.error('Could not save', 'Disk is full.')}>Error toast</Button>
        </div>
        <Modal open={modal} onClose={() => setModal(false)} title="Delete this pack?" description="This removes the pack and its progress." footer={<><Button variant="ghost" onClick={() => setModal(false)}>Cancel</Button><Button variant="danger" onClick={() => setModal(false)}>Delete</Button></>}>Body content.</Modal>
        <Drawer open={drawer} onClose={() => setDrawer(false)} title="Drawer">Drawer content.</Drawer>
      </Sec>
      <Sec title="Code, sources">
        <CodeBlock language="bash" code={'g++ -g -fsanitize=address main.cpp -o app\n./app'} />
        <div style={{ maxWidth: 560 }}><SourceList sources={[...lesson.sources, { title: 'Not checked yet', url: 'https://example.com/x', reachable: null }, { title: 'Broken link', url: 'https://example.com/y', reachable: false }]} /></div>
      </Sec>
      <Sec title="Markdown with mermaid (lesson body)">
        <div style={{ maxWidth: 760 }}><MarkdownView prose source={lesson.bodyMd} /></div>
      </Sec>
    </div>
  )
}

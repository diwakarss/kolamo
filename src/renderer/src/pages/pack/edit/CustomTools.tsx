// Pack editor, Details: the pack's custom tools (listing, preview, details with source / amend / revert / remove) and the
// manual "New tool" path: a code editor, a live sealed preview, the same static scan and the same live check Pack Studio runs.
import { html as htmlLang } from '@codemirror/lang-html'
import CodeMirror from '@uiw/react-codemirror'
import { Pencil, Play, Plus, ShieldCheck, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toolDocumentProblems, verifiedState } from '../../../../../shared/customTools'
import type { CustomInstrument, Pack, ToolVerifyResult } from '../../../../../shared/pack'
import { CUSTOM_INSTRUMENT_MAX_BYTES, validateCustomInstrumentHtml } from '../../../../../shared/instruments'
import { REFERENCE_TOOLS } from '../../../../../shared/referenceTools'
import { ToolBadge, ToolPanel } from '../../../instruments/custom/ToolPanel'
import { ToolPreview } from '../../../instruments/custom/ToolPreview'
import { verifyToolDocument } from '../../../instruments/custom/verifyTool'
import { errMsg } from '../../../lib/format'
import { navigate, paths } from '../../../lib/router'
import { invalidatePack } from '../../../lib/study'
import { useTheme } from '../../../lib/theme'
import { Badge, Button, Card, Field, Input, Select, Textarea, useToast } from '../../../ui'
import { uniqueId } from '../../studio/common'
import { SectionTitle } from './common'
import '../../../instruments/custom/custom.css'

const GRADINGS: { value: CustomInstrument['grading']; label: string }[] = [
  { value: 'computed', label: 'The tool scores it (a fixed rule)' },
  { value: 'judged', label: 'Judged against a rubric' },
  { value: 'self', label: 'The learner rates it' }
]

const BLANK = `<!doctype html>
<html lang="en">
<head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>My tool</title>
<style>
  /* The SDK provides --bg --panel --text --muted --border --accent --good --bad --radius --font --mono
     and styles for button, input, .card, .row, .stack. Add only what is yours. */
</style>
</head>
<body>
<div class="stack">
  <div id="q">Say hello.</div>
  <div class="row"><button class="primary" id="go">Done</button></div>
</div>
<script>
  // Grading 'computed': score is 1 when the learner clicked Done, else 0. Deterministic.
  var cfg = { text: 'Say hello.' };
  tool.onInit(function (init) { cfg = init.config || cfg; document.getElementById('q').textContent = cfg.text; });
  document.getElementById('go').addEventListener('click', function () {
    tool.submit({ submission: { done: true }, score: 1, summary: 'The learner clicked Done.' });
  });
  tool.selfTest = function () { return { ok: true }; };
</script>
</body>
</html>
`

const TEMPLATES: { id: string; label: string; make(): { html: string; title: string; description: string; grading: CustomInstrument['grading']; configGuide: string; examples: unknown[] } }[] = [
  { id: 'blank', label: 'Blank (the smallest working tool)', make: () => ({ html: BLANK, title: '', description: '', grading: 'computed', configGuide: 'Field: "text" (text shown to the learner). Example: {"text": "Say hello."}.', examples: [{ text: 'Say hello.' }, { text: 'Say goodbye.' }] }) },
  ...Object.values(REFERENCE_TOOLS).map((t) => ({ id: t.key, label: `${t.title} (${t.grading === 'computed' ? 'scored' : t.grading === 'judged' ? 'judged' : 'explorable'})`, make: () => ({ html: t.html, title: `${t.title} copy`, description: t.description, grading: t.grading, configGuide: t.configGuide ?? '', examples: t.exampleConfigs ?? [] }) }))
]

const fmtKb = (s: string): string => `${(new TextEncoder().encode(s).length / 1024).toFixed(1)} KB`

/** The editor: code on one side, the sealed tool running on the other. */
function ToolEditor({ pack, tool, onClose }: { pack: Pack; tool: CustomInstrument | null; onClose(): void }): JSX.Element {
  const toast = useToast()
  const { dark } = useTheme()
  const t0 = tool ? { html: tool.html, title: tool.title, description: tool.description, grading: tool.grading, configGuide: tool.configGuide ?? '', examples: tool.exampleConfigs ?? [] } : TEMPLATES[0].make()
  const [title, setTitle] = useState(t0.title)
  const [description, setDescription] = useState(t0.description)
  const [grading, setGrading] = useState(t0.grading)
  const [code, setCode] = useState(t0.html)
  const [guide, setGuide] = useState(t0.configGuide)
  const [examplesText, setExamplesText] = useState(JSON.stringify(t0.examples, null, 2))
  const [liveHtml, setLiveHtml] = useState(t0.html)
  const [check, setCheck] = useState<ToolVerifyResult | null>(null)
  const [checked, setChecked] = useState<string | null>(null) // the html the check ran on
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [runtimeErr, setRuntimeErr] = useState<string | null>(null)

  // the preview follows the code after a short pause, so typing does not restart the tool on every key
  // (a document that fails the safety scan is never run, not even sealed: the preview keeps the last good version)
  const scanFails = useMemo(() => validateCustomInstrumentHtml(code).some((i) => i.severity === 'error'), [code])
  useEffect(() => {
    if (scanFails) return
    const t = window.setTimeout(() => { setLiveHtml(code); setRuntimeErr(null) }, 600)
    return () => window.clearTimeout(t)
  }, [code, scanFails])

  const parsed = useMemo((): { list: unknown[]; error: string | null } => {
    try {
      const v = JSON.parse(examplesText || '[]') as unknown
      return Array.isArray(v) ? { list: v, error: null } : { list: [], error: 'Example configs must be a JSON list like [ {...}, {...} ]' }
    } catch (e) {
      return { list: [], error: `Example configs are not valid JSON: ${e instanceof Error ? e.message : String(e)}` }
    }
  }, [examplesText])
  const problems = useMemo(() => toolDocumentProblems({ html: code, configGuide: guide, exampleConfigs: parsed.list }, grading), [code, guide, parsed.list, grading])
  const blocking = problems.filter((p) => !/^(configGuide|exampleConfigs)/.test(p)) // the contract fields are advice for a hand-written tool, the scan is not
  const contract = problems.filter((p) => /^(configGuide|exampleConfigs)/.test(p))
  const stale = checked !== null && checked !== code

  const runCheck = async (): Promise<void> => {
    setChecking(true)
    setCheck(null)
    try {
      const configs = parsed.list.length ? parsed.list : [{}]
      setCheck(await verifyToolDocument({ html: code, configs, grading }))
      setChecked(code)
    } finally {
      setChecking(false)
    }
  }
  const useTemplate = (id: string): void => {
    const t = TEMPLATES.find((x) => x.id === id)?.make()
    if (!t) return
    setCode(t.html); setLiveHtml(t.html); setGrading(t.grading); setGuide(t.configGuide); setExamplesText(JSON.stringify(t.examples, null, 2)); setCheck(null); setChecked(null)
    if (!title.trim()) setTitle(t.title)
    if (!description.trim()) setDescription(t.description)
  }
  const save = async (): Promise<void> => {
    if (!title.trim() || blocking.length || parsed.error) return
    setBusy(true)
    try {
      const id = tool?.id ?? (`custom:${uniqueId(title, pack.customInstruments.map((c) => c.id.replace(/^custom:/, '')))}` as CustomInstrument['id'])
      const verified = check && checked === code ? { at: new Date().toISOString(), ok: check.ok, notes: [...check.notes, ...check.failures].slice(0, 12) } : undefined
      const changed = !tool || tool.html !== code
      const next: CustomInstrument = {
        id, title: title.trim(), description: description.trim(), html: code, grading, origin: changed ? 'manual' : tool!.origin,
        ...(tool?.spec ? { spec: tool.spec } : {}), ...(guide.trim() ? { configGuide: guide.trim() } : {}), ...(parsed.list.length ? { exampleConfigs: parsed.list } : {}), ...(verified ? { verified } : {})
      }
      await window.study.saveCustomInstrument(pack.manifest.id, next)
      invalidatePack(pack.manifest.id)
      toast.success(tool ? 'Tool saved' : 'Tool added', title.trim())
      onClose()
    } catch (e) {
      toast.error('Could not save the tool', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const liveTool = { html: liveHtml, title: title || 'Tool', grading, exampleConfigs: parsed.list }

  return (
    <div className="ct-section" aria-label={tool ? `Edit ${tool.title}` : 'New tool'}>
      <div className="u-row" style={{ justifyContent: 'space-between' }}>
        <h3>{tool ? `Edit "${tool.title}"` : 'New tool'}</h3>
        <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={onClose}>Close without saving</Button>
      </div>
      <p className="t-small t-muted" style={{ margin: 0 }}>A tool is one HTML page that runs sealed: no internet, no files. The tool SDK is added for you: use <code>tool.onInit</code>, <code>tool.submit</code>, <code>tool.saveState</code> and the theme variables. See docs/CUSTOM-TOOLS.md.</p>
      <div className="in-ed-grid">
        <Field label="Name">{(id) => <Input id={id} value={title} maxLength={60} placeholder="e.g. Clock-reading drill" onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label="How is it checked?">{(id) => <Select id={id} value={grading} onChange={(e) => setGrading(e.target.value as CustomInstrument['grading'])} options={GRADINGS} />}</Field>
        {!tool && <Field label="Start from">{(id) => <Select id={id} value="" onChange={(e) => e.target.value && useTemplate(e.target.value)} options={[{ value: '', label: 'Choose a starting point…' }, ...TEMPLATES.map((t) => ({ value: t.id, label: t.label }))]} />}</Field>}
      </div>
      <Field label="What it is for" optional>{(id) => <Input id={id} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
      <div className="ct-editor">
        <div className="u-stack">
          <div className="t-label">HTML document <span className="t-muted t-xs">{fmtKb(code)} of {CUSTOM_INSTRUMENT_MAX_BYTES / 1024} KB</span></div>
          <div className="ct-cm" role="group" aria-label="Tool source code">
            <CodeMirror value={code} onChange={setCode} extensions={[htmlLang()]} theme={dark ? 'dark' : 'light'} minHeight="320px" basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: false }} />
          </div>
        </div>
        <div className="u-stack">
          <div className="t-label">Live preview {runtimeErr ? <Badge tone="danger">error</Badge> : scanFails ? <Badge tone="warn">paused: fix the problems below</Badge> : null}</div>
          <ToolPreview tool={liveTool} onError={setRuntimeErr} />
        </div>
      </div>
      <div className="in-ed-grid">
        <Field label="Config fields" hint="Plain language: each field the tool reads from an item's config, with its type and an example. Practice items are checked against it." error={contract.find((c) => c.startsWith('configGuide'))}>
          {(id) => <Textarea id={id} rows={3} value={guide} onChange={(e) => setGuide(e.target.value)} />}
        </Field>
        <Field label="Example configs (JSON list)" hint="The preview and the live check run the tool with each." error={parsed.error ?? contract.find((c) => c.startsWith('exampleConfigs'))}>
          {(id) => <Textarea id={id} mono rows={3} spellCheck={false} value={examplesText} invalid={!!parsed.error} onChange={(e) => setExamplesText(e.target.value)} />}
        </Field>
      </div>
      <div className="u-stack" aria-live="polite">
        {blocking.length === 0 ? <p className="t-small" style={{ margin: 0, color: 'var(--ok)' }}>The document passes the safety scan and has what the SDK needs.</p> : (
          <ul className="in-ed-issues" aria-label="Problems with the document">{blocking.map((p, i) => <li key={i} className="is-error">{p}</li>)}</ul>
        )}
        <div className="u-row">
          <Button icon={<ShieldCheck size={14} />} loading={checking} disabled={blocking.length > 0 || !!parsed.error} onClick={() => void runCheck()}>Run the live check</Button>
          {check && !stale && <Badge tone={check.ok ? 'ok' : 'danger'}>{check.ok ? 'Live check passed' : 'Live check failed'}</Badge>}
          {stale && <Badge tone="warn">Changed since the check</Badge>}
        </div>
        {check && !stale && (
          <div className={`ct-status is-${check.ok ? 'verified' : 'failed'}`}>
            <ShieldCheck size={18} />
            <div><strong>{check.ok ? 'It started, drew itself and raised no errors' : 'The live check found problems'}</strong>
              <ul>{[...check.failures, ...check.notes].slice(0, 8).map((n, i) => <li key={i}>{n}</li>)}</ul></div>
          </div>
        )}
      </div>
      <div className="ct-actions">
        <Button variant="primary" loading={busy} disabled={!title.trim() || blocking.length > 0 || !!parsed.error} onClick={() => void save()}>{tool ? 'Save the tool' : 'Add the tool'}</Button>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <span className="t-xs t-muted">{tool && tool.html !== code ? 'The old version is kept, so you can go back. A tool you edit by hand is shown as hand-written.' : 'Not live-checked tools are saved as unverified and say so.'}</span>
      </div>
    </div>
  )
}

/** Details section: the pack's custom tools. */
export function CustomToolsCard({ pack }: { pack: Pack }): JSX.Element {
  const readOnly = pack.manifest.origin === 'builtin'
  const [editing, setEditing] = useState<'new' | string | null>(null)
  const [details, setDetails] = useState<{ id: string; report: boolean } | null>(null)
  const [trying, setTrying] = useState<string | null>(null)
  const tools = pack.customInstruments
  const used = (id: string): number => pack.items.filter((i) => i.type === 'instrument' && i.instrument === id).length
  const detailTool = tools.find((t) => t.id === details?.id)
  const editTool = editing && editing !== 'new' ? tools.find((t) => t.id === editing) ?? null : null
  return (
    <Card padding="lg">
      <SectionTitle
        title="Custom tools"
        hint="Small interactive tools written for this pack, by Pack Studio or by you. Each runs sealed and can serve many practice items."
        actions={!readOnly ? <div className="u-row"><Button size="sm" icon={<Sparkles size={14} />} onClick={() => navigate(paths.studio(pack.manifest.id))}>Ask Pack Studio for a tool</Button><Button size="sm" icon={<Plus size={14} />} onClick={() => setEditing('new')}>New tool</Button></div> : undefined}
      />
      {tools.length === 0 && editing === null && <p className="t-muted t-small">No custom tools. {readOnly ? '' : 'Describe one to Pack Studio, or write your own with New tool.'}</p>}
      <div className="u-stack">
        {tools.map((t) => {
          const v = verifiedState(t)
          const n = used(t.id)
          return (
            <div key={t.id}>
              <div className="ct-card">
                <div className="ct-card-main">
                  <div className="ct-card-title">{t.title} <ToolBadge tool={t} onClick={() => setDetails({ id: t.id, report: false })} /></div>
                  <div className="ct-card-desc">{t.description}</div>
                  <div className="ct-card-meta">
                    <Badge tone={n ? 'accent' : 'neutral'}>{n} item{n === 1 ? '' : 's'}</Badge>
                    <Badge>{t.grading === 'computed' ? 'Scored by the tool' : t.grading === 'judged' ? 'Judged' : 'Self-rated'}</Badge>
                    <Badge tone={v === 'verified' ? 'ok' : v === 'failed' ? 'danger' : 'warn'}>{v === 'verified' ? 'Checked' : v === 'failed' ? 'Check failed' : 'Not live-checked'}</Badge>
                    <span className="t-xs t-muted">{fmtKb(t.html)}{t.history?.length ? ` - ${t.history.length} earlier version${t.history.length === 1 ? '' : 's'}` : ''}</span>
                  </div>
                </div>
                <div className="ct-card-actions">
                  <Button size="sm" icon={<Play size={13} />} onClick={() => setTrying(trying === t.id ? null : t.id)}>{trying === t.id ? 'Hide' : 'Try'}</Button>
                  {!readOnly && <Button size="sm" icon={<Pencil size={13} />} onClick={() => setEditing(t.id)}>Edit code</Button>}
                  <Button size="sm" variant="ghost" onClick={() => setDetails({ id: t.id, report: false })}>Details</Button>
                  {!readOnly && <Button size="sm" variant="ghost" onClick={() => setDetails({ id: t.id, report: true })}>Ask for changes</Button>}
                </div>
              </div>
              {trying === t.id && <div style={{ marginTop: 'var(--s-3)' }}><ToolPreview tool={t} /></div>}
            </div>
          )
        })}
        {editing !== null && (editing === 'new' || editTool) && <ToolEditor key={editing} pack={pack} tool={editTool} onClose={() => setEditing(null)} />}
      </div>
      {detailTool && <ToolPanel open onClose={() => setDetails(null)} pack={pack} tool={detailTool} focusReport={details?.report} />}
    </Card>
  )
}


import { Bot, Database, FolderOpen, Info, Monitor, Moon, Palette, Sun, Target } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { DbStatus } from '../../../shared/ipc'
import { APP_NAME } from '../../../shared/pack'
import { AiConnect } from '../components/AiConnect'
import { DbConnect } from '../components/DbConnect'
import { errMsg } from '../lib/format'
import { saveSettings, useAiStatus, usePacks, useSettings } from '../lib/study'
import { setThemeMode, type ThemeMode } from '../lib/theme'
import { Button, Card, Field, Input, SegmentedControl, Skeleton, useToast } from '../ui'

function Section(props: { icon: JSX.Element; title: string; desc?: string; children: React.ReactNode }): JSX.Element {
  return (
    <section className="settings-section">
      <div className="settings-section-head">
        <span className="settings-icon">{props.icon}</span>
        <div>
          <h2 className="t-h2">{props.title}</h2>
          {props.desc && <p className="t-muted t-small settings-desc">{props.desc}</p>}
        </div>
      </div>
      <div className="settings-section-body">{props.children}</div>
    </section>
  )
}

export function Settings(): JSX.Element {
  const settings = useSettings()
  const ai = useAiStatus()
  const packs = usePacks()
  const toast = useToast()
  const [db, setDb] = useState<DbStatus | null>(null)
  const [goal, setGoal] = useState('')
  useEffect(() => {
    window.ssg.dbStatus().then(setDb).catch(() => undefined)
  }, [])
  useEffect(() => {
    if (settings.data) setGoal(String(settings.data.dailyGoalMinutes))
  }, [settings.data?.dailyGoalMinutes]) // eslint-disable-line react-hooks/exhaustive-deps

  const s = settings.data
  const saveGoal = async (): Promise<void> => {
    const n = Math.max(5, Math.min(480, Math.round(Number(goal) || 0)))
    if (!s || n === s.dailyGoalMinutes) return setGoal(String(s?.dailyGoalMinutes ?? n))
    try {
      await saveSettings({ dailyGoalMinutes: n })
      setGoal(String(n))
      toast.success('Daily goal saved', `${n} minutes`)
    } catch (e) {
      toast.error('Could not save', errMsg(e))
    }
  }

  return (
    <div className="page settings">
      <h1 className="t-title">Settings</h1>
      <p className="t-muted settings-lead">Everything here is stored on this computer.</p>

      <Section icon={<Bot size={18} />} title="AI engines" desc="Powers grading, the tutor, mock interviews and Pack Studio. Everything else works without one.">
        <AiConnect ai={ai.data} onAi={ai.set} />
      </Section>

      <Section icon={<Palette size={18} />} title="Appearance">
        {s ? (
          <SegmentedControl<ThemeMode>
            ariaLabel="Theme"
            value={s.theme}
            options={[{ value: 'system', label: 'System', icon: <Monitor size={13} /> }, { value: 'light', label: 'Light', icon: <Sun size={13} /> }, { value: 'dark', label: 'Dark', icon: <Moon size={13} /> }]}
            onChange={(m) => {
              setThemeMode(m)
              void saveSettings({ theme: m })
            }}
          />
        ) : <Skeleton width={240} height={34} />}
      </Section>

      <Section icon={<Target size={18} />} title="Daily goal" desc="Minutes of study that fill the bar on your Library. The streak counts any day you study.">
        <div className="u-row">
          <div style={{ width: 140 }}>
            <Field label="Minutes per day">
              {(id) => <Input id={id} type="number" min={5} max={480} step={5} value={goal} onChange={(e) => setGoal(e.target.value)} onBlur={() => void saveGoal()} onKeyDown={(e) => e.key === 'Enter' && void saveGoal()} suffix="min" disabled={!s} />}
            </Field>
          </div>
        </div>
      </Section>

      <Section icon={<FolderOpen size={18} />} title="Your data" desc="Packs, progress, notes and interview history are plain JSON files in this folder. Back it up by copying it.">
        <div className="u-row">
          <Button icon={<FolderOpen size={15} />} onClick={() => void window.study.revealDataFolder().catch((e) => toast.error('Could not open the folder', errMsg(e)))}>Open data folder</Button>
        </div>
      </Section>

      <Section icon={<Database size={18} />} title="SQL sandbox connection" desc="Used by packs with the SQL capability. The built-in practice engine needs no setup; connect your own SQL Server for real T-SQL behaviour.">
        <DbConnect db={db} onDb={setDb} />
      </Section>

      <Section icon={<Info size={18} />} title="About">
        <Card padding="md">
          <dl className="about">
            <div><dt>App</dt><dd>{APP_NAME}</dd></div>
            <div><dt>Packs installed</dt><dd>{packs.data ? packs.data.length : '…'}</dd></div>
            <div><dt>Privacy</dt><dd>Notes and stories stay on this computer and are never included in exported packs.</dd></div>
          </dl>
        </Card>
      </Section>
    </div>
  )
}

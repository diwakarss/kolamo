import { ArrowRight, BookOpenCheck, Bot, Compass, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { APP_NAME } from '../../../shared/pack'
import { navigate, paths } from '../lib/router'
import { saveSettings, usePacks } from '../lib/study'
import { Button, Modal, Stepper } from '../ui'
import { AiConnect } from './AiConnect'
import { useAiStatus } from '../lib/study'

/** The built-in packs that show what tools do. Clicking one opens it. */
const SHOWCASE = [
  { id: 'kolam-first-patterns', title: 'Kolam: first patterns', what: 'Draw on a dot grid and be checked against the pattern' },
  { id: 'python-first-steps', title: 'Python: first steps', what: 'Write and run code, offline, with tests' },
  { id: 'bread-basics', title: 'Bread basics', what: 'Scale a recipe, run timers, keep a photo log' }
]

const STEPS = [
  { id: 'packs', label: 'Packs' },
  { id: 'ai', label: 'AI engine' },
  { id: 'start', label: 'Start' }
]

/** First-run flow: what packs are, optional AI connection, open or create a pack. */
export function Onboarding({ open }: { open: boolean }): JSX.Element | null {
  const [step, setStep] = useState(0)
  const ai = useAiStatus()
  const packs = usePacks()
  const finish = async (to?: string): Promise<void> => {
    await saveSettings({ onboarded: true })
    if (to) navigate(to)
  }
  const first = packs.data?.[0]
  return (
    <Modal
      open={open}
      onClose={() => void finish()}
      locked
      size="lg"
      footer={
        <>
          {step > 0 && <Button variant="ghost" onClick={() => setStep(step - 1)}>Back</Button>}
          <span className="u-spacer" />
          <Button variant="ghost" onClick={() => void finish()}>Skip</Button>
          {step < 2 && <Button variant="primary" icon={<ArrowRight size={15} />} onClick={() => setStep(step + 1)}>{step === 1 ? 'Continue' : 'Next'}</Button>}
        </>
      }
    >
      <div className="onb">
        <Stepper steps={STEPS} current={step} />
        {step === 0 && (
          <div className="onb-body">
            <div className="onb-icon"><BookOpenCheck size={26} /></div>
            <h2 className="onb-h">Welcome to {APP_NAME}</h2>
            <p className="onb-p">Everything you want to learn lives in a <strong>pack</strong>: lessons you read, a reference sheet, and practice questions that are graded. Your progress, your notes and your stories stay on this computer.</p>
            <ul className="onb-list">
              <li><strong>Learn, then do.</strong> Each lesson leads straight into practice, with spaced review bringing back what you forget.</li>
              <li><strong>Explain it aloud.</strong> Open questions, diagnosis exercises and mock interviews test whether you can actually talk about the subject.</li>
              <li><strong>Packs can have their own tools.</strong> A drawing board, a code editor that runs offline, a recipe with timers, a photo practice log, or a small tool an AI writes for the pack. Each is checked in its own way, and every tool runs sealed off from the rest of the app.</li>
              <li><strong>Honest sources.</strong> Every lesson shows where its facts come from, and AI-written ones are marked unverified until you check them.</li>
            </ul>
          </div>
        )}
        {step === 1 && (
          <div className="onb-body">
            <div className="onb-icon"><Bot size={26} /></div>
            <h2 className="onb-h">Connect an AI engine <span className="onb-opt">optional</span></h2>
            <p className="onb-p">Built-in packs, flash cards, multiple choice, sequences and self-checked answers work with no engine. An engine adds answer grading, the tutor, mock interviews and creating new packs from a description.</p>
            <AiConnect ai={ai.data} onAi={ai.set} />
          </div>
        )}
        {step === 2 && (
          <div className="onb-body">
            <div className="onb-icon"><Compass size={26} /></div>
            <h2 className="onb-h">Pick where to start</h2>
            <p className="onb-p">Open a pack from the library, or describe what you want to learn and let Pack Studio draft one. Three small packs show what tools can do:</p>
            <ul className="onb-examples">
              {SHOWCASE.map((x) => (
                <li key={x.id}>
                  <button type="button" onClick={() => void finish(paths.pack(x.id))}><strong>{x.title}</strong><span>{x.what}</span></button>
                </li>
              ))}
            </ul>
            <div className="onb-actions">
              {first && <Button variant="primary" size="lg" onClick={() => void finish(paths.pack(first.manifest.id))}>Open “{first.manifest.title}”</Button>}
              <Button size="lg" icon={<Sparkles size={16} />} onClick={() => void finish(paths.studio())}>Create a pack</Button>
              <Button size="lg" variant="ghost" onClick={() => void finish(paths.library())}>Browse the library</Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

import { Plus, Trash2 } from 'lucide-react'
import type { DiagnoseItem, ExplainItem, InstrumentItem, McqItem, Pack, PackItem, RecallItem, SequenceItem } from '../../../../../shared/pack'
import { Button, Checkbox, Field, IconButton, Input, Select, Textarea } from '../../../ui'
import { ListEditor, RubricEditor, SectionTitle } from './common'
import { InstrumentFields } from './InstrumentFields'
import type { Errors } from './validate'

type Patch<T> = (p: Partial<T>) => void
interface P<T> { item: T; set: Patch<T>; errors: Errors }

const md = (hint = 'Markdown is supported.'): string => hint

export function MdField(props: { label: string; value: string; onChange: (v: string) => void; error?: string; rows?: number; hint?: string; placeholder?: string; mono?: boolean }): JSX.Element {
  return (
    <Field label={props.label} error={props.error} hint={props.hint ?? md()}>
      {(id) => <Textarea id={id} rows={props.rows ?? 4} mono={props.mono} value={props.value} invalid={!!props.error} placeholder={props.placeholder} onChange={(e) => props.onChange(e.target.value)} />}
    </Field>
  )
}

function Recall({ item, set, errors }: P<RecallItem>): JSX.Element {
  return (
    <>
      <MdField label="Question (front of the card)" value={item.promptMd} onChange={(v) => set({ promptMd: v })} error={errors.promptMd} rows={3} />
      <MdField label="Answer (back of the card)" value={item.answerMd} onChange={(v) => set({ answerMd: v })} error={errors.answerMd} rows={4} />
    </>
  )
}

function Mcq({ item, set, errors }: P<McqItem>): JSX.Element {
  const remove = (idx: number): void => set({ choices: item.choices.filter((_, i) => i !== idx), correct: item.correct.filter((i) => i !== idx).map((i) => (i > idx ? i - 1 : i)) })
  const toggle = (idx: number, on: boolean): void => set({ correct: on ? [...new Set([...item.correct, idx])].sort() : item.correct.filter((i) => i !== idx) })
  return (
    <>
      <MdField label="Question" value={item.promptMd} onChange={(v) => set({ promptMd: v })} error={errors.promptMd} rows={3} />
      <div>
        <SectionTitle title="Choices" hint="Tick every choice that is correct. One tick makes it single-answer; more makes it multi-select." />
        {errors.choices && <div className="ui-field-error">{errors.choices}</div>}
        {errors.correct && <div className="ui-field-error">{errors.correct}</div>}
        <div className="ed-list">
          {item.choices.map((c, i) => (
            <div key={i} className="ed-row">
              <Checkbox checked={item.correct.includes(i)} onChange={(v) => toggle(i, v)} aria-label={`Choice ${i + 1} is correct`} />
              <div className="ed-row-main">
                <Input aria-label={`Choice ${i + 1}`} value={c} invalid={!!errors[`choice.${i}`]} placeholder={`Choice ${i + 1}`} onChange={(e) => set({ choices: item.choices.map((x, j) => (j === i ? e.target.value : x)) })} />
                {errors[`choice.${i}`] && <div className="ui-field-error">{errors[`choice.${i}`]}</div>}
              </div>
              <IconButton icon={<Trash2 size={14} />} label="Remove choice" size="sm" onClick={() => remove(i)} />
            </div>
          ))}
          <div><Button size="sm" icon={<Plus size={14} />} onClick={() => set({ choices: [...item.choices, ''] })}>Add choice</Button></div>
        </div>
      </div>
      <MdField label="Explanation" value={item.explainMd} onChange={(v) => set({ explainMd: v })} rows={3} hint="Shown after answering. Say why the right choice is right and the tempting wrong one is not." />
    </>
  )
}

function Explain({ item, set, errors }: P<ExplainItem>): JSX.Element {
  return (
    <>
      <MdField label="Question" value={item.promptMd} onChange={(v) => set({ promptMd: v })} error={errors.promptMd} rows={3} />
      <div>
        <SectionTitle title="Rubric" hint="What a strong answer covers. Weights are relative: a point with weight 2 counts double. AI grading, or the learner's self-check, scores against these." />
        <RubricEditor value={item.rubric} onChange={(v) => set({ rubric: v })} errors={errors} errKey="rubric" addLabel="Add rubric point" pointLabel="Point a strong answer makes" placeholder="e.g. Names the symptom and who is affected" />
      </div>
      <MdField label="Model answer" value={item.modelAnswerMd} onChange={(v) => set({ modelAnswerMd: v })} error={errors.modelAnswerMd} rows={5} hint="Shown after the learner answers. Write it as you would say it." />
      <div>
        <SectionTitle title="Follow-up questions" hint="Probing questions an interviewer would ask next." />
        <ListEditor label="Follow-up" value={item.followUps} onChange={(v) => set({ followUps: v })} addLabel="Add follow-up" placeholder="e.g. What would you check first, and why?" />
      </div>
      <Checkbox checked={item.personal} onChange={(v) => set({ personal: v })} label="Personal question" hint={'The answer depends on the learner\'s own experience ("Tell me about a time..."). Grading looks at structure and specifics, not facts.'} />
    </>
  )
}

function Diagnose({ item, set, errors }: P<DiagnoseItem>): JSX.Element {
  const a = item.artifact
  return (
    <>
      <div>
        <SectionTitle title="What the learner reads" hint="A realistic log, error, ticket, code or config." />
        <div className="ed-fields">
          <Field label="Kind">{(id) => <Select id={id} value={a.kind} onChange={(e) => set({ artifact: { ...a, kind: e.target.value as DiagnoseItem['artifact']['kind'] } })} options={(['log', 'error', 'ticket', 'code', 'config', 'output'] as const).map((k) => ({ value: k, label: k[0].toUpperCase() + k.slice(1) }))} />}</Field>
          <Field label="Language" optional hint="For highlighting, e.g. python, cpp, bash.">{(id) => <Input id={id} value={a.language ?? ''} onChange={(e) => set({ artifact: { ...a, language: e.target.value || undefined } })} />}</Field>
        </div>
        <Field label="Text" error={errors['artifact.text']} className="ed-gap">
          {(id) => <Textarea id={id} mono rows={10} value={a.text} invalid={!!errors['artifact.text']} placeholder="Paste the artifact exactly as the learner should see it" onChange={(e) => set({ artifact: { ...a, text: e.target.value } })} />}
        </Field>
      </div>
      <MdField label="Question" value={item.questionMd} onChange={(v) => set({ questionMd: v })} error={errors.questionMd} rows={2} hint="What the learner is asked, e.g. What is wrong, and what would you do next?" />
      <div>
        <SectionTitle title="Expected findings" hint="What a correct diagnosis identifies, with relative weights." />
        <RubricEditor value={item.expectedFindings} onChange={(v) => set({ expectedFindings: v })} errors={errors} errKey="findings" addLabel="Add finding" pointLabel="Finding" placeholder="e.g. The library is missing from LD_LIBRARY_PATH" />
      </div>
      <div>
        <SectionTitle title="Information to ask for" hint="Further details a good engineer would request from the reporter." />
        <ListEditor label="Ask-for" value={item.askFor} onChange={(v) => set({ askFor: v })} addLabel="Add request" placeholder="e.g. The exact command line and OS version" />
      </div>
      <MdField label="Model answer" value={item.modelAnswerMd} onChange={(v) => set({ modelAnswerMd: v })} error={errors.modelAnswerMd} rows={5} />
    </>
  )
}

function Sequence({ item, set, errors }: P<SequenceItem>): JSX.Element {
  return (
    <>
      <MdField label="What is being ordered" value={item.promptMd} onChange={(v) => set({ promptMd: v })} error={errors.promptMd} rows={2} hint="e.g. Put the steps of building a C++ program in order." />
      <div>
        <SectionTitle title="Steps in the correct order" hint="Write them first to last. The learner sees them shuffled." />
        {errors.steps && <div className="ui-field-error">{errors.steps}</div>}
        <ListEditor label="Step" numbered value={item.steps} onChange={(v) => set({ steps: v })} errors={errors} errKey="step" addLabel="Add step" placeholder="Describe the step" />
      </div>
      <MdField label="Explanation" value={item.explainMd} onChange={(v) => set({ explainMd: v })} rows={3} hint="Shown after answering: why this order." />
    </>
  )
}

/** The type-specific part of the item form. sql items never reach here. */
export function ItemFields({ item, set, errors, pack }: { item: PackItem; set: (p: Partial<PackItem>) => void; errors: Errors; pack: Pack }): JSX.Element | null {
  switch (item.type) {
    case 'instrument': return <InstrumentFields pack={pack} item={item} set={set as Patch<InstrumentItem>} errors={errors} />
    case 'recall': return <Recall item={item} set={set as Patch<RecallItem>} errors={errors} />
    case 'mcq': return <Mcq item={item} set={set as Patch<McqItem>} errors={errors} />
    case 'explain': return <Explain item={item} set={set as Patch<ExplainItem>} errors={errors} />
    case 'diagnose': return <Diagnose item={item} set={set as Patch<DiagnoseItem>} errors={errors} />
    case 'sequence': return <Sequence item={item} set={set as Patch<SequenceItem>} errors={errors} />
    default: return null
  }
}

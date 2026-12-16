// Seeds and guidance for custom tools in Pack Studio: example chips, and a plain note on what a tool can and cannot do.
import { Info } from 'lucide-react'
import type { CustomInstrument } from '../../../../shared/pack'
import '../../instruments/custom/custom.css'

export interface ToolIdea { title: string; spec: string; grading: CustomInstrument['grading'] }

export const TOOL_IDEAS: ToolIdea[] = [
  { title: 'Fretboard note finder', grading: 'computed', spec: 'Show a guitar fretboard with one marked position. The learner picks the note name from twelve buttons. Score 1 for the right note, 0 otherwise. The string and fret come from the item.' },
  { title: 'Clock-reading drill', grading: 'computed', spec: 'Draw an analogue clock showing a time given by the item. The learner types or picks the time it shows. Score 1 when it matches, 0.5 when only the hour is right.' },
  { title: 'Periodic table quiz', grading: 'computed', spec: 'Show a small periodic table with one element highlighted (given by the item). The learner picks its name or symbol from four choices. Score 1 for the right one.' },
  { title: 'Chess opening trainer', grading: 'judged', spec: 'Show a chessboard set up from a list of moves given by the item. The learner clicks the squares for the next move in the opening. The tool reports the moves they chose as text, to be judged against a rubric.' },
  { title: 'Stroke-order viewer', grading: 'self', spec: 'Animate the strokes of a letter or character (stroke paths given by the item) step by step, with play, pause and step buttons. The learner rates how well they could follow it.' },
  { title: 'Interval-training metronome', grading: 'self', spec: 'A metronome whose tempo and accents come from the item, with a visual beat and a tap area. The learner practises along and rates how steady they were.' }
]

export function ToolIdeaChips({ onPick }: { onPick(idea: ToolIdea): void }): JSX.Element {
  return (
    <div>
      <div className="st-label" id="tool-ideas">Ideas to start from</div>
      <div className="ct-chips" role="group" aria-labelledby="tool-ideas">
        {TOOL_IDEAS.map((i) => <button key={i.title} type="button" className="ct-chip" onClick={() => onPick(i)} title={i.spec}>{i.title}</button>)}
      </div>
    </div>
  )
}

export function ToolLimitsNote(): JSX.Element {
  return (
    <div className="ct-banner is-soft" role="note">
      <Info size={16} />
      <div className="ct-banner-main">
        <div><strong>What a custom tool can and cannot do.</strong> Pack Studio writes one small interactive page for this pack (a drill, a viewer, a sorting task, a simple simulation). It is checked by the app before you see it, runs sealed, and one tool serves many practice items with different settings.</div>
        <div className="t-muted">It cannot use the internet, load pictures or fonts from the web, read your files or notes, or remember anything outside its own saved progress. Drawing, code and recipes already have their own built-in tools: use those first.</div>
      </div>
    </div>
  )
}

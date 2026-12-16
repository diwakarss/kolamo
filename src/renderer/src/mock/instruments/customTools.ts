// Browser-preview pack for custom tools: the three hand-written reference tools (test/fixtures/tools) used by items and by a
// lesson embed, one of them with a previous version so the trust panel shows its history.
import type { InstrumentItem, Pack, PackItem } from '../../../../shared/pack'
import { REFERENCE_TOOLS } from '../../../../shared/referenceTools'

const NOW = '2026-12-16T09:00:00.000Z'
const F = REFERENCE_TOOLS.fretboard
const S = REFERENCE_TOOLS.sort
const R = REFERENCE_TOOLS.ratio

const frets: [number, number][] = [[3, 5], [1, 3], [6, 7], [2, 0], [4, 2], [5, 9]]
const fretItems: InstrumentItem[] = frets.map(([string, fret], i) => ({
  id: `fret-${i + 1}`, type: 'instrument', instrument: F.id, title: `Name the note: string ${string}, fret ${fret}`, moduleId: 'notes', lessonId: 'notes-on-the-neck', difficulty: i < 3 ? 'basic' : 'intermediate', tags: ['fretboard'],
  promptMd: `Look at the marked position on the fretboard and name the note.`, config: { string, fret },
  explainMd: 'Count semitones up from the open string: each fret raises the pitch by one semitone.'
}))

const items: PackItem[] = [
  ...fretItems,
  {
    id: 'sort-1', type: 'instrument', instrument: S.id, title: 'Sort the strings and the notes', moduleId: 'notes', lessonId: 'notes-on-the-neck', difficulty: 'basic', tags: ['strings'],
    promptMd: 'Sort the open strings into the ones tuned to a natural note you already know and the ones you have to look up.',
    config: { prompt: 'Which open strings are E and which are not?', categories: ['E strings', 'Other strings'], cards: ['6th string', '1st string', '5th string', '3rd string'] },
    rubric: [{ point: 'Both E strings (1st and 6th) are in "E strings"', weight: 2 }, { point: 'The other strings are in "Other strings"', weight: 1 }],
    modelAnswerMd: 'The 1st and 6th strings are both E, two octaves apart. The 5th (A) and 3rd (G) are the others.'
  },
  {
    id: 'ratio-1', type: 'instrument', instrument: R.id, title: 'Explore the octave ratio', moduleId: 'notes', difficulty: 'intermediate', tags: ['ratio'],
    promptMd: 'Explore how a ratio keeps its shape as you scale it. An octave is a 2:1 ratio of frequencies.',
    config: { a: 2, b: 1, nameA: 'octave frequency', nameB: 'base frequency', caption: 'Double the frequency, go up one octave.' }
  }
]

// The fretboard tool has an earlier version, to show history and revert in the trust panel.
const fretboardWithHistory = {
  ...F,
  verified: { at: '2026-12-10T10:00:00.000Z', ok: true, notes: ['Loaded with 3 configs; no errors; rendered; selfTest passed', 'config 1: ready in 41 ms', 'config 1: rendered 318 px high at 360 px'] },
  history: [{ at: '2026-12-08T10:00:00.000Z', note: 'Changed: the buttons were too small on a phone', title: F.title, description: F.description, html: F.html.replace('min-height: 36px', ''), grading: F.grading, configGuide: F.configGuide, exampleConfigs: F.exampleConfigs }]
}

export const CUSTOM_TOOLS_MOCK_PACK: Pack = {
  manifest: {
    schema: 1, id: 'guitar-notes', title: 'Guitar notes on the neck', subtitle: 'Custom tools: a fretboard drill, a sorting task, a ratio explorable',
    description: 'A small pack that shows custom tools: three tools written for this pack, each reused by several practice items with different configs.',
    goal: 'skill', origin: 'generated', capabilities: [], accent: '#0d9488', icon: 'Music', createdAt: NOW, updatedAt: NOW, version: 1,
    instruments: [
      { id: F.id, purpose: 'Name the note at a marked fretboard position, scored by a fixed rule.' },
      { id: S.id, purpose: 'Sort cards into groups; the arrangement is judged against a rubric.' },
      { id: R.id, purpose: 'Explore how a ratio keeps its shape when you scale it.' }
    ],
    modules: [{ id: 'notes', title: 'Notes on the neck', summary: 'Find any note by counting semitones.', order: 1 }]
  },
  lessons: [{
    id: 'notes-on-the-neck', moduleId: 'notes', order: 1, title: 'Notes on the neck', minutes: 6, difficulty: 'basic', verified: false,
    bodyMd: 'Each fret raises the pitch of a string by one semitone, and there are twelve semitones in an octave, so the pattern repeats at the twelfth fret.\n\nTry the ratio explorer below: doubling a frequency is exactly one octave.\n\n```instrument\n{ "instrument": "custom:ratio-explorer", "config": { "a": 2, "b": 1, "nameA": "octave", "nameB": "base", "caption": "Slide to see that the ratio of an octave stays 2 : 1." }, "caption": "An octave is always a 2 : 1 ratio of frequencies." }\n```\n\nWith the open strings tuned E A D G B E, count up from the nearest open string.',
    keyPoints: ['One fret is one semitone', 'Twelve semitones make an octave', 'Count from the open string'], sources: []
  }],
  items,
  cheatsheet: [],
  customInstruments: [{ ...fretboardWithHistory, origin: 'generated' }, { ...S, origin: 'generated', verified: { at: '2026-12-10T10:00:00.000Z', ok: true, notes: ['Loaded with 2 configs; no errors; rendered; ran in a sealed frame'] } }, { ...R, origin: 'manual' }]
}

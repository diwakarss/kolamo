// TESTING ONLY. Enabled by the environment variable STUDY_FAKE_LLM=1 (see engine/registry.ts). Returns deterministic,
// schema-valid JSON for every prompt the app sends, so the whole app can be driven headlessly without an AI engine.
// It never runs in normal use: nothing sets the variable.

import { fakeCustomItem, fakeToolReply, isToolPrompt } from '../studio/fakeTool'

export const fakeLlmEnabled = (): boolean => process.env['STUDY_FAKE_LLM'] === '1'

const BODY = '## Overview\n' + 'This lesson explains the mechanism step by step, with a small worked example. '.repeat(30)
let n = 0

/**
 * Fake instrument items for generation tests. One entry per native instrument: a valid config (and rubric for judged ones).
 * An instrument builder adds its line here so Pack Studio can be driven end to end without an engine.
 */
export const FAKE_INSTRUMENT_ITEMS: Record<string, (n: number) => { config: unknown; rubric?: { point: string; weight: number }[]; modelAnswerMd?: string }> = {
  numeric: (n) => ({ config: { answer: 10 * n, tolerance: { abs: 0.5 }, unit: 'g', workedSolutionMd: `${n} x 10 = ${10 * n}.` } }),
  code: (n) => ({
    config: {
      language: 'python',
      starter: 'def double(x):\n    # return x times two\n    pass\n',
      solution: 'def double(x):\n    return x * 2\n',
      entry: 'double',
      tests: [
        { name: 'small number', args: [n], expected: 2 * n },
        { name: 'zero', args: [0], expected: 0 },
        { name: 'negative number', args: [-3], expected: -6, hidden: true }
      ]
    },
    modelAnswerMd: 'Multiply the argument by two and return it.'
  }),
  canvas: () => ({ config: { grid: { kind: 'square', rows: [3, 3, 3] }, task: 'trace', snap: 'dots', reference: [{ points: [[1, 0], [2, 1], [1, 2], [0, 1]], closed: true }], symmetry: 'rot-4' } }),
  procedure: (n) => ({
    config: {
      title: `Fake recipe ${n}`,
      yield: { amount: 4, unit: 'rolls' },
      scalable: true,
      ingredients: [{ name: 'Flour', qty: 200, unit: 'g', base: true }, { name: 'Water', qty: 140, unit: 'g' }, { name: 'Salt', qty: 4, unit: 'g' }],
      steps: [{ text: 'Mix the flour, water and salt.', checkpoint: 'No dry flour is left.' }, { text: 'Rest the dough.', timerSeconds: 600, passive: true }, { text: 'Shape and bake.' }]
    },
    rubric: [{ point: 'The result is evenly cooked', weight: 1 }, { point: 'The shape is even', weight: 1 }]
  }),
  'practice-log': () => ({
    config: { photo: 'required', guidanceMd: 'Photograph the result in daylight and add one line about what you would change.' },
    rubric: [{ point: 'The result is evenly coloured', weight: 2 }, { point: 'The note names one change for next time', weight: 1 }],
    modelAnswerMd: 'An even colour and a specific next step.'
  })
}

function item(type: string, lessonId?: string): Record<string, unknown> {
  const title = `Fake ${type} item ${++n}`
  const base = { type, title, difficulty: 'intermediate', tags: ['fake'], ...(lessonId ? { lessonId } : {}) }
  switch (type) {
    case 'recall': return { ...base, promptMd: `Question for ${title}?`, answerMd: 'The answer.' }
    case 'mcq': return { ...base, promptMd: `Pick the right one for ${title}.`, choices: ['wrong', 'right', 'wrong too', 'also wrong'], correct: [1], explainMd: 'Because the second choice is right.' }
    case 'explain': return { ...base, promptMd: `Explain ${title} in your own words.`, rubric: [{ point: 'States the mechanism', weight: 2 }, { point: 'Gives an example', weight: 1 }], modelAnswerMd: 'A model answer.', followUps: ['Why?'], personal: false }
    case 'diagnose': return { ...base, artifact: { kind: 'log', text: '2026-01-01 ERROR service stopped: out of memory' }, questionMd: 'What is wrong?', expectedFindings: [{ point: 'Out of memory', weight: 1 }], askFor: ['Memory limits'], modelAnswerMd: 'The service ran out of memory.' }
    default: return { ...base, promptMd: `Put ${title} in order.`, steps: ['First', 'Second', 'Third', 'Fourth'], explainMd: 'This is the natural order.' }
  }
}

export function fakeComplete(system: string, user: string): string {
  const u = user
  if (u.includes('Return exactly this JSON')) {
    const k = Number(u.match(/exactly (\d+) entries/)?.[1] ?? 1)
    return JSON.stringify({
      points: Array.from({ length: k }, (_, i) => ({ point: `p${i}`, verdict: i === 0 ? 'covered' : 'partial', note: 'Fake grader note.' })),
      feedback: 'Fake feedback. You covered the main idea.\n\nWhat a stronger answer adds\n- A concrete example',
      followUp: 'What would you check next?'
    })
  }
  if (system.includes('follow-up question')) return JSON.stringify({ score: 0.8, feedback: 'Fake follow-up feedback.' })
  if (system.includes('interview debriefs')) return 'A **fake** debrief. Drill the gaps and try again.'
  if (u.includes('Draft the OUTLINE')) {
    const topic = u.match(/^Topic: (.+)/m)?.[1]?.trim() || 'Fake topic'
    // [fake:native2] in the topic plans TWO native instruments (numeric and canvas); combined with [fake:tool] the outline has three tools
    const two = /\[fake:native2\]/.test(topic)
    const tools = /^- numeric: /m.test(u) || two
    // a topic with [fake:tool] (or [fake:tool-scan-fail], [fake:tool-always-fail] ...) plans one custom tool, see studio/fakeTool.ts
    const toolMark = /\[fake:tool(?:-([a-z-]+))?\]/.exec(topic)
    // [fake:tabs] plans its own tabs: Learn renamed "Method", Practise and a "Recipes" page; no interview, no reference
    const tabs = /\[fake:tabs\]/.test(topic) ? [{ id: 'learn', label: 'Method' }, { id: 'practise' }, { id: 'page', label: 'Recipes', summary: 'The recipes the pack uses, with amounts and steps.' }] : null
    const custom = toolMark ? [{ id: 'fretboard', title: 'Fretboard note finder', spec: `Show a marked position on a guitar fretboard; the learner names the note.${toolMark[1] ? ` [fake:${toolMark[1]}]` : ''}`, grading: 'computed' }] : []
    return JSON.stringify({
      ...(tools || custom.length ? { instruments: tools ? [{ id: 'numeric', purpose: 'Check the arithmetic in the exercises.' }, ...(two ? [{ id: 'canvas', purpose: 'Draw the shape the exercise describes.' }] : [])] : [], customSpecs: custom } : {}),
      ...(tabs ? { tabs } : {}),
      title: topic.replace(/\s*\[fake:[a-z-]+\]/g, '').slice(0, 48), subtitle: 'Drafted by the fake engine', description: 'A small pack for testing.', icon: 'BookOpen', accent: '#7c3aed',
      modules: [
        { id: 'basics', title: 'Basics', summary: 'The first ideas.', lessons: [{ title: 'First idea', summary: 'x', minutes: 5 }, { title: 'Second idea', summary: 'y', minutes: 5 }], itemPlan: { recall: 2, mcq: 1, explain: 1 } },
        { id: 'practice', title: 'Practice', summary: 'Using it.', lessons: [{ title: 'Using it', summary: 'z', minutes: 5 }], itemPlan: { diagnose: 1, sequence: 1, explain: 1, ...(tools ? { 'instrument:numeric': 2 } : {}), ...(two ? { 'instrument:canvas': 1 } : {}), ...(custom.length ? { 'instrument:custom:fretboard': 3 } : {}) } }
      ]
    })
  }
  if (u.includes('Add ONE new module')) return JSON.stringify({ module: { id: 'extra', title: 'Extra module', summary: 'More.', lessons: [{ title: 'Extra lesson', summary: 'e', minutes: 5 }], itemPlan: { recall: 2, mcq: 1 } } })
  if (/Write \d+ lessons? for one module/.test(u) || u.includes('Rewrite ONE existing lesson')) {
    const titles = [...u.matchAll(/^\d+\. "(.+?)" - /gm)].map((m) => m[1])
    return JSON.stringify({ lessons: (titles.length ? titles : ['Rewritten lesson']).map((t) => ({ title: t, minutes: 5, difficulty: 'basic', bodyMd: BODY, keyPoints: ['Point one', 'Point two', 'Point three'], sources: [] })) })
  }
  if (isToolPrompt(u)) return fakeToolReply(u) // custom tools: src/main/studio/fakeTool.ts
  const gen = /Write exactly (\d+) practice items that use the instrument "([^"]+)"/.exec(u)
  if (gen) {
    const make = FAKE_INSTRUMENT_ITEMS[gen[2]]
    const lessonIds = [...u.matchAll(/^- ([a-z0-9-]+): .+ :: /gm)].map((m) => m[1])
    const items = Array.from({ length: Number(gen[1]) }, (_, i) => {
      const f = make ? make(++n) : gen[2].startsWith('custom:') ? fakeCustomItem(u, ++n) : { config: {} }
      return { type: 'instrument', instrument: gen[2], title: `Fake ${gen[2]} item ${n}`, difficulty: 'intermediate', tags: ['fake'], promptMd: `Do the ${gen[2]} task number ${n}.`, ...(lessonIds.length ? { lessonId: lessonIds[i % lessonIds.length] } : {}), ...f }
    })
    return JSON.stringify({ items })
  }
  if (/practice items for one module/.test(u)) {
    const counts = [...(u.match(/COUNTS: (.+)/)?.[1] ?? '').matchAll(/(\w+): (\d+)/g)]
    const lessonIds = [...u.matchAll(/^- ([a-z0-9-]+): .+ :: /gm)].map((m) => m[1])
    const items: Record<string, unknown>[] = []
    for (const [, type, c] of counts) for (let i = 0; i < Number(c); i++) items.push(item(type, lessonIds[i % Math.max(1, lessonIds.length)]))
    return JSON.stringify({ items })
  }
  if (u.includes('Write the page "')) {
    return JSON.stringify({ bodyMd: `## Amounts\n\n| Item | Amount |\n| --- | --- |\n| Flour | 500 g |\n| Water | 350 g |\n\n## Steps\n\n1. Mix the flour and water until no dry flour is left.\n2. Rest the dough for 30 minutes, covered.\n3. Shape, prove and bake until the crust is deep brown.\n\nKeep notes of what you change each time.` })
  }
  if (u.includes('quick-reference')) return JSON.stringify({ entries: [{ section: 'Terms', term: `Term ${++n}`, meaningMd: 'A fake definition.' }] })
  return 'This is the fake tutor. Re-read the lesson, then try the exercise again.'
}

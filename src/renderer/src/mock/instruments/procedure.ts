// Browser-preview pack for the procedure instrument: a recipe with a scaler and short timers, a lesson that embeds the
// recipe, and a practice-log item so the result screen can offer to log a photo.
import type { Pack, PackItem } from '../../../../shared/pack'

const NOW = '2026-12-16T09:00:00.000Z'

const FLATBREAD = {
  title: 'Yoghurt flatbreads',
  yield: { amount: 4, unit: 'flatbreads' },
  scalable: true,
  ingredients: [
    { name: 'Plain flour', qty: 250, unit: 'g', base: true },
    { name: 'Plain yoghurt', qty: 150, unit: 'g', note: 'Full fat gives a softer bread' },
    { name: 'Baking powder', qty: 1, unit: 'tsp' },
    { name: 'Salt', qty: 5, unit: 'g' },
    { name: 'Egg', qty: 1, unit: '', note: 'Optional: brushes the top' },
    { name: 'Oil for the pan', qty: 1, unit: 'tbsp' }
  ],
  steps: [
    { text: 'Stir the flour, baking powder and salt together in a large bowl.' },
    { text: 'Add the yoghurt and mix, then knead for a minute until you have a soft dough.', checkpoint: 'The dough is soft and tacky but no longer sticks to your hands. If it does, knead in a spoonful of flour.' },
    { text: 'Cover the bowl and let the dough rest.', timerSeconds: 6, passive: true, checkpoint: 'The dough feels relaxed and springs back slowly when poked. (This preview uses a 6 second timer.)' },
    { text: 'Divide into four balls and roll each into a thin round.', checkpoint: 'About 3 mm thick, with no holes.' },
    { text: 'Cook each round in a hot, dry pan, turning once. Take care: the pan is hot.', timerSeconds: 90, checkpoint: 'Bubbles puff up and the underside has brown spots. Press gently: it should spring back.' }
  ]
}

const items: PackItem[] = [
  {
    id: 'make-flatbreads', type: 'instrument', instrument: 'procedure', title: 'Make the flatbreads', moduleId: 'cook', lessonId: 'recipe', difficulty: 'basic', tags: ['cooking'],
    promptMd: 'Make four flatbreads. Scale the recipe if you are cooking for more people, tick off each step as you go, and note anything you would change.',
    config: FLATBREAD,
    rubric: [{ point: 'The flatbreads are cooked through, with brown spots and no raw dough', weight: 2 }, { point: 'They are thin and roughly round', weight: 1 }],
    modelAnswerMd: 'Thin, evenly puffed flatbreads with brown spots on both sides and a soft, cooked-through crumb.'
  },
  {
    id: 'photo-flatbreads', type: 'instrument', instrument: 'practice-log', title: 'Photograph your flatbreads', moduleId: 'cook', lessonId: 'recipe', difficulty: 'basic', tags: ['cooking'],
    promptMd: 'Photograph your stack of flatbreads in good light, then tear one open and photograph the inside.',
    config: { photo: 'required', guidanceMd: 'One photo of the stack from above and one of a torn flatbread so the inside shows.' },
    rubric: [{ point: 'Brown spots are visible and even, not burnt', weight: 2 }, { point: 'The inside of a torn flatbread looks cooked, with no raw patches', weight: 2 }, { point: 'The note says what you would change next time', weight: 1 }],
    modelAnswerMd: 'Brown spots on both sides, a soft inside with small bubbles, and a note with one specific change.'
  }
]

export const PROCEDURE_MOCK_PACK: Pack = {
  manifest: {
    schema: 1, id: 'flatbread-kitchen', title: 'Flatbread kitchen', subtitle: 'A recipe you cook with a scaler, timers and a photo log',
    description: 'A small pack that shows the procedure instrument: scale a recipe, follow it step by step with timers, and record the result.',
    goal: 'skill', origin: 'manual', capabilities: [],
    instruments: [{ id: 'procedure', purpose: 'Cook the recipe step by step with timers.' }, { id: 'practice-log', purpose: 'Record a photo of what you made.' }],
    accent: '#d97706', icon: 'Leaf', createdAt: NOW, updatedAt: NOW, version: 1,
    modules: [{ id: 'cook', title: 'Cook', summary: 'One recipe, made for real.', order: 1 }]
  },
  lessons: [{
    id: 'recipe', moduleId: 'cook', order: 1, title: 'The recipe', minutes: 4, difficulty: 'basic', verified: true,
    bodyMd: `Yoghurt flatbreads need no yeast: the baking powder and the acid in the yoghurt make the bubbles. Read the recipe, scale it to the number of people, and then cook it in the practice tab.

\`\`\`instrument
{ "instrument": "procedure", "caption": "Try the scaler: nothing here is graded.", "config": ${JSON.stringify(FLATBREAD)} }
\`\`\`

The checkpoints matter more than the clock: pans and stoves differ, so cook until the bread looks done.`,
    keyPoints: ['Scale by weight, not by eye', 'Cook to the checkpoint, not only the clock'], sources: [], 
  }],
  items, cheatsheet: [], customInstruments: []
}

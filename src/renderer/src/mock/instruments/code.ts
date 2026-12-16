// Browser-preview pack for the code instrument: a JavaScript exercise, two Python exercises (function mode and
// program mode) and a lesson with live examples. Code really runs in the preview (workers and Pyodide), offline.
import type { InstrumentItem, Pack, PackItem } from '../../../../shared/pack'

const NOW = '2026-12-16T09:00:00.000Z'

const item = (id: string, title: string, difficulty: InstrumentItem['difficulty'], promptMd: string, config: unknown, explainMd: string): PackItem => ({
  id, type: 'instrument', instrument: 'code', title, moduleId: 'practice', lessonId: 'running-code', difficulty, tags: ['code'], promptMd, config, explainMd
})

export const CODE_MOCK_PACK: Pack = {
  manifest: {
    schema: 1, id: 'code-lab', title: 'Code lab', subtitle: 'Write code, run it, get graded by tests',
    description: 'A small pack that shows the code instrument: Python and JavaScript run on your computer, offline, and your code is graded by tests.',
    goal: 'skill', origin: 'manual', capabilities: [], instruments: [{ id: 'code', purpose: 'Write small functions and programs and check them against tests.' }],
    accent: '#7c3aed', icon: 'Code', createdAt: NOW, updatedAt: NOW, version: 1,
    modules: [{ id: 'practice', title: 'Practice', summary: 'Short exercises in two languages.', order: 1 }]
  },
  lessons: [{
    id: 'running-code', moduleId: 'practice', order: 1, title: 'Running code in the app', minutes: 4, difficulty: 'basic', verified: true,
    bodyMd: `Code exercises run on your computer. Python uses a bundled interpreter (the first run loads it, which takes a few seconds), JavaScript runs in a sandboxed worker. Nothing leaves the app.

## Try it

Change the code and press **Run**:

\`\`\`instrument
{ "instrument": "code", "caption": "A function and a call. Edit the numbers.", "config": { "language": "python", "code": "def square(n):\\n    return n * n\\n\\nprint(square(7))\\nprint([square(i) for i in range(5)])\\n" } }
\`\`\`

JavaScript works the same way:

\`\`\`instrument
{ "instrument": "code", "config": { "language": "javascript", "code": "const words = ['tea', 'coffee', 'water']\\nconsole.log(words.map((w) => w.toUpperCase()))\\n" } }
\`\`\`

## How exercises are graded

Each exercise has visible tests you can run as often as you like and hidden tests that run when you submit. Your score is the share of tests that pass.`,
    keyPoints: ['Run checks the visible tests', 'Submit also runs the hidden tests', 'Output from print or console.log appears in the console'], sources: [], 
  }],
  items: [
    item('js-clamp', 'Clamp a number', 'basic', 'Write `clamp(n, low, high)` that returns `n` limited to the range from `low` to `high`. For example `clamp(15, 0, 10)` is `10`.', {
      language: 'javascript', entry: 'clamp',
      starter: 'function clamp(n, low, high) {\n  // return n, but never below low or above high\n}\n',
      solution: 'function clamp(n, low, high) {\n  return Math.min(high, Math.max(low, n))\n}\n',
      tests: [
        { name: 'inside the range', args: [5, 0, 10], expected: 5 },
        { name: 'above the range', args: [15, 0, 10], expected: 10 },
        { name: 'below the range', args: [-3, 0, 10], expected: 0 },
        { name: 'on the edge', args: [10, 0, 10], expected: 10, hidden: true }
      ]
    }, 'Take the larger of `n` and `low`, then the smaller of that and `high`.'),
    item('py-vowels', 'Count the vowels', 'basic', 'Write `count_vowels(text)` that returns how many of the letters `a e i o u` (upper or lower case) are in `text`.', {
      language: 'python', entry: 'count_vowels',
      starter: 'def count_vowels(text):\n    # count a, e, i, o, u in any case\n    pass\n',
      solution: 'def count_vowels(text):\n    return sum(1 for ch in text.lower() if ch in "aeiou")\n',
      tests: [
        { name: 'one word', args: ['banana'], expected: 3 },
        { name: 'mixed case', args: ['Education'], expected: 5 },
        { name: 'no vowels', args: ['rhythm'], expected: 0 },
        { name: 'empty text', args: [''], expected: 0, hidden: true }
      ]
    }, 'Lower-case the text once, then count the characters that are in `"aeiou"`.'),
    item('py-greeting', 'Greet by name (program)', 'basic', 'Read a name from input and print `Hello, <name>!`.', {
      language: 'python',
      starter: 'name = input()\n# print the greeting\n',
      solution: 'name = input()\nprint(f"Hello, {name}!")\n',
      tests: [
        { name: 'one name', stdin: 'Asha\n', expected: 'Hello, Asha!' },
        { name: 'two words', stdin: 'Mary Ann\n', expected: 'Hello, Mary Ann!', hidden: true }
      ]
    }, '`input()` reads one line without the newline; an f-string puts it into the greeting.')
  ],
  cheatsheet: [],
  customInstruments: []
}

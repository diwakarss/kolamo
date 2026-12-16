// Text of the "Kolam: first patterns" pack: lessons, vocabulary items, reference sheet. The stroke data lives in
// build-kolam-pack.mjs (designs), which also verifies it. `{{play:<design-id>}}` in a lesson becomes a playback block.
//
// Accuracy rule for this file: statements about kolam itself are limited to what the cited pages say (read on 2026-12-16):
//   Wikipedia "Kolam" and Wikipedia "Rangoli". Everything else is the pack's own method for dot-grid geometry and says so.

export const SOURCES = {
  kolam: { title: 'Kolam (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Kolam', reachable: true, checkedAt: '2026-12-16T00:00:00.000Z' },
  rangoli: { title: 'Rangoli (Wikipedia)', url: 'https://en.wikipedia.org/wiki/Rangoli', reachable: true, checkedAt: '2026-12-16T00:00:00.000Z' }
}

export const MODULES = [
  { id: 'dots-and-lines', title: 'Dots and lines', summary: 'The dot grid, how rows are counted, and patterns made only of straight lines joining dots.', order: 1 },
  { id: 'loops-around-dots', title: 'Loops around dots', summary: 'Closed lines that go around one dot or many dots, and how the app checks that every dot is enclosed.', order: 2 },
  { id: 'symmetry', title: 'Symmetry', summary: 'Mirror and turn symmetry on a grid, how the app measures it, and how to add real patterns to this pack.', order: 3 }
]

export const LESSONS = [
  {
    id: 'start-here',
    moduleId: 'dots-and-lines',
    title: 'Start here: a small starter pack',
    minutes: 5,
    difficulty: 'basic',
    sources: ['kolam', 'rangoli'],
    keyPoints: [
      'This is a starter pack of simple geometric patterns on dot grids, not a course in traditional kolam.',
      'Wikipedia describes kolam as line drawings of straight lines, curves and loops around a grid of dots; the dot is called a pulli.',
      'Traditional designs should be added by someone who knows them, using the pack editor to draw them once.',
      'You will practise three skills: joining dots, going around dots, and keeping a pattern symmetric.'
    ],
    bodyMd: `**Please read this first.** This is a *starter pack*. Its patterns are simple geometric designs that the app's authors could define exactly and check by program. It is not written by a kolam practitioner, it does not teach the tradition, and none of the patterns here should be taken as traditional designs. If you know kolam, the best use of this pack is to add real patterns to it: open the pack editor, make a copy of this pack, and use **Draw the reference** to draw a design once. The app turns it into stroke-by-stroke playback and into trace, reproduce and complete exercises.

## What the sources say

The Wikipedia article on kolam describes it as geometric line drawings made of straight lines, curves and loops around a grid of dots, and it calls a dot a *pulli*. It lists several kinds of pattern. In one, a single stroke runs once around each dot and comes back to where it started; in another, strokes connect the dots. It also says symmetry is emphasised, and the Wikipedia article on rangoli says the Tamil kolam prizes symmetry, complexity and precision. That is all this pack takes from those pages.

## What the pack teaches instead

The exercises use the dot grid as a drawing surface for plain geometry:

1. **Dots and lines.** Count the dots in each row, then join dots with straight lines.
2. **Loops around dots.** Draw closed lines that go around one dot, or around a group of dots.
3. **Symmetry.** Make a pattern look the same after a mirror or a turn, and see how the app measures that.

Here is a first playback. Press **Play** and watch the order the strokes are drawn in.

{{play:diamond-3}}

Every lesson in this pack is marked as not yet verified. The patterns were checked by program for exact positions and symmetry, but nobody who practises kolam has reviewed them.`
  },
  {
    id: 'reading-the-grid',
    moduleId: 'dots-and-lines',
    title: 'Reading a dot grid',
    minutes: 5,
    difficulty: 'basic',
    sources: [],
    keyPoints: [
      'Rows are listed from top to bottom; each number is how many dots that row has.',
      'Rows are centred on the widest row, so 1, 3, 5, 3, 1 makes a diamond of 13 dots.',
      'The first dot is at (0, 0); x grows to the right and y grows downwards.',
      'In the exercises, "snap to dots" means the pen jumps from dot to dot.'
    ],
    bodyMd: `A grid in this app is described by how many dots each row has, from the top row down. A square grid of three rows of three dots is \`3, 3, 3\`. A diamond is \`1, 3, 5, 3, 1\`: one dot at the top, then three, then five in the middle row, then back down. The rows are centred on the widest row, so every dot of the diamond sits on a regular square lattice. Add the row counts to find the number of dots: 1 + 3 + 5 + 3 + 1 is 13.

## Coordinates

The app measures positions in grid units, where one step from a dot to the next dot in its row is 1. The first dot of the first row is (0, 0). The x number grows to the right and the y number grows **downwards**, like a page. In the diamond the top dot is at (2, 0), the middle row runs from (0, 2) to (4, 2) and the bottom dot is at (2, 4). You never type coordinates when you draw; they matter when you write a pattern in the editor, and they are how the app compares your drawing with a reference.

## Where the pen goes

Each exercise says how the pen behaves:

- **Snap to dots**: your line jumps from dot to dot. Drag from one dot to another, or use the keyboard: Tab to the board, arrow keys move a cursor between dots, Enter starts a stroke and adds a point, Escape ends it.
- **Snap to dots and the points between them**: the pen also lands on midpoints, which is how a loop gets half a step away from a dot.
- **Free**: a pen with no snapping, like drawing with a finger or a stylus.

Watch the diamond being drawn on its grid, one line at a time.

{{play:diamond-outline}}`
  },
  {
    id: 'straight-lines',
    moduleId: 'dots-and-lines',
    title: 'Straight lines between dots',
    minutes: 6,
    difficulty: 'basic',
    sources: [],
    keyPoints: [
      'A stroke is one pen-down to pen-up movement; a pattern is a list of strokes in a drawing order.',
      'Square frames, diamonds and crosses use only straight lines between dots.',
      'Drawing order does not change the score, but a good order is easier to remember.',
      'Use "Show next stroke" if you forget what comes next.'
    ],
    bodyMd: `The simplest patterns join dots with straight lines. On a 3 by 3 grid you can already make a square frame, a diamond joining the middle dots of the four sides, and a cross. Put the square and the diamond together and you get an envelope shape.

The app compares your drawing with the reference line by line, so the order and direction of your strokes do not matter, only where the lines end up. A good order still helps you remember a pattern: finish one shape before starting the next, and keep moving in one direction (clockwise or anticlockwise).

## Stroke order

Watch the square frame first, then the envelope. Notice that each side is a separate stroke. In the exercises you can draw a side as one stroke or as several, as long as the lines end up in the right place.

{{play:square-frame}}

{{play:envelope}}

## A habit that helps

Before you draw, say the pattern in words: "square round the outside, then a diamond joining the middle of each side". After you draw, check every dot you meant to touch. If you get stuck during an exercise, the **Show next stroke** button plays the next stroke you have not drawn yet.`
  },
  {
    id: 'nested-shapes',
    moduleId: 'dots-and-lines',
    title: 'Shapes inside shapes',
    minutes: 6,
    difficulty: 'intermediate',
    sources: [],
    keyPoints: [
      'A bigger grid lets you nest one shape inside another.',
      'On a diamond grid, shapes built from diagonal lines go through the dots of the rows above and below.',
      'Zigzags are one stroke that changes direction at dots.',
      'Complete exercises lock part of the drawing; add only the missing strokes.'
    ],
    bodyMd: `With four rows of four dots you can draw a square inside a square: the outer square joins the corner dots and the inner one joins the four dots in the middle. On the diamond grid the outer shape is a diamond made of eight diagonal lines, and the inner one joins the dots one step in from each point.

## Reading a nested pattern

Look for the outside first, then work inwards. In the diamond below, the outer diamond passes through eight dots: the top, the bottom, the two ends of the middle row and the four dots between them. The inner diamond passes through the four dots next to the centre dot.

{{play:diamond-outline}}

## Zigzags

A zigzag is a single stroke that turns at dots. On a 4 by 4 grid the zigzag goes from the bottom left up to the second dot of the top row, down to the third dot of the bottom row, and up to the top right. Because it is one continuous stroke you can draw it without lifting the pen.

{{play:zigzag}}

In the **complete** exercises some strokes are already drawn and locked in grey. You add the rest. The score counts the locked strokes and yours together.`
  },
  {
    id: 'going-around-a-dot',
    moduleId: 'loops-around-dots',
    title: 'Going around a dot',
    minutes: 6,
    difficulty: 'intermediate',
    sources: ['kolam'],
    keyPoints: [
      'A loop is a closed line; a dot is enclosed when it lies inside a loop.',
      'Wikipedia lists a kind of kolam where a stroke runs around each dot and returns to its start.',
      'In these exercises a loop goes round a dot at half a step from it, through the points between dots.',
      'The app tells you how many dots are not enclosed.'
    ],
    bodyMd: `Until now the lines joined dots. A loop does something different: it goes *around* a dot without touching it. The Wikipedia article on kolam lists a kind of pattern in which a stroke runs once around each dot and returns to its starting point, so the loop idea is a real part of the topic. The loops in this pack are plain closed curves chosen so the app can check them exactly; they are not claimed to be traditional designs.

## One small loop

Take a dot. Mark the four points half a step above, to the right of, below and to the left of it. A smooth closed curve through those four points circles the dot. In the exercises the pen can land on those half-step points: choose "snap to dots and the points between them", tap or drag through the four points and let the curve smoothing round them off (the curve button in the toolbar). You can also draw freehand.

## Four loops on a 2 by 2 grid

Four dots, four loops. Neighbouring loops touch at the point halfway between their dots.

{{play:four-loops}}

## How the app checks loops

Besides the score, the app counts which dots lie inside a closed line. If a dot you should have gone around is left outside, the feedback says so ("2 dots are not enclosed"). A line whose two ends meet counts as closed, so a freehand circle that is nearly shut still works.`
  },
  {
    id: 'one-loop-many-dots',
    moduleId: 'loops-around-dots',
    title: 'One loop around many dots',
    minutes: 5,
    difficulty: 'intermediate',
    sources: [],
    keyPoints: [
      'A single closed line can enclose a whole group of dots.',
      'Keep the loop about half a step outside the outermost dots.',
      'Round shapes need more points than straight ones: four points make a diamond-like ring, eight an even circle.',
      'A freehand loop is judged by how close your line stays to the pattern, so a small wobble does not matter.'
    ],
    bodyMd: `A loop can go around several dots at once. Around three dots in a row it is a pill shape; around a plus shape of five dots it is a rounded diamond; around a 3 by 3 block it is a rounded square.

## Choosing points for a ring

Imagine the group of dots and put points half a step outside it. For the five dots of the plus the four extreme points are above the top dot, right of the right dot, below the bottom dot and left of the left dot. A smooth closed curve through them is a ring that encloses all five. For a block of nine dots, four points would cut the corners, so use eight: the four sides and the four corners, each half a step out.

{{play:ring-plus}}

{{play:ring-3x3}}

## Measuring yourself

With the pen set to *free* you can draw the ring in one go. The score is forgiving about small wobbles, but the enclosed-dot check is strict: every dot the reference ring goes around must be inside yours. If your ring cuts across a dot, the feedback tells you how many dots were left out.`
  },
  {
    id: 'mirror-and-turn',
    moduleId: 'symmetry',
    title: 'Symmetry: mirror and turn',
    minutes: 7,
    difficulty: 'intermediate',
    sources: ['kolam', 'rangoli'],
    keyPoints: [
      'A mirror line makes the left side match the right (or the top match the bottom).',
      'A half-turn and a quarter-turn turn the whole drawing about the centre of the grid.',
      'The app measures symmetry by overlapping your drawing with its own mirror image or turned copy.',
      'Symmetry is reported separately from the score.'
    ],
    bodyMd: `Both Wikipedia pages that this pack cites say that symmetry matters in kolam: the kolam article says it emphasises symmetry, and the rangoli article says the Tamil kolam prizes symmetry, complexity and precision. In this pack symmetry is a measurable property of a drawing on a grid.

## Four kinds

- **Mirror left to right**: fold along a vertical line through the centre; the two halves match.
- **Mirror top to bottom**: fold along a horizontal line through the centre.
- **Half-turn**: turn the drawing 180 degrees about the centre and it looks the same.
- **Quarter-turn**: turn it 90 degrees and it looks the same. A square frame, a diamond and a pinwheel all have this.

The centre is the middle of the grid, which is not always a dot: on a 4 by 4 grid it is the middle of the central square.

{{play:tent}}

{{play:pinwheel}}

{{play:hourglass}}

## How the app measures it

It makes the transformed copy of your drawing and overlaps it with the original: 100% means the two match exactly. The symmetry number appears next to your score and in the feedback, and it does not change whether you pass. While you draw, a live symmetry number shows under the board. Some exercises offer a **mirror my strokes** switch that draws the mirror copy as you draw; it is off unless the exercise allows it, because copying the symmetry by hand is usually the point.`
  },
  {
    id: 'add-your-own',
    moduleId: 'symmetry',
    title: 'Draw your own, and add real patterns',
    minutes: 6,
    difficulty: 'intermediate',
    sources: [],
    keyPoints: [
      'The pack editor can turn a drawing into playback and exercises: draw it once, stroke by stroke.',
      'Each pen-down to pen-up becomes a step; steps can be merged, split, reordered and deleted.',
      'The editor tests that the reference scores at least 98% against itself and that an empty drawing fails.',
      'Practise on real ground or paper too: the practice-log exercises ask for a photo.'
    ],
    bodyMd: `This pack deliberately holds only patterns that can be defined and checked exactly. Many real designs are curved, intricate, or follow rules this app does not know. They should be added by someone who knows them, and the editor is built for that: you do not write coordinates, you **draw**.

## Authoring by doing

1. Duplicate this pack, open the editor and add a new item with the **Drawing on a grid** tool.
2. Design the grid: pick a preset, or type the dots in each row (for example 1, 3, 5, 3, 1), or make a square or a diamond with a click.
3. Choose the task (trace, reproduce, complete or free), where the pen snaps and whether there is symmetry.
4. Press **Draw the reference** and draw the pattern in the order you want to teach it. Each pen-down to pen-up becomes one step. With a symmetry set, you can switch on mirroring so the copies join the same step.
5. Use the step list to merge, split, reorder or delete steps. Press **Playback** to see it as a learner will, and **Test this pattern** to check the reference against itself and against an empty drawing.
6. Put the pattern in a lesson with an *instrument* block, which gives learners the stroke-by-stroke playback.

{{play:arch}}

## The real thing

A screen is not a floor. The two practice-log exercises ask you to draw on paper (or any surface you like), take a photo if you want one, and check your work against a short rubric. The AI engine can look at the photo when it supports images; otherwise you mark yourself against the rubric.`
  }
]

export const KNOWLEDGE_ITEMS = [
  {
    id: 'vocab-pulli',
    type: 'recall',
    moduleId: 'dots-and-lines',
    lessonId: 'start-here',
    difficulty: 'basic',
    tags: ['vocabulary'],
    title: 'What is a pulli?',
    promptMd: 'In kolam, what is a *pulli*?',
    answerMd: 'A dot. The Wikipedia article on kolam calls the dots of the grid *pulli*; kolam designs are drawn around or through a grid of them.'
  },
  {
    id: 'vocab-count-dots',
    type: 'mcq',
    moduleId: 'dots-and-lines',
    lessonId: 'reading-the-grid',
    difficulty: 'basic',
    tags: ['grid'],
    title: 'Counting a diamond grid',
    promptMd: 'A grid has rows of 1, 3, 5, 3 and 1 dots. How many dots does it have?',
    choices: ['9', '13', '15', '25'],
    correct: [1],
    explainMd: '1 + 3 + 5 + 3 + 1 = 13.'
  },
  {
    id: 'vocab-coordinates',
    type: 'mcq',
    moduleId: 'dots-and-lines',
    lessonId: 'reading-the-grid',
    difficulty: 'basic',
    tags: ['grid'],
    title: 'Which way is y?',
    promptMd: 'In this app, in which direction does the y coordinate grow?',
    choices: ['Upwards, like a graph', 'Downwards, like a page', 'To the right', 'Clockwise'],
    correct: [1],
    explainMd: 'The first row is at y = 0 and each following row has a larger y, so y grows downwards. x grows to the right.'
  },
  {
    id: 'method-draw-order',
    type: 'sequence',
    moduleId: 'dots-and-lines',
    lessonId: 'straight-lines',
    difficulty: 'basic',
    tags: ['method'],
    title: 'A way to approach a pattern',
    promptMd: 'Put these steps of the method used in this pack in a sensible order.',
    steps: ['Count the dots in each row of the grid', 'Say the pattern in words', 'Draw one shape at a time, in one direction', 'Check that every dot you meant to touch is touched', 'Compare with the reference'],
    explainMd: 'This is the pack\'s own method for dot-grid geometry, not a traditional rule: understand the grid, plan, draw in a steady order, then check.'
  },
  {
    id: 'vocab-loop-kinds',
    type: 'mcq',
    moduleId: 'loops-around-dots',
    lessonId: 'going-around-a-dot',
    difficulty: 'basic',
    tags: ['vocabulary'],
    title: 'A stroke around each dot',
    promptMd: 'According to the Wikipedia article on kolam, which description matches one kind of kolam pattern?',
    choices: ['One stroke runs once around each dot and returns to its starting point', 'Every dot is joined to every other dot', 'Only the corner dots are used', 'The pattern is drawn without any dots'],
    correct: [0],
    explainMd: 'The article lists a pattern type where a stroke runs around each dot and returns to its start. This pack\'s loops are plain geometric examples of the idea, not traditional designs.'
  },
  {
    id: 'vocab-enclosed',
    type: 'recall',
    moduleId: 'loops-around-dots',
    lessonId: 'going-around-a-dot',
    difficulty: 'basic',
    tags: ['method'],
    title: 'When is a dot enclosed?',
    promptMd: 'In this app, when does a loop count as enclosing a dot, and what counts as a closed line?',
    answerMd: 'A dot is enclosed when it lies inside a closed line. A line counts as closed when it is marked closed or when its two ends meet (within about a third of a unit).'
  },
  {
    id: 'vocab-symmetry-kinds',
    type: 'mcq',
    moduleId: 'symmetry',
    lessonId: 'mirror-and-turn',
    difficulty: 'basic',
    tags: ['symmetry'],
    title: 'Which symmetry?',
    promptMd: 'A pattern looks the same after you turn it by 180 degrees about the centre, but not after 90 degrees. Which symmetry does it have?',
    choices: ['Mirror left to right', 'Half-turn', 'Quarter-turn', 'None'],
    correct: [1],
    explainMd: 'Looking the same after 180 degrees is a half-turn symmetry. A quarter-turn symmetry needs it to look the same after 90 degrees too.'
  },
  {
    id: 'vocab-symmetry-score',
    type: 'recall',
    moduleId: 'symmetry',
    lessonId: 'mirror-and-turn',
    difficulty: 'intermediate',
    tags: ['symmetry'],
    title: 'How is symmetry measured?',
    promptMd: 'How does this app measure how symmetric a drawing is, and does it change the pass mark?',
    answerMd: 'It transforms the drawing (mirror or turn about the centre of the grid) and overlaps the copy with the original; 100% means they match. It is reported separately and does not change whether you pass.'
  }
]

export const PRACTICE_LOG_ITEMS = [
  {
    id: 'practice-log-frames',
    moduleId: 'dots-and-lines',
    lessonId: 'straight-lines',
    difficulty: 'basic',
    tags: ['practice'],
    title: 'Draw a 3 by 3 pattern on paper',
    promptMd: 'Away from the screen, make a 3 by 3 grid of dots on paper (or any surface you like) and draw the **envelope**: a square round the outside and a diamond joining the middle dots of the four sides. Write a line or two about how it went and add a photo if you want one.',
    config: {
      photo: 'optional',
      guidanceMd: 'Space the dots evenly, about the same distance apart in the rows and the columns. Draw the square first, then the diamond. If you want a photo, take it from straight above in good light.'
    },
    rubric: [
      { point: 'The dots form an even 3 by 3 grid', weight: 1 },
      { point: 'The outer shape is a square joining the four corner dots', weight: 2 },
      { point: 'The inner diamond joins the middle dot of each side', weight: 2 },
      { point: 'The lines are straight and end on the dots', weight: 1 }
    ],
    modelAnswerMd: 'An even 3 by 3 grid of dots, a square through the four corner dots, and a diamond inside it whose corners are the four dots in the middle of the sides.'
  },
  {
    id: 'practice-log-diamond',
    moduleId: 'symmetry',
    lessonId: 'add-your-own',
    difficulty: 'intermediate',
    tags: ['practice', 'symmetry'],
    title: 'Design a symmetric pattern of your own',
    promptMd: 'Make a diamond of 13 dots on paper (rows of 1, 3, 5, 3 and 1) and design a pattern of your own on it that is symmetric about at least one line or turn. Say in your note which symmetry you chose. A photo is optional.',
    config: {
      photo: 'optional',
      guidanceMd: 'Draw the dots first, in five rows centred on the middle row. Plan the pattern with light pencil, then go over it. Folding the paper along the centre line is a quick way to check a mirror symmetry.'
    },
    rubric: [
      { point: 'The dots are arranged as rows of 1, 3, 5, 3 and 1, evenly spaced', weight: 1 },
      { point: 'The pattern has a clear symmetry (mirror or turn) and the note says which one', weight: 2 },
      { point: 'Every dot is touched by a line or enclosed by a loop', weight: 1 },
      { point: 'The lines are tidy and the two matching parts look alike', weight: 1 }
    ],
    modelAnswerMd: 'A 13-dot diamond with a pattern whose left and right halves (or whose four quarters) match, with each dot either on a line or inside a loop, and a note naming the symmetry.'
  }
]

export const CHEATSHEET = [
  { section: 'Grid', term: 'Pulli', meaningMd: 'A dot of the grid. The Wikipedia article on kolam uses this word for the dots that designs are drawn around or through.' },
  { section: 'Grid', term: 'Row counts', meaningMd: 'A grid is written as the number of dots in each row from the top, for example 3, 3, 3 or 1, 3, 5, 3, 1. Rows are centred on the widest row.', example: '1, 3, 5, 3, 1 = 13 dots' },
  { section: 'Grid', term: 'Coordinates', meaningMd: 'Positions in grid units. The first dot is (0, 0); x grows to the right, y grows downwards.' },
  { section: 'Drawing', term: 'Stroke', meaningMd: 'One pen-down to pen-up movement. A pattern is a list of strokes; the order they are drawn in is its playback.' },
  { section: 'Drawing', term: 'Snap to dots', meaningMd: 'The pen jumps from dot to dot. Keyboard: arrow keys move a cursor, Enter starts a stroke and adds points, Escape ends it.' },
  { section: 'Drawing', term: 'Snap to the points between', meaningMd: 'The pen also lands on midpoints and half steps near the dots, used for loops around dots.' },
  { section: 'Loops', term: 'Enclosed dot', meaningMd: 'A dot that lies inside a closed line. A line whose ends meet counts as closed.' },
  { section: 'Scoring', term: 'Drawing score', meaningMd: 'Two numbers: how much of the pattern you drew, and how much of what you drew is on the pattern (a point counts as on it when it is within a fifth to a quarter of a dot spacing of the other line). The score is the lower of the two. Pass is 90% when you join dots, 80% with midpoints and half steps, and 70% with a free pen, unless the exercise says otherwise.' },
  { section: 'Symmetry', term: 'Mirror and turn', meaningMd: 'Mirror left to right, mirror top to bottom, half-turn (180 degrees) and quarter-turn (90 degrees), all about the centre of the grid.' }
]

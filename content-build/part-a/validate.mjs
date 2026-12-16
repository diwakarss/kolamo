// Validates the part-a pack files against src/shared/pack.ts shapes. No dependencies.
// Usage: node validate.mjs   (exit 1 on problems)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const load = (n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'))
const problems = []
const bad = (where, msg) => problems.push(`${where}: ${msg}`)
const isStr = (v) => typeof v === 'string' && v.trim().length > 0
const isArr = Array.isArray
const words = (s) => (s.match(/\S+/g) || []).length

const DIFF = ['basic', 'intermediate', 'advanced', 'expert']
const modules = load('modules.json'), lessons = load('lessons.json'), items = load('items.json'), cheat = load('cheatsheet.json')

// modules
const modIds = new Set()
modules.forEach((m, i) => {
  const w = `module[${i}]`
  for (const k of ['id', 'title', 'summary']) if (!isStr(m[k])) bad(w, `${k} must be a non-empty string`)
  if (typeof m.order !== 'number') bad(w, 'order must be a number')
  if (modIds.has(m.id)) bad(w, `duplicate id ${m.id}`)
  modIds.add(m.id)
})
if (modules.length !== 5) bad('modules', `expected 5, got ${modules.length}`)

// lessons
const lessonIds = new Map()
const lessonsPerModule = {}
let mermaidLessons = 0
lessons.forEach((l, i) => {
  const w = `lesson ${l.id ?? i}`
  for (const k of ['id', 'moduleId', 'title', 'bodyMd']) if (!isStr(l[k])) bad(w, `${k} must be a non-empty string`)
  if (lessonIds.has(l.id)) bad(w, 'duplicate id'); lessonIds.set(l.id, l.moduleId)
  if (!modIds.has(l.moduleId)) bad(w, `unknown moduleId ${l.moduleId}`)
  lessonsPerModule[l.moduleId] = (lessonsPerModule[l.moduleId] || 0) + 1
  if (typeof l.order !== 'number') bad(w, 'order must be a number')
  if (typeof l.minutes !== 'number' || l.minutes < 1) bad(w, 'minutes must be a positive number')
  if (!DIFF.includes(l.difficulty)) bad(w, `bad difficulty ${l.difficulty}`)
  if (l.verified !== false) bad(w, 'verified must be false')
  if (!isArr(l.keyPoints) || l.keyPoints.length < 3 || l.keyPoints.length > 6 || !l.keyPoints.every(isStr)) bad(w, 'keyPoints must be 3-6 strings')
  if (!isArr(l.sources) || l.sources.length < 1 || l.sources.length > 4) bad(w, 'sources must have 1-4 entries')
  else l.sources.forEach((s, j) => {
    if (!isStr(s.title)) bad(w, `sources[${j}].title missing`)
    if (!isStr(s.url) || !/^https?:\/\/\S+$/.test(s.url)) bad(w, `sources[${j}].url must be http(s)`)
    if (typeof s.reachable !== 'boolean' && s.reachable !== null) bad(w, `sources[${j}].reachable must be boolean|null`)
    if (s.checkedAt !== undefined && !isStr(s.checkedAt)) bad(w, `sources[${j}].checkedAt must be string`)
  })
  if (isStr(l.bodyMd)) {
    const wc = words(l.bodyMd)
    if (wc < 350 || wc > 650) bad(w, `body word count ${wc} outside 350-650`)
    // fenced blocks must be balanced
    const fences = l.bodyMd.split('\n').filter((ln) => /^\s*```/.test(ln))
    if (fences.length % 2 !== 0) bad(w, `unbalanced code fences (${fences.length})`)
    let open = null, mer = 0
    for (const ln of l.bodyMd.split('\n')) {
      const t = ln.trim()
      if (!t.startsWith('```')) continue
      if (open === null) { open = t.slice(3).trim(); if (open === 'mermaid') mer++ } else open = null
    }
    if (mer > 0) {
      mermaidLessons++
      const blocks = [...l.bodyMd.matchAll(/```mermaid\n([\s\S]*?)\n```/g)]
      if (blocks.length !== mer) bad(w, 'mermaid block not closed')
      blocks.forEach((b) => { if (!/^\s*(flowchart|graph|sequenceDiagram)/.test(b[1])) bad(w, 'mermaid block should start with flowchart/graph/sequenceDiagram') })
    }
  }
})
if (lessons.length < 18 || lessons.length > 20) bad('lessons', `expected 18-20, got ${lessons.length}`)
if (mermaidLessons < 4) bad('lessons', `need >=4 lessons with mermaid, have ${mermaidLessons}`)
for (const m of modIds) if (!(lessonsPerModule[m] >= 3 && lessonsPerModule[m] <= 4)) bad('lessons', `module ${m} has ${lessonsPerModule[m] || 0} lessons (want 3-4)`)

// items
const ids = new Set()
const counts = {}
const byModule = {}
const rubricOk = (arr, w, key, min, max) => {
  if (!isArr(arr) || arr.length < min || arr.length > max) return bad(w, `${key} must have ${min}-${max} entries`)
  arr.forEach((r, i) => {
    if (!isStr(r.point)) bad(w, `${key}[${i}].point missing`)
    if (typeof r.weight !== 'number' || !(r.weight > 0)) bad(w, `${key}[${i}].weight must be > 0`)
  })
}
items.forEach((it, i) => {
  const w = `item ${it.id ?? i}`
  if (!isStr(it.id)) bad(w, 'id missing')
  if (ids.has(it.id)) bad(w, 'duplicate id'); ids.add(it.id)
  if (!['recall', 'mcq', 'explain', 'diagnose', 'sequence'].includes(it.type)) { bad(w, `bad type ${it.type}`); return }
  counts[it.type] = (counts[it.type] || 0) + 1
  byModule[it.moduleId] = (byModule[it.moduleId] || 0) + 1
  if (!modIds.has(it.moduleId)) bad(w, `unknown moduleId ${it.moduleId}`)
  if (it.lessonId !== undefined) {
    if (!lessonIds.has(it.lessonId)) bad(w, `unknown lessonId ${it.lessonId}`)
    else if (lessonIds.get(it.lessonId) !== it.moduleId) bad(w, `lessonId ${it.lessonId} belongs to another module`)
  } else bad(w, 'lessonId missing (every item here should reference a lesson)')
  if (!DIFF.includes(it.difficulty)) bad(w, `bad difficulty ${it.difficulty}`)
  if (!isArr(it.tags) || !it.tags.every(isStr)) bad(w, 'tags must be string[]')
  if (!isStr(it.title)) bad(w, 'title missing')
  if (!it.id.startsWith(`a-${it.moduleId}-${it.type}-`)) bad(w, 'id should be a-<module>-<type>-NN')
  switch (it.type) {
    case 'recall':
      if (!isStr(it.promptMd)) bad(w, 'promptMd missing')
      if (!isStr(it.answerMd)) bad(w, 'answerMd missing')
      break
    case 'mcq':
      if (!isStr(it.promptMd)) bad(w, 'promptMd missing')
      if (!isArr(it.choices) || it.choices.length !== 4 || !it.choices.every(isStr)) bad(w, 'choices must be 4 strings')
      if (!isArr(it.correct) || it.correct.length < 1 || !it.correct.every((c) => Number.isInteger(c) && c >= 0 && c < (it.choices?.length ?? 0))) bad(w, 'correct indexes out of range')
      if (!isStr(it.explainMd)) bad(w, 'explainMd missing')
      break
    case 'explain': {
      if (!isStr(it.promptMd)) bad(w, 'promptMd missing')
      rubricOk(it.rubric, w, 'rubric', 4, 6)
      if (!isStr(it.modelAnswerMd)) bad(w, 'modelAnswerMd missing')
      else { const wc = words(it.modelAnswerMd); if (wc < 110 || wc > 210) bad(w, `modelAnswerMd ${wc} words (want ~120-200)`) }
      if (!isArr(it.followUps) || it.followUps.length < 2 || it.followUps.length > 3 || !it.followUps.every(isStr)) bad(w, 'followUps must be 2-3 strings')
      if (typeof it.personal !== 'boolean') bad(w, 'personal must be boolean')
      break
    }
    case 'diagnose': {
      const a = it.artifact
      if (!a || !['log', 'error', 'ticket', 'code', 'config', 'output'].includes(a.kind)) bad(w, 'artifact.kind invalid')
      else {
        if (!isStr(a.text)) bad(w, 'artifact.text missing')
        else { const n = a.text.split('\n').length; if (n < 8 || n > 40) bad(w, `artifact has ${n} lines (want ~10-40)`) }
        if (a.language !== undefined && !isStr(a.language)) bad(w, 'artifact.language must be string')
      }
      if (!isStr(it.questionMd)) bad(w, 'questionMd missing')
      rubricOk(it.expectedFindings, w, 'expectedFindings', 3, 5)
      if (!isArr(it.askFor) || it.askFor.length < 2 || it.askFor.length > 5 || !it.askFor.every(isStr)) bad(w, 'askFor must be 2-5 strings')
      if (!isStr(it.modelAnswerMd)) bad(w, 'modelAnswerMd missing')
      break
    }
    case 'sequence':
      if (!isStr(it.promptMd)) bad(w, 'promptMd missing')
      if (!isArr(it.steps) || it.steps.length < 3 || !it.steps.every(isStr)) bad(w, 'steps must be >=3 strings')
      else if (it.steps.length > 7) bad(w, 'steps should be 4-7')
      else if (new Set(it.steps).size !== it.steps.length) bad(w, 'duplicate steps')
      if (!isStr(it.explainMd)) bad(w, 'explainMd missing')
      break
  }
})
const personalCount = items.filter((x) => x.type === 'explain' && x.personal).length
if (personalCount < 5) bad('items', `only ${personalCount} personal explain items`)

// cheatsheet
const titles = new Set(modules.map((m) => m.title))
const terms = new Set()
cheat.forEach((c, i) => {
  const w = `cheat[${i}] ${c.term ?? ''}`
  if (!isStr(c.section) || !titles.has(c.section)) bad(w, 'section must equal a module title')
  if (!isStr(c.term)) bad(w, 'term missing')
  if (!isStr(c.meaningMd)) bad(w, 'meaningMd missing')
  if (c.example !== undefined && !isStr(c.example)) bad(w, 'example must be string')
  const key = `${c.section}|${c.term}`
  if (terms.has(key)) bad(w, 'duplicate term in section'); terms.add(key)
})

console.log(`modules: ${modules.length}`)
console.log(`lessons: ${lessons.length} (with mermaid: ${mermaidLessons}); per module: ${JSON.stringify(lessonsPerModule)}`)
console.log(`items: ${items.length}; by type: ${JSON.stringify(counts)}; by module: ${JSON.stringify(byModule)}; personal explain: ${personalCount}`)
console.log(`cheatsheet: ${cheat.length}`)
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`)
  problems.forEach((p) => console.log(' - ' + p))
  process.exit(1)
}
console.log('\nOK: no problems')

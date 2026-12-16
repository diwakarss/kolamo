#!/usr/bin/env node
// Dependency-free validator for the part-b study pack files.
// Usage: node validate.mjs   (run from any directory; reads files next to this script)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const load = (n) => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'))
const problems = []
const bad = (where, msg) => problems.push(`${where}: ${msg}`)

const DIFF = ['basic', 'intermediate', 'advanced', 'expert']
const KINDS = ['log', 'error', 'ticket', 'code', 'config', 'output']
const isStr = (v) => typeof v === 'string' && v.trim().length > 0
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const isStrArr = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim())
const words = (s) => s.trim().split(/\s+/).length
const isHttp = (u) => { try { const p = new URL(u).protocol; return p === 'http:' || p === 'https:' } catch { return false } }

let modules, lessons, items, cheat
try {
  modules = load('modules.json'); lessons = load('lessons.json'); items = load('items.json'); cheat = load('cheatsheet.json')
} catch (e) { console.error('Cannot load files:', e.message); process.exit(1) }
for (const [n, v] of [['modules', modules], ['lessons', lessons], ['items', items], ['cheatsheet', cheat]])
  if (!Array.isArray(v)) { console.error(n + '.json is not an array'); process.exit(1) }

// ---- modules
const modIds = new Set()
modules.forEach((m, i) => {
  const w = `modules[${i}]`
  if (!isStr(m.id)) bad(w, 'id'); else { if (modIds.has(m.id)) bad(w, 'duplicate id ' + m.id); modIds.add(m.id) }
  if (!isStr(m.title)) bad(w, 'title'); if (!isStr(m.summary)) bad(w, 'summary')
  if (!isNum(m.order)) bad(w, 'order')
})
if (modules.length !== 4) bad('modules', `expected 4, got ${modules.length}`)

// ---- lessons
const lessonIds = new Set(); const lessonModule = {}
const perModule = {}
lessons.forEach((l, i) => {
  const w = `lesson ${l.id ?? '#' + i}`
  if (!isStr(l.id)) bad(w, 'id'); else { if (lessonIds.has(l.id)) bad(w, 'duplicate id'); lessonIds.add(l.id); lessonModule[l.id] = l.moduleId }
  if (!modIds.has(l.moduleId)) bad(w, 'moduleId does not resolve: ' + l.moduleId)
  perModule[l.moduleId] = (perModule[l.moduleId] || 0) + 1
  if (!isNum(l.order)) bad(w, 'order'); if (!isStr(l.title)) bad(w, 'title')
  if (!isNum(l.minutes) || l.minutes <= 0) bad(w, 'minutes')
  if (!DIFF.includes(l.difficulty)) bad(w, 'difficulty')
  if (!isStr(l.bodyMd)) bad(w, 'bodyMd')
  else {
    const n = words(l.bodyMd)
    if (n < 350 || n > 650) bad(w, `bodyMd word count ${n} outside 350-650`)
    // fenced blocks balanced: count lines starting with ```
    const fences = l.bodyMd.split('\n').filter((ln) => /^\s*```/.test(ln))
    if (fences.length % 2 !== 0) bad(w, 'unbalanced ``` fences (' + fences.length + ')')
    let open = false
    for (const ln of l.bodyMd.split('\n')) {
      if (/^\s*```/.test(ln)) { if (!open) { open = true; if (/```\s*mermaid/.test(ln)) { /* ok */ } } else { open = false } }
    }
    if (open) bad(w, 'a fenced block is never closed')
    if (/```mermaid/.test(l.bodyMd)) {
      const blocks = l.bodyMd.split(/```mermaid\n/).slice(1)
      blocks.forEach((b, k) => { if (!b.includes('\n```')) bad(w, `mermaid block ${k + 1} not closed`) ; else if (!/^(flowchart|graph|sequenceDiagram|stateDiagram)/.test(b.trim())) bad(w, `mermaid block ${k + 1} has no diagram type`) })
    }
  }
  if (!Array.isArray(l.keyPoints) || l.keyPoints.length < 3 || l.keyPoints.length > 6 || !isStrArr(l.keyPoints)) bad(w, 'keyPoints must be 3-6 strings')
  if (l.verified !== false) bad(w, 'verified must be false')
  if (!Array.isArray(l.sources) || l.sources.length < 1 || l.sources.length > 4) bad(w, 'sources must be 1-4')
  else l.sources.forEach((s, k) => {
    if (!isStr(s.title)) bad(w, `sources[${k}].title`)
    if (!isStr(s.url) || !isHttp(s.url)) bad(w, `sources[${k}].url not http(s)`)
    if (typeof s.reachable !== 'boolean') bad(w, `sources[${k}].reachable`)
    if (s.checkedAt !== undefined && isNaN(Date.parse(s.checkedAt))) bad(w, `sources[${k}].checkedAt`)
  })
})
const mermaidLessons = lessons.filter((l) => /```mermaid/.test(l.bodyMd)).length
if (lessons.length < 15 || lessons.length > 17) bad('lessons', `expected 15-17, got ${lessons.length}`)
if (mermaidLessons < 4) bad('lessons', `need >= 4 lessons with mermaid, got ${mermaidLessons}`)
for (const m of modIds) if ((perModule[m] || 0) < 3 || perModule[m] > 5) bad('lessons', `module ${m} has ${perModule[m] || 0} lessons (want 3-5)`)

// ---- items
const itemIds = new Set(); const counts = {}
const rubricOk = (arr, w, key) => {
  if (!Array.isArray(arr) || arr.length < 3 || arr.length > 7) { bad(w, key + ' needs 3-7 points'); return }
  arr.forEach((p, k) => { if (!isStr(p.point)) bad(w, `${key}[${k}].point`); if (!isNum(p.weight) || p.weight <= 0) bad(w, `${key}[${k}].weight must be > 0`) })
}
items.forEach((it, i) => {
  const w = `item ${it.id ?? '#' + i}`
  if (!isStr(it.id)) bad(w, 'id'); else { if (itemIds.has(it.id)) bad(w, 'duplicate id'); itemIds.add(it.id) }
  if (!/^b-(build|fail|perf|intel)-(recall|mcq|explain|diagnose|sequence)-\d\d$/.test(it.id || '')) bad(w, 'id pattern')
  if (!modIds.has(it.moduleId)) bad(w, 'moduleId does not resolve')
  if (it.lessonId !== undefined) {
    if (!lessonIds.has(it.lessonId)) bad(w, 'lessonId does not resolve: ' + it.lessonId)
    else if (lessonModule[it.lessonId] !== it.moduleId) bad(w, 'lesson belongs to a different module')
  }
  if (!DIFF.includes(it.difficulty)) bad(w, 'difficulty')
  if (!isStrArr(it.tags) && !(Array.isArray(it.tags) && it.tags.length === 0)) bad(w, 'tags')
  if (!isStr(it.title)) bad(w, 'title')
  counts[it.type] = (counts[it.type] || 0) + 1
  switch (it.type) {
    case 'recall':
      if (!isStr(it.promptMd)) bad(w, 'promptMd'); if (!isStr(it.answerMd)) bad(w, 'answerMd'); break
    case 'mcq':
      if (!isStr(it.promptMd)) bad(w, 'promptMd')
      if (!isStrArr(it.choices) || it.choices.length < 3) bad(w, 'choices (>= 3 strings)')
      else {
        if (new Set(it.choices).size !== it.choices.length) bad(w, 'duplicate choices')
        if (!Array.isArray(it.correct) || it.correct.length < 1 || it.correct.some((c) => !Number.isInteger(c) || c < 0 || c >= it.choices.length)) bad(w, 'correct index out of range')
      }
      if (!isStr(it.explainMd)) bad(w, 'explainMd'); break
    case 'explain': {
      if (!isStr(it.promptMd)) bad(w, 'promptMd'); rubricOk(it.rubric, w, 'rubric')
      if (!isStr(it.modelAnswerMd)) bad(w, 'modelAnswerMd'); else { const n = words(it.modelAnswerMd); if (n < 110 || n > 210) bad(w, `modelAnswerMd ${n} words (want ~120-200)`) }
      if (!Array.isArray(it.followUps) || it.followUps.length < 2 || it.followUps.length > 3 || !isStrArr(it.followUps)) bad(w, 'followUps 2-3')
      if (it.personal !== false) bad(w, 'personal must be false'); break }
    case 'diagnose': {
      const a = it.artifact
      if (!a || !KINDS.includes(a.kind) || !isStr(a.text)) bad(w, 'artifact')
      else { const n = a.text.split('\n').length; if (n < 5 || n > 45) bad(w, `artifact has ${n} lines (want ~10-40)`) }
      if (!isStr(it.questionMd)) bad(w, 'questionMd')
      if (!Array.isArray(it.expectedFindings) || it.expectedFindings.length < 3 || it.expectedFindings.length > 5) bad(w, 'expectedFindings must be 3-5')
      else rubricOk(it.expectedFindings, w, 'expectedFindings')
      if (!Array.isArray(it.askFor) || it.askFor.length < 2 || it.askFor.length > 5 || !isStrArr(it.askFor)) bad(w, 'askFor 2-5')
      if (!isStr(it.modelAnswerMd)) bad(w, 'modelAnswerMd'); break }
    case 'sequence':
      if (!isStr(it.promptMd)) bad(w, 'promptMd')
      if (!isStrArr(it.steps) || it.steps.length < 3) bad(w, 'steps >= 3')
      else if (new Set(it.steps).size !== it.steps.length) bad(w, 'duplicate steps')
      if (!isStr(it.explainMd)) bad(w, 'explainMd'); break
    default: bad(w, 'unknown type ' + it.type)
  }
})

// ---- cheatsheet
const sections = new Set(modules.map((m) => m.title))
cheat.forEach((c, i) => {
  const w = `cheat[${i}] ${c.term ?? ''}`
  if (!isStr(c.section) || !sections.has(c.section)) bad(w, 'section must equal a module title')
  if (!isStr(c.term)) bad(w, 'term'); if (!isStr(c.meaningMd)) bad(w, 'meaningMd')
  if (c.example !== undefined && typeof c.example !== 'string') bad(w, 'example')
})

// ---- report
console.log(`modules: ${modules.length}`)
console.log(`lessons: ${lessons.length} (with mermaid: ${mermaidLessons}); per module: ${JSON.stringify(perModule)}`)
console.log(`items: ${items.length}  by type: ${JSON.stringify(counts)}`)
console.log(`cheatsheet entries: ${cheat.length}`)
if (problems.length) { console.log(`\n${problems.length} PROBLEM(S):`); problems.forEach((p) => console.log(' - ' + p)); process.exit(1) }
console.log('\nOK: no problems found')

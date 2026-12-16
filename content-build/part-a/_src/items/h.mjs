// Item factory: assigns ids like a-<module>-<type>-NN and fills moduleId.
export function factory(moduleId) {
  const counts = {}
  const next = (type) => {
    counts[type] = (counts[type] || 0) + 1
    return `a-${moduleId}-${type}-${String(counts[type]).padStart(2, '0')}`
  }
  const base = (type, o) => ({ id: next(type), type, moduleId, lessonId: o.lesson, difficulty: o.d || 'intermediate', tags: o.tags || [], title: o.title })
  return {
    recall: (o) => ({ ...base('recall', o), promptMd: o.q, answerMd: o.a }),
    mcq: (o) => ({ ...base('mcq', o), promptMd: o.q, choices: o.choices, correct: o.correct, explainMd: o.explain }),
    explain: (o) => ({ ...base('explain', o), promptMd: o.q, rubric: o.rubric.map(([point, weight]) => ({ point, weight })), modelAnswerMd: o.model, followUps: o.follow, personal: !!o.personal }),
    diagnose: (o) => ({ ...base('diagnose', o), artifact: { kind: o.kind, ...(o.language ? { language: o.language } : {}), text: Array.isArray(o.text) ? o.text.join('\n') : o.text }, questionMd: o.q, expectedFindings: o.findings.map(([point, weight]) => ({ point, weight })), askFor: o.ask, modelAnswerMd: o.model }),
    sequence: (o) => ({ ...base('sequence', o), promptMd: o.q, steps: o.steps, explainMd: o.explain }),
  }
}

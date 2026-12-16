import type { Pack, PackItem, PackLesson } from '../../../src/shared/pack'

export const longBody = Array.from({ length: 130 }, (_, i) => `word${i}`).join(' ')

export function lesson(id: string, moduleId = 'm1', over: Partial<PackLesson> = {}): PackLesson {
  return {
    id, moduleId, order: 1, title: `Lesson ${id}`, minutes: 5, difficulty: 'basic', bodyMd: longBody,
    keyPoints: ['a', 'b', 'c'], sources: [{ title: 'Docs', url: 'https://example.com/docs', reachable: null }], verified: false, ...over
  }
}

export function recall(id: string, moduleId = 'm1', over: Partial<PackItem> = {}): PackItem {
  return { id, moduleId, difficulty: 'basic', tags: [], title: `Item ${id}`, type: 'recall', promptMd: `Prompt ${id}`, answerMd: 'Answer', ...over } as PackItem
}

export function makePack(over: { id?: string; lessons?: PackLesson[]; items?: PackItem[]; capabilities?: 'sql'[] } = {}): Pack {
  return {
    manifest: {
      schema: 1, id: over.id ?? 'demo', title: 'Demo pack', subtitle: 'sub', description: 'desc', goal: 'skill', origin: 'manual',
      capabilities: over.capabilities ?? [], accent: '#123456', icon: 'BookOpen', createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z', version: 1,
      modules: [{ id: 'm1', title: 'One', summary: 's', order: 1 }, { id: 'm2', title: 'Two', summary: 's', order: 2 }]
    },
    lessons: over.lessons ?? [lesson('l1', 'm1'), lesson('l2', 'm2')],
    items: over.items ?? [recall('i1', 'm1'), recall('i2', 'm2')],
    cheatsheet: [{ section: 'S', term: 'T', meaningMd: 'M' }]
  }
}

// OWNER: CORE. Private notes and stories (stored outside the pack; never exported).
import { randomUUID } from 'node:crypto'
import type { PrivateNotes, Story } from '../../shared/pack'
import { privateFile, readJsonSafe, writeJsonAtomic } from './paths'

const s = (v: unknown): string => (typeof v === 'string' ? v : '')

function read(packId: string): PrivateNotes {
  const raw = readJsonSafe<Partial<PrivateNotes>>(privateFile(packId), {})
  const stories: Story[] = Array.isArray(raw.stories)
    ? raw.stories.filter((x) => x && typeof x === 'object').map((x) => ({
        id: s(x.id) || randomUUID(),
        title: s(x.title),
        situation: s(x.situation),
        action: s(x.action),
        result: s(x.result),
        tags: Array.isArray(x.tags) ? x.tags.filter((t): t is string => typeof t === 'string') : [],
        updatedAt: s(x.updatedAt)
      }))
    : []
  return { packId, notesMd: s(raw.notesMd), stories }
}

export async function getNotes(packId: string): Promise<PrivateNotes> {
  return read(packId)
}

export async function saveNotes(notes: PrivateNotes): Promise<PrivateNotes> {
  const packId = notes.packId
  const before = new Map(read(packId).stories.map((x) => [x.id, x]))
  const now = new Date().toISOString()
  const stories: Story[] = (Array.isArray(notes.stories) ? notes.stories : []).map((x) => {
    const story: Story = {
      id: s(x.id).trim() || randomUUID(),
      title: s(x.title),
      situation: s(x.situation),
      action: s(x.action),
      result: s(x.result),
      tags: Array.isArray(x.tags) ? x.tags.filter((t): t is string => typeof t === 'string' && t.trim() !== '').map((t) => t.trim()) : [],
      updatedAt: now
    }
    const old = before.get(story.id)
    if (old && old.title === story.title && old.situation === story.situation && old.action === story.action && old.result === story.result && old.tags.join('\u0000') === story.tags.join('\u0000') && old.updatedAt) {
      story.updatedAt = old.updatedAt
    }
    return story
  })
  const saved: PrivateNotes = { packId, notesMd: s(notes.notesMd), stories }
  writeJsonAtomic(privateFile(packId), saved)
  return saved
}

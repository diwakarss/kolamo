// OWNER: AI. HTTP GET (15 s, 2 MB cap), strip HTML, keep title and up to 20,000 chars. STUB.
import type { FetchedSource } from '../../shared/pack'

export async function fetchSources(_urls: string[]): Promise<FetchedSource[]> {
  throw new Error('not implemented: fetchSources')
}

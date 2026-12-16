import { useEffect, useState } from 'react'

/** Loads private practice photos (data URLs) by id. Ids that cannot be loaded come back as null. */
export function usePhotos(packId: string, ids: readonly string[]): { urls: (string | null)[]; loading: boolean } {
  const key = ids.join(',')
  const [urls, setUrls] = useState<(string | null)[]>([])
  const [loading, setLoading] = useState(ids.length > 0)
  useEffect(() => {
    let alive = true
    if (ids.length === 0) { setUrls([]); setLoading(false); return }
    setLoading(true)
    Promise.all(ids.map((id) => window.study.getPracticePhoto(packId, id).catch(() => null))).then((r) => { if (alive) { setUrls(r); setLoading(false) } })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packId, key])
  return { urls, loading }
}

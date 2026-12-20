import type { Poi } from '../types'
import type { Destination, XY } from './types'
import { distance } from './geometry'

const clean = (s: string) => s.normalize('NFKC').toLowerCase().replace(/臺/g, '台').replace(/[\s\-‧·・'’"()&,，、.]/g, '')

/** Uses the same POI list as the interface. Demo places and places without a projected position are left out. */
export const destinationsFromPois = (pois: Poi[]): Destination[] => pois.filter(p => !p.isDemo && p.projected && p.tileId)
  .map(p => ({ id: p.id, name: p.name, kind: p.kind ?? 'other', category: p.category, projected: p.projected as XY, tileId: p.tileId!, tags: p.tags ?? [] }))

/** Name matches come first, then category and tags. Equal matches are ordered by distance when `near` is given. */
export function searchDestinations(list: Destination[], query: string, options: { near?: XY; limit?: number } = {}): (Destination & { distanceM: number | null })[] {
  const q = clean(query), { near, limit = 10 } = options
  const score = (d: Destination) => {
    const n = clean(d.name)
    return !q ? 1 : n === q ? 5 : n.startsWith(q) ? 4 : n.includes(q) ? 3 : [d.category, ...d.tags].some(t => clean(t).includes(q)) ? 2 : 0
  }
  const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
  return list.map(d => ({ d, s: score(d), m: near ? distance(near, d.projected) : null })).filter(x => x.s > 0)
    .sort((a, b) => b.s - a.s || (a.m ?? 0) - (b.m ?? 0) || order(a.d.name, b.d.name) || order(a.d.id, b.d.id))
    .slice(0, limit).map(x => ({ ...x.d, distanceM: x.m }))
}

// In-memory sliding-window counters. Correct for the single-instance
// deployment this project uses (see docs); several instances would need a
// shared store.
export function createRateLimiter() {
  const hits = new Map()
  const prune = (key, windowMs, now) => {
    const list = (hits.get(key) || []).filter(t => now - t < windowMs)
    if (list.length) hits.set(key, list); else hits.delete(key)
    return list
  }
  const timer = setInterval(() => {
    const now = Date.now()
    for (const [key, list] of hits) if (!list.length || now - list.at(-1) > 24 * 3600e3) hits.delete(key)
  }, 10 * 60e3)
  timer.unref()
  return {
    /** Seconds until a slot frees up, or 0 if under the limit. Does not record a hit. */
    retryAfter(key, limit, windowMs, now = Date.now()) {
      const list = prune(key, windowMs, now)
      return list.length < limit ? 0 : Math.max(1, Math.ceil((windowMs - (now - list[0])) / 1000))
    },
    hit(key, now = Date.now()) { const list = hits.get(key) || []; list.push(now); hits.set(key, list) },
    reset(key) { hits.delete(key) },
  }
}

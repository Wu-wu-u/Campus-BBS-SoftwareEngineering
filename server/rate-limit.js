import { HttpError } from './input.js'

export function rateLimit({ max, windowMs, maxKeys = 10000 }) {
  const windows = new Map()
  let nextCleanup = 0
  return function reserve(keys) {
    const now = Date.now()
    if (now >= nextCleanup) {
      for (const [key, value] of windows) {
        if (now >= value.end) windows.delete(key)
      }
      nextCleanup = now + Math.min(windowMs, 30000)
    }
    const entries = keys.map(key => {
      const current = windows.get(key)
      return current?.end > now ? current : { count: 0, end: now + windowMs }
    })
    const newKeys = keys.filter(key => !windows.has(key)).length
    if (entries.some(entry => entry.count >= max) || windows.size + newKeys > maxKeys) {
      throw new HttpError(429, 'RATE_LIMITED', '操作过于频繁，请稍后重试。')
    }
    entries.forEach((entry, index) => {
      entry.count++
      windows.set(keys[index], entry)
    })
    return () => entries.forEach(entry => entry.count--)
  }
}

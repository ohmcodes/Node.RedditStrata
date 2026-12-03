/**
 * Isomorphic game rules for Strata: seeding, day keys, grading, flair tiers and
 * the "site volunteer" fallback. No DOM and no Node APIs, so both the client
 * and the server import it and always agree.
 */

// ---------- Tuning ----------
export const COLS = 64
export const ROWS = 88 // dig grid (1 world unit = 1 cell)
export const PLATE = 150 // artifact image size in pixels
export const R = 72 // artifact radius in pixels
export const SHARDS = 12
export const BED = 7 // bedrock depth
/** A shard counts as "recovered" for the crew once this much of it is exposed. */
export const RECOVER_THRESHOLD = 0.5

// ---------- Seeding ----------
export type Rng = () => number

export function hashString(s: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h >>> 0
}

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const rngFor = (...parts: string[]): Rng =>
  mulberry32(hashString(parts.join('|')))
export const range = (rng: Rng, a: number, b: number): number =>
  a + rng() * (b - a)
export const pick = <T>(rng: Rng, arr: readonly T[]): T =>
  arr[Math.floor(rng() * arr.length)] as T

/** Smooth 2D value noise in [0,1]. */
export function valueNoise(x: number, y: number, seed: number): number {
  const h = (ix: number, iy: number) => {
    let n =
      Math.imul(ix, 374761393) ^
      Math.imul(iy, 668265263) ^
      Math.imul(seed, 2246822519)
    n = Math.imul(n ^ (n >>> 13), 1274126177)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296
  }
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = x - x0
  const fy = y - y0
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const a = h(x0, y0)
  const b = h(x0 + 1, y0)
  const c = h(x0, y0 + 1)
  const d = h(x0 + 1, y0 + 1)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

// ---------- Day keys ----------
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAY_MS = 86400000
const EPOCH = Date.UTC(2026, 10, 11) // dig #1

export function isDayKey(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const ms = dayStartMs(v)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === v
}

/** UTC date key, e.g. `2026-11-11`. */
export const utcDayKey = (ms: number = Date.now()): string =>
  new Date(ms).toISOString().slice(0, 10)

/** Start of the UTC day as epoch ms. */
export function dayStartMs(key: string): number {
  const [y, m, d] = key.split('-').map(Number)
  return Date.UTC(y as number, (m as number) - 1, d as number)
}

export const dayNumber = (key: string): number =>
  Math.floor((dayStartMs(key) - EPOCH) / DAY_MS) + 1
export const weekday = (key: string): number =>
  new Date(dayStartMs(key)).getUTCDay()
export const prevDayKey = (key: string): string =>
  utcDayKey(dayStartMs(key) - DAY_MS)

// ---------- Grades ----------
export type Grade =
  | 'Museum piece'
  | 'Display quality'
  | 'Study collection'
  | 'Fragmentary'

/** Quality q = exposed * intact, both in [0,1]. */
export function gradeFor(q: number): Grade {
  return q >= 0.9
    ? 'Museum piece'
    : q >= 0.7
      ? 'Display quality'
      : q >= 0.4
        ? 'Study collection'
        : 'Fragmentary'
}

export const GRADE_EMOJI: Record<Grade, string> = {
  'Museum piece': '\u{1F3FA}',
  'Display quality': '\u{1F7E8}',
  'Study collection': '\u{1F7EB}',
  Fragmentary: '\u{1FAA8}',
}

// ---------- Flair ----------
/** Flair text for a lifetime dig count, or undefined below the first tier. */
export function flairForDigs(digs: number): string | undefined {
  if (digs >= 20) return 'Curator'
  if (digs >= 7) return 'Surveyor'
  if (digs >= 1) return 'Field Hand'
  return undefined
}

// ---------- Site volunteers (solo-play fallback) ----------
/** Volunteers ramp from 0 up to this share of the shards over the UTC day. */
export const VOLUNTEER_MAX_SHARE = 0.4

/** Fixed per-day order in which volunteers would "recover" shards. */
export function volunteerOrder(dayKey: string): number[] {
  const order = Array.from({length: SHARDS}, (_, i) => i)
  const r = rngFor('strata-volunteers', dayKey)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    const t = order[i] as number
    order[i] = order[j] as number
    order[j] = t
  }
  return order
}

/**
 * Shards claimed by volunteers at `nowMs`: deterministic by day key and the
 * hours elapsed since that UTC day began (0 at midnight, full share at 24h).
 * Never includes `exclude` (the viewer's own shard).
 */
export function volunteerShards(
  dayKey: string,
  nowMs: number,
  exclude?: number | null,
): number[] {
  const frac = Math.min(1, Math.max(0, (nowMs - dayStartMs(dayKey)) / DAY_MS))
  const count = Math.round(SHARDS * VOLUNTEER_MAX_SHARE * frac)
  return volunteerOrder(dayKey)
    .filter(s => s !== exclude)
    .slice(0, count)
}

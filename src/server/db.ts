import {redis} from '@devvit/web/server'
import type {DigResult, StreakInfo} from '../shared/api.ts'
import {hashString, prevDayKey, SHARDS} from '../shared/strata.ts'

/** Redis key schema. Everything is scoped to the installation by Devvit. */
export const keys = {
  /** Daily post `{id, url}` for a day. */
  post: (day: string) => `strata:post:${day}`,
  /** Short-lived lock while a daily post is being created. */
  postLock: (day: string) => `strata:post:${day}:lock`,
  /** Hash user -> assigned shard. */
  assign: (day: string) => `strata:${day}:assign`,
  /** Hash shard -> first finder JSON. */
  finds: (day: string) => `strata:${day}:finds`,
  /** Hash user -> DigResult JSON (one per user per day). */
  results: (day: string) => `strata:${day}:results`,
  /** Hash of counters; field `diggers`. */
  stats: (day: string) => `strata:${day}:stats`,
  /** JSON {last, current, best}. */
  streak: (user: string) => `strata:streak:${user}`,
  /** Lifetime dig count. */
  digs: (user: string) => `strata:digs:${user}`,
} as const

export type Find = {u: string; g: DigResult['grade']; e: number}
type StoredStreak = {last: string; current: number; best: number}

function parseJson<T>(raw: string | undefined | null): T | undefined {
  if (!raw) return
  try {
    return JSON.parse(raw) as T
  } catch {
    return
  }
}

/** Shard index (0..SHARDS-1) -> first finder. */
export async function dbGetFinds(day: string): Promise<Map<number, Find>> {
  const raw = await redis.hGetAll(keys.finds(day))
  const out = new Map<number, Find>()
  for (const [shard, json] of Object.entries(raw)) {
    const f = parseJson<Find>(json)
    const s = Number(shard)
    if (f && Number.isInteger(s) && s >= 0 && s < SHARDS) out.set(s, f)
  }
  return out
}

export async function dbGetDiggers(day: string): Promise<number> {
  return Number((await redis.hGet(keys.stats(day), 'diggers')) ?? 0) || 0
}

export async function dbGetResult(
  day: string,
  user: string,
): Promise<DigResult | undefined> {
  return parseJson<DigResult>(await redis.hGet(keys.results(day), user))
}

export async function dbGetAssignment(
  day: string,
  user: string,
): Promise<number | undefined> {
  const v = await redis.hGet(keys.assign(day), user)
  if (v === undefined) return
  const s = Number(v)
  return Number.isInteger(s) && s >= 0 && s < SHARDS ? s : undefined
}

/**
 * Returns the user's shard for the day, assigning one on first call: the shard
 * with the fewest assignments (shards already recovered rank last) so the plate
 * fills evenly. Ties break on hash(user|day|shard), which is deterministic.
 */
export async function dbAssignShard(
  day: string,
  user: string,
): Promise<number> {
  const existing = await dbGetAssignment(day, user)
  if (existing !== undefined) return existing

  const [assigned, finds] = await Promise.all([
    redis.hGetAll(keys.assign(day)),
    dbGetFinds(day),
  ])
  const load = new Array<number>(SHARDS).fill(0)
  for (const v of Object.values(assigned)) {
    const s = Number(v)
    if (s >= 0 && s < SHARDS) load[s] = (load[s] ?? 0) + 1
  }
  let best = 0
  let bestScore = Number.POSITIVE_INFINITY
  let bestTie = Number.POSITIVE_INFINITY
  for (let s = 0; s < SHARDS; s++) {
    const score = (load[s] ?? 0) + (finds.has(s) ? 1000 : 0)
    const tie = hashString(`${user}|${day}|${s}`)
    if (score < bestScore || (score === bestScore && tie < bestTie)) {
      best = s
      bestScore = score
      bestTie = tie
    }
  }
  const won = await redis.hSetNX(keys.assign(day), user, String(best))
  if (won === 0) return (await dbGetAssignment(day, user)) ?? best
  return best
}

/** Current streak for display relative to `today` (broken streaks read as 0). */
export async function dbGetStreak(
  user: string,
  today: string,
): Promise<StreakInfo> {
  const s = parseJson<StoredStreak>(await redis.get(keys.streak(user)))
  if (!s) return {current: 0, best: 0}
  const alive = s.last === today || s.last === prevDayKey(today)
  return {current: alive ? s.current : 0, best: s.best}
}

/** Records a dig on `day`. Only moves the streak forward in time. */
export async function dbRecordStreak(
  user: string,
  day: string,
): Promise<StreakInfo> {
  const key = keys.streak(user)
  const s = parseJson<StoredStreak>(await redis.get(key)) ?? {
    last: '',
    current: 0,
    best: 0,
  }
  if (day > s.last) {
    s.current = s.last === prevDayKey(day) ? s.current + 1 : 1
    s.best = Math.max(s.best, s.current)
    s.last = day
    await redis.set(key, JSON.stringify(s))
  }
  return {current: s.current, best: s.best}
}

export async function dbGetDigs(user: string): Promise<number> {
  return Number((await redis.get(keys.digs(user))) ?? 0) || 0
}

import {context, reddit, redis} from '@devvit/web/server'
import type {
  BoardCell,
  DigResult,
  ErrorRsp,
  FinishReq,
  FinishRsp,
  GalleryEntry,
  GalleryRsp,
  InitRsp,
} from '../shared/api.ts'
import {plateLook} from '../shared/plate.ts'
import {
  dayNumber,
  flairForDigs,
  gradeFor,
  hashString,
  isDayKey,
  prevDayKey,
  RECOVER_THRESHOLD,
  SHARDS,
  utcDayKey,
  volunteerShards,
} from '../shared/strata.ts'
import {
  dbAssignShard,
  dbGetAssignment,
  dbGetDiggers,
  dbGetDigs,
  dbGetFinds,
  dbGetResult,
  dbGetStreak,
  dbRecordStreak,
  type Find,
  keys,
} from './db.ts'

/** The post's own day key (postData), falling back to today's UTC date. */
export function currentDayKey(): string {
  const k = context.postData?.dayKey
  return isDayKey(k) ? k : utcDayKey()
}

/**
 * Board for one viewer. Real finds always win; volunteers fill in only
 * shards nobody real has recovered, and never the viewer's own shard.
 */
function buildBoard(
  dayKey: string,
  finds: Map<number, Find>,
  mine: number | null,
): {board: BoardCell[]; volunteers: number} {
  const vol = new Set(volunteerShards(dayKey, Date.now(), mine))
  let volunteers = 0
  const board: BoardCell[] = []
  for (let s = 0; s < SHARDS; s++) {
    const f = finds.get(s)
    if (f) board.push({recovered: true, finder: f.u, grade: f.g})
    else if (vol.has(s)) {
      volunteers++
      board.push({recovered: true, volunteer: true})
    } else board.push({recovered: false})
  }
  return {board, volunteers}
}

const countRecovered = (board: BoardCell[]): number =>
  board.filter(c => c.recovered).length

export async function routeInit(peek: boolean): Promise<InitRsp> {
  const dayKey = currentDayKey()
  const username = context.username ?? null

  let myShard: number | null
  if (username) {
    myShard = peek
      ? ((await dbGetAssignment(dayKey, username)) ?? null)
      : await dbAssignShard(dayKey, username)
  } else {
    // Logged out: a stable guess so the dig still works; nothing is saved.
    myShard = hashString(`guest|${context.loid ?? ''}|${dayKey}`) % SHARDS
  }

  const [finds, diggers, myResult, streak, digs] = await Promise.all([
    dbGetFinds(dayKey),
    dbGetDiggers(dayKey),
    username ? dbGetResult(dayKey, username) : undefined,
    username ? dbGetStreak(username, utcDayKey()) : {current: 0, best: 0},
    username ? dbGetDigs(username) : 0,
  ])
  const {board, volunteers} = buildBoard(dayKey, finds, myShard)
  return {
    dayKey,
    dayNo: dayNumber(dayKey),
    username,
    myShard,
    alreadyDug: !!myResult,
    myResult: myResult ?? null,
    board,
    recovered: countRecovered(board),
    diggers,
    streak,
    digs,
    volunteers: {count: volunteers},
  }
}

const clamp01 = (v: unknown): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0
  return Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000
}

export async function routeFinish(
  req: FinishReq,
): Promise<FinishRsp | ErrorRsp> {
  const username = context.username
  if (!username) return {error: 'login required', status: 401}

  const dayKey = currentDayKey()
  const shard = await dbAssignShard(dayKey, username)
  const exposed = clamp01(req?.exposed)
  const intact = clamp01(req?.intact)
  // The client's grade is only advisory; derive it from the fractions.
  const result: DigResult = {
    exposed,
    intact,
    grade: gradeFor(exposed * intact),
    shard,
  }

  // One result per user per day, enforced atomically.
  const isNew =
    (await redis.hSetNX(
      keys.results(dayKey),
      username,
      JSON.stringify(result),
    )) === 1
  if (!isNew) {
    const saved = (await dbGetResult(dayKey, username)) ?? result
    return finishRsp(dayKey, username, shard, saved, false)
  }

  await redis.hIncrBy(keys.stats(dayKey), 'diggers', 1)
  if (exposed >= RECOVER_THRESHOLD) {
    const find: Find = {u: username, g: result.grade, e: exposed}
    await redis.hSetNX(keys.finds(dayKey), String(shard), JSON.stringify(find))
  }
  await dbRecordStreak(username, dayKey)
  const digs = await redis.incrBy(keys.digs(username), 1)
  const flair = await upgradeFlair(username, digs)
  return finishRsp(dayKey, username, shard, result, true, flair)
}

async function finishRsp(
  dayKey: string,
  username: string,
  shard: number,
  result: DigResult,
  saved: boolean,
  flair?: string,
): Promise<FinishRsp> {
  const [finds, diggers, streak, digs] = await Promise.all([
    dbGetFinds(dayKey),
    dbGetDiggers(dayKey),
    dbGetStreak(username, utcDayKey()),
    dbGetDigs(username),
  ])
  const {board, volunteers} = buildBoard(dayKey, finds, shard)
  const rsp: FinishRsp = {
    result,
    saved,
    board,
    recovered: countRecovered(board),
    diggers,
    streak,
    digs,
    volunteers: {count: volunteers},
  }
  if (flair) rsp.flair = flair
  return rsp
}

/** Sets user flair when `digs` just reached a new tier. Never throws. */
async function upgradeFlair(
  username: string,
  digs: number,
): Promise<string | undefined> {
  const text = flairForDigs(digs)
  if (!text || text === flairForDigs(digs - 1)) return
  try {
    await reddit.setUserFlair({
      subredditName: context.subredditName,
      username,
      text,
    })
    return text
  } catch (err) {
    // The app account may lack flair permission in this subreddit.
    console.warn(
      `setUserFlair failed: ${err instanceof Error ? err.message : err}`,
    )
    return
  }
}

export async function routeGallery(): Promise<GalleryRsp> {
  const now = Date.now()
  const days: string[] = []
  for (let d = utcDayKey(now), i = 0; i < 7; i++, d = prevDayKey(d)) {
    if (dayNumber(d) >= 1) days.push(d)
  }
  const entries = await Promise.all(
    days.map(async (dayKey): Promise<GalleryEntry> => {
      const finds = await dbGetFinds(dayKey)
      const vol = volunteerShards(dayKey, now).filter(s => !finds.has(s))
      return {
        dayKey,
        dayNo: dayNumber(dayKey),
        name: plateLook(dayKey).name,
        recovered: finds.size + vol.length,
        real: finds.size,
      }
    }),
  )
  return {days: entries}
}

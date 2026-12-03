import {context, reddit, redis} from '@devvit/web/server'
import {plateLook} from '../shared/plate.ts'
import {dayNumber, utcDayKey} from '../shared/strata.ts'
import {keys} from './db.ts'

export type DailyPost = {id: string; url: string; created: boolean}

/**
 * Creates the day's Strata post unless one exists (redis `strata:post:{day}`).
 * A short lock key guards against two triggers racing (install + scheduler).
 */
export async function createDailyPost(
  dayKey: string = utcDayKey(),
): Promise<DailyPost> {
  const existing = await redis.get(keys.post(dayKey))
  if (existing) return {...(JSON.parse(existing) as DailyPost), created: false}

  const lock = keys.postLock(dayKey)
  if ((await redis.incrBy(lock, 1)) > 1) {
    throw Error(`daily post for ${dayKey} is already being created`)
  }
  await redis.expire(lock, 300)

  try {
    const n = dayNumber(dayKey)
    const look = plateLook(dayKey)
    const post = await reddit.submitCustomPost({
      subredditName: context.subredditName,
      title: `Strata — Dig #${n}: ${look.glaze} ${look.form}`,
      postData: {dayKey},
      textFallback: {
        text: `Strata dig #${n} (${dayKey}). A shattered ${look.name.toLowerCase()} is buried at the site. Dig up your shard in the Reddit app or on new Reddit, then post your grade in the comments.`,
      },
    })
    const rec = {id: post.id, url: post.url}
    await redis.set(keys.post(dayKey), JSON.stringify(rec))
    return {...rec, created: true}
  } catch (err) {
    await redis.del(lock)
    throw err
  }
}

import type {Grade} from './strata.ts'

/** Generic error detail for all responses. */
export type ErrorRsp = {error: string; status: number}

/** One shard of the day's artifact, as seen by the requesting player. */
export type BoardCell = {
  recovered: boolean
  /** True when a site volunteer (NPC fallback) claimed it, not a real player. */
  volunteer?: boolean
  /** Username of the first real player to recover this shard. */
  finder?: string
  grade?: Grade
}

/** A player's saved dig for one day. */
export type DigResult = {
  exposed: number
  intact: number
  grade: Grade
  shard: number
}

export type StreakInfo = {current: number; best: number}

/** GET api/init (append `?peek=1` from the feed card: read-only, no shard assignment). */
export type InitRsp = {
  dayKey: string
  dayNo: number
  /** null when logged out. */
  username: string | null
  /** null only in peek mode before the player has been assigned a shard. */
  myShard: number | null
  alreadyDug: boolean
  myResult: DigResult | null
  board: BoardCell[]
  /** Shards recovered, real finds plus volunteers. */
  recovered: number
  /** Real players who have dug today. Volunteers are never counted here. */
  diggers: number
  streak: StreakInfo
  /** Lifetime digs by this player. */
  digs: number
  volunteers: {count: number}
}

/** POST api/finish. The server recomputes the grade from the two fractions. */
export type FinishReq = {exposed: number; intact: number; grade: Grade}
export type FinishRsp = {
  result: DigResult
  /** False when a result had already been saved; nothing was changed. */
  saved: boolean
  board: BoardCell[]
  recovered: number
  diggers: number
  streak: StreakInfo
  digs: number
  /** Set when the player's user flair was just upgraded. */
  flair?: string
  volunteers: {count: number}
}

/** GET api/gallery: the last few days' digs. */
export type GalleryEntry = {
  dayKey: string
  dayNo: number
  name: string
  /** Shards recovered including volunteers. */
  recovered: number
  /** Shards recovered by real players only. */
  real: number
}
export type GalleryRsp = {days: GalleryEntry[]}

export type Endpoint = (typeof Endpoint)[keyof typeof Endpoint]
export const Endpoint = {
  Init: 'api/init',
  Finish: 'api/finish',
  Gallery: 'api/gallery',
  OnAppInstall: 'internal/on/app/install',
  OnMenuNewPost: 'internal/on/menu/new-post',
  OnDailyPost: 'internal/scheduler/daily-post',
} as const

export const EndpointMethod = {
  [Endpoint.Init]: 'GET',
  [Endpoint.Finish]: 'POST',
  [Endpoint.Gallery]: 'GET',
  [Endpoint.OnAppInstall]: 'POST',
  [Endpoint.OnMenuNewPost]: 'POST',
  [Endpoint.OnDailyPost]: 'POST',
} as const satisfies {[endpoint: string]: 'GET' | 'POST'}

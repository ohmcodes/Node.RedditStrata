/**
 * The day's procedural glazed plate, broken into SHARDS fragments.
 * Deterministic from the day key, so every client (and the server, for the
 * post title) sees the same artifact.
 */
import {
  COLS,
  PLATE,
  pick,
  R,
  type Rng,
  ROWS,
  rngFor,
  SHARDS,
  valueNoise,
} from './strata.ts'

export type RGB = readonly [number, number, number]

export const GLAZES: {
  name: string
  base: RGB
  a1: RGB
  a2: RGB
  rim: RGB
}[] = [
  {
    name: 'Cobalt',
    base: [236, 230, 214],
    a1: [38, 74, 150],
    a2: [104, 142, 204],
    rim: [30, 52, 110],
  },
  {
    name: 'Celadon',
    base: [170, 198, 170],
    a1: [62, 102, 84],
    a2: [228, 234, 212],
    rim: [58, 88, 70],
  },
  {
    name: 'Terracotta',
    base: [196, 108, 66],
    a1: [42, 30, 26],
    a2: [236, 200, 150],
    rim: [118, 56, 34],
  },
  {
    name: 'Ochre',
    base: [222, 176, 96],
    a1: [120, 52, 32],
    a2: [246, 230, 196],
    rim: [136, 88, 40],
  },
  {
    name: 'Lapis',
    base: [42, 64, 122],
    a1: [232, 192, 92],
    a2: [196, 208, 232],
    rim: [24, 36, 80],
  },
]

const MOTIFS = ['Petal', 'Star', 'Sun', 'Wave'] as const
const FORMS = ['Dish', 'Bowl', 'Platter'] as const

export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const tri = (v: number) => Math.abs((((v % 1) + 1) % 1) * 2 - 1)

/** The first three draws of the day's rng: which plate it is. */
function pickLook(rng: Rng) {
  const glaze = pick(rng, GLAZES)
  const motif = pick(rng, MOTIFS)
  const form = pick(rng, FORMS)
  return {glaze, motif, form}
}

/** Names for the day's artifact, without generating its pixels. */
export function plateLook(dayKey: string): {
  glaze: string
  motif: string
  form: string
  name: string
} {
  const {glaze, motif, form} = pickLook(rngFor('strata', dayKey))
  return {
    glaze: glaze.name,
    motif,
    form,
    name: `${glaze.name} ${motif} ${form}`,
  }
}

export type Plate = {
  rgba: Uint8ClampedArray
  shard: Int16Array
  bbox: {x0: number; y0: number; x1: number; y1: number}[]
  name: string
}

export function makePlate(dayKey: string): Plate {
  const rng = rngFor('strata', dayKey)
  const {glaze, motif, form} = pickLook(rng)
  const petals = 5 + Math.floor(rng() * 6)
  const zig = 12 + Math.floor(rng() * 10)
  const dots = 14 + Math.floor(rng() * 12)
  const nseed = Math.floor(rng() * 1e6)
  const C = PLATE / 2
  const rgba = new Uint8ClampedArray(PLATE * PLATE * 4)

  for (let y = 0; y < PLATE; y++)
    for (let x = 0; x < PLATE; x++) {
      const dx = x + 0.5 - C
      const dy = y + 0.5 - C
      const rr = Math.hypot(dx, dy) / R
      if (rr > 1) continue
      const th = Math.atan2(dy, dx)
      let c: RGB = glaze.base
      if (rr > 0.9)
        c = rr > 0.965 ? glaze.rim : mix(glaze.rim, glaze.base, 0.35)
      else if (rr > 0.74 && rr < 0.84) {
        const u = (rr - 0.74) / 0.1
        const wave =
          motif === 'Wave'
            ? 0.5 + 0.45 * Math.sin(th * zig)
            : tri((th / (2 * Math.PI)) * zig)
        if (u < wave) c = glaze.a1
      } else if (Math.abs(rr - 0.63) < 0.06) {
        const step = (2 * Math.PI) / dots
        const k = Math.round(th / step)
        if (Math.hypot((th - k * step) * rr * R, (rr - 0.63) * R) < 3.2)
          c = glaze.a1
      } else if (rr < 0.5) {
        let f: number
        if (motif === 'Star')
          f = 0.18 + 0.3 * (1 - tri((th / (2 * Math.PI)) * petals))
        else if (motif === 'Sun') f = 0.3 + 0.12 * Math.sin(th * petals * 2)
        else f = 0.47 * Math.abs(Math.cos((petals * th) / 2)) ** 0.7
        if (rr < f) c = rr > f - 0.035 ? glaze.a1 : glaze.a2
        if (rr < 0.085) c = glaze.a1
      }
      for (const L of [0.5, 0.715, 0.865])
        if (Math.abs(rr - L) < 0.011) c = glaze.a1
      const n = (valueNoise(x * 0.18, y * 0.18, nseed) - 0.5) * 18
      const sheen = Math.max(0, 1 - Math.hypot(dx + 22, dy + 26) / 42) * 26
      const p = (y * PLATE + x) * 4
      rgba[p] = c[0] + n + sheen
      rgba[p + 1] = c[1] + n + sheen
      rgba[p + 2] = c[2] + n + sheen
      rgba[p + 3] = 255
    }

  // Break it into shards: jittered Voronoi so the edges look like real fractures.
  for (let attempt = 0; ; attempt++) {
    const seeds: {x: number; y: number}[] = []
    const minD = attempt < 50 ? 30 : 24
    for (let t = 0; seeds.length < SHARDS && t < 5000; t++) {
      const a = rng() * Math.PI * 2
      const rr = Math.sqrt(rng()) * R * 0.92
      const p = {x: C + Math.cos(a) * rr, y: C + Math.sin(a) * rr}
      if (seeds.every(s => Math.hypot(s.x - p.x, s.y - p.y) >= minD))
        seeds.push(p)
    }
    if (seeds.length < SHARDS) continue
    const shard = new Int16Array(PLATE * PLATE).fill(-1)
    const bbox = seeds.map(() => ({x0: PLATE, y0: PLATE, x1: -1, y1: -1}))
    for (let y = 0; y < PLATE; y++)
      for (let x = 0; x < PLATE; x++) {
        if (rgba[(y * PLATE + x) * 4 + 3] === 0) continue
        let best = 0
        let bd = Number.POSITIVE_INFINITY
        for (let i = 0; i < SHARDS; i++) {
          const s = seeds[i] as {x: number; y: number}
          const d =
            Math.hypot(x - s.x, y - s.y) *
            (1 + 0.22 * (valueNoise(x * 0.11, y * 0.11, i * 31 + nseed) - 0.5))
          if (d < bd) {
            bd = d
            best = i
          }
        }
        shard[y * PLATE + x] = best
        const b = bbox[best] as (typeof bbox)[number]
        b.x0 = Math.min(b.x0, x)
        b.y0 = Math.min(b.y0, y)
        b.x1 = Math.max(b.x1, x)
        b.y1 = Math.max(b.y1, y)
      }
    if (
      bbox.every(b => b.x1 - b.x0 < COLS - 10 && b.y1 - b.y0 < ROWS - 16) ||
      attempt > 200
    )
      return {rgba, shard, bbox, name: `${glaze.name} ${motif} ${form}`}
  }
}

// Renders the reconstruction of the day's plate: which shards are back.
import type {BoardCell} from '../shared/api.ts'
import {mix, type Plate, type RGB} from '../shared/plate.ts'
import {PLATE} from '../shared/strata.ts'

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const

/** Sepia used for volunteer finds so they never read as a player's find. */
const VOLUNTEER_TINT: RGB = [168, 140, 98]

function isInterEdge(plate: Plate, px: number, py: number): boolean {
  const s = plate.shard[py * PLATE + px]
  for (const [dx, dy] of NEIGHBOURS) {
    const nx = px + dx
    const ny = py + dy
    if (nx < 0 || ny < 0 || nx >= PLATE || ny >= PLATE) continue
    const o = plate.shard[ny * PLATE + nx]
    if (o >= 0 && o !== s) return true
  }
  return false
}

function makeCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = PLATE
  return c
}

/**
 * Two PLATE x PLATE layers. `base` holds every shard but the player's:
 * - real finds: full glaze
 * - volunteer finds: sepia + diagonal hatching ("a site volunteer")
 * - still buried: faint outline only
 * `mine` holds the player's own shard when `mineColor` is given (so the game
 * can slide it in); without it the player's shard is drawn like any other.
 */
export function renderBoard(
  plate: Plate,
  cells: readonly BoardCell[],
  mine: number,
  mineColor?: (px: number, py: number, src: RGB) => RGB,
): {base: HTMLCanvasElement; mine: HTMLCanvasElement} {
  const base = new ImageData(PLATE, PLATE)
  const mineImg = new ImageData(PLATE, PLATE)
  const src = plate.rgba
  for (let py = 0; py < PLATE; py++)
    for (let px = 0; px < PLATE; px++) {
      const p = py * PLATE + px
      const s = plate.shard[p]
      if (s < 0) continue
      const q = p * 4
      if (isInterEdge(plate, px, py)) continue // hairline gap between shards
      const glaze: RGB = [src[q], src[q + 1], src[q + 2]]
      const cell = cells[s]
      if (s === mine && mineColor) {
        const c = mineColor(px, py, glaze)
        mineImg.data.set([c[0], c[1], c[2], 255], q)
      } else if (cell?.recovered && cell.volunteer) {
        let c = mix(glaze, VOLUNTEER_TINT, 0.55)
        const k = (px + py) % 7 < 2 ? 0.7 : 0.88
        c = [c[0] * k, c[1] * k, c[2] * k]
        base.data.set([c[0], c[1], c[2], 255], q)
      } else if (cell?.recovered) {
        base.data.set(
          [src[q] * 0.93, src[q + 1] * 0.93, src[q + 2] * 0.93, 255],
          q,
        )
      } else {
        // still in the ground: faint outline only
        let boundary = false
        for (const [dx, dy] of NEIGHBOURS) {
          const nx = px + dx
          const ny = py + dy
          if (
            nx < 0 ||
            ny < 0 ||
            nx >= PLATE ||
            ny >= PLATE ||
            plate.shard[ny * PLATE + nx] !== s
          )
            boundary = true
        }
        base.data.set(boundary ? [243, 234, 217, 60] : [255, 255, 255, 10], q)
      }
    }
  const baseCanvas = makeCanvas()
  const mineCanvas = makeCanvas()
  baseCanvas.getContext('2d')?.putImageData(base, 0, 0)
  mineCanvas.getContext('2d')?.putImageData(mineImg, 0, 0)
  return {base: baseCanvas, mine: mineCanvas}
}

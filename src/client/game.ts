import {context, showLoginPrompt, showShareSheet} from '@devvit/web/client'
import type {BoardCell, GalleryEntry, InitRsp} from '../shared/api.ts'
import {makePlate, mix, type Plate, type RGB} from '../shared/plate.ts'
import {
  BED,
  COLS,
  dayNumber,
  GRADE_EMOJI,
  type Grade,
  hashString,
  isDayKey,
  PLATE,
  R,
  RECOVER_THRESHOLD,
  type Rng,
  ROWS,
  range,
  rngFor,
  SHARDS,
  utcDayKey,
  valueNoise,
  WEEKDAYS,
  weekday,
} from '../shared/strata.ts'
import {renderBoard} from './board.ts'
import {$, clearScreen, copyText, fitCanvas, howToPlay, toast} from './dom.ts'
import {fetchFinish, fetchGallery, fetchInit} from './fetch.ts'

// ---------- Tuning ----------
const BOARD_W = 170
const BOARD_H = 300 // world size for the reconstruction view
const TOOLS = {
  brush: {r: 2.8, rate: 2.6, cost: 1.0},
  pick: {r: 1.8, rate: 11, cost: 0.4},
} as const
type Tool = keyof typeof TOOLS

type Stats = {exposed: number; intact: number; grade: Grade}

// ---------- Session (filled in by boot) ----------
let dayKey = ''
let dayNo = 0
let plate!: Plate
let mine = 0
let username: string | null = null
let board: BoardCell[] = []
let streakNow = 0
let alreadyDug = false
/** True while a finished dig can still be submitted for the day. */
let canSubmit = false
let liftedOnce = false
let gallery: GalleryEntry[] = []

// ---------- Dig site ----------
const N = COLS * ROWS
const z = new Float32Array(N) // how deep this cell has been dug
const art = new Int32Array(N) // plate pixel index buried here, or -1
const zA = new Float32Array(N) // depth of the artifact surface
const cracked = new Uint8Array(N)
const crop = new Float32Array(N) // crop-mark strength in the turf
const grain = new Float32Array(N) // per-cell colour noise
let artCount = 0
let shardOx = 0
let shardOy = 0
let energy = 1
let energyMax = 1

function setupSite(rng: Rng) {
  z.fill(0)
  cracked.fill(0)
  art.fill(-1)
  const b = plate.bbox[mine]
  const bw = b.x1 - b.x0 + 1
  const bh = b.y1 - b.y0 + 1
  shardOx = Math.floor(range(rng, 4, Math.max(5, COLS - 4 - bw)))
  shardOy = Math.floor(range(rng, 10, Math.max(11, ROWS - 6 - bh)))
  const s = Math.floor(rng() * 1e6)
  artCount = 0
  for (let py = b.y0; py <= b.y1; py++)
    for (let px = b.x0; px <= b.x1; px++) {
      if (plate.shard[py * PLATE + px] !== mine) continue
      const cx = px - b.x0 + shardOx
      const cy = py - b.y0 + shardOy
      if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) continue
      const i = cy * COLS + cx
      art[i] = py * PLATE + px
      artCount++
    }
  // Distance (in cells) to the buried shard, for crop marks.
  const dist = new Float32Array(N).fill(1e9)
  const queue: number[] = []
  for (let i = 0; i < N; i++)
    if (art[i] >= 0) {
      dist[i] = 0
      queue.push(i)
    }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]
    const x = i % COLS
    const y = (i / COLS) | 0
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue
      const j = ny * COLS + nx
      if (dist[j] > dist[i] + 1) {
        dist[j] = dist[i] + 1
        queue.push(j)
      }
    }
  }
  // Decoy marks (old roots, a filled-in pit) so crop marks aren't a free answer.
  const decoys = Array.from({length: 2 + Math.floor(rng() * 2)}, () => ({
    x: range(rng, 6, COLS - 6),
    y: range(rng, 8, ROWS - 8),
    r: range(rng, 4, 8),
    k: range(rng, 0.3, 0.45),
  }))
  for (let i = 0; i < N; i++) {
    const x = i % COLS
    const y = (i / COLS) | 0
    zA[i] = 4.4 + 0.7 * valueNoise(x * 0.2, y * 0.2, s)
    grain[i] = valueNoise(x * 0.9, y * 0.9, s + 1) - 0.5
    let c = Math.max(0, 1 - dist[i] / 4.5) * 0.42
    for (const d of decoys) {
      const dd =
        Math.hypot(x - d.x, (y - d.y) * 1.3) / d.r +
        (valueNoise(x * 0.4, y * 0.4, s + 2) - 0.5)
      c = Math.max(c, Math.max(0, 1 - dd) * d.k)
    }
    c += (valueNoise(x * 0.3, y * 0.3, s + 3) - 0.5) * 0.5
    crop[i] = Math.min(1, Math.max(0, c))
  }
  energyMax = artCount * 4.8 * 1.5 + 40
  energy = energyMax
}

// ---------- Soil look ----------
const LAYERS: {to: number; c: RGB}[] = [
  {to: 0.8, c: [74, 104, 58]}, // turf
  {to: 2.2, c: [92, 64, 44]}, // topsoil
  {to: 3.6, c: [142, 84, 56]}, // clay
  {to: 5.0, c: [196, 160, 104]}, // sand
  {to: BED, c: [152, 146, 134]}, // silt
]
const BEDROCK: RGB = [64, 60, 58]
const CROP: RGB = [178, 172, 98]

function soilColor(i: number): RGB {
  const depth = z[i] + grain[i] * 0.3
  if (z[i] >= BED - 0.01) return BEDROCK
  let prev = 0
  for (let l = 0; l < LAYERS.length; l++) {
    const L = LAYERS[l]
    if (depth < L.to || l === LAYERS.length - 1) {
      const f = Math.min(1, Math.max(0, (depth - prev) / (L.to - prev)))
      let c = mix(L.c, [L.c[0] * 0.78, L.c[1] * 0.78, L.c[2] * 0.78], f)
      if (l === 0) c = mix(c, CROP, crop[i] * 0.55)
      const g = grain[i] * 14
      return [c[0] + g, c[1] + g, c[2] + g]
    }
    prev = L.to
  }
  return BEDROCK
}

// ---------- State & DOM ----------
let phase: 'dig' | 'board' = 'dig'
let busy = false
let tool: Tool = 'brush'
let down = false
let cur = {x: 0, y: 0}
let lastApplied = {x: 0, y: 0}
let flags = {dug: false, ghost: false, found: false, crackTold: false}
let boardStart = 0
let myStats: Stats | undefined
const dust: {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  c: RGB
}[] = []

const canvas = $<HTMLCanvasElement>('#cv')
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
const fit = fitCanvas(canvas, COLS, ROWS)
const hintEl = $('#hint')
const siteCanvas = document.createElement('canvas')
siteCanvas.width = COLS
siteCanvas.height = ROWS
const siteCtx = siteCanvas.getContext('2d') as CanvasRenderingContext2D
const siteImg = siteCtx.createImageData(COLS, ROWS)

function setHint(text: string) {
  if (hintEl.textContent === text) return
  hintEl.textContent = text
  hintEl.classList.add('fresh')
  setTimeout(() => hintEl.classList.remove('fresh'), 1200)
}

function setTool(t: Tool) {
  tool = t
  $('#toolBrush').setAttribute('aria-pressed', String(t === 'brush'))
  $('#toolPick').setAttribute('aria-pressed', String(t === 'pick'))
}
$('#toolBrush').onclick = () => setTool('brush')
$('#toolPick').onclick = () => setTool('pick')
$('#lift').onclick = () => void lift()

const BOARD_PX = (BOARD_W - PLATE) / 2
const BOARD_PY = 30

canvas.addEventListener('pointerdown', e => {
  if (phase === 'board') {
    describeShard(e)
    return
  }
  if (busy) return
  down = true
  cur = fit.toWorld(e)
  lastApplied = {...cur}
  canvas.setPointerCapture(e.pointerId)
})
canvas.addEventListener('pointermove', e => {
  if (down) cur = fit.toWorld(e)
})
const up = () => {
  down = false
}
canvas.addEventListener('pointerup', up)
canvas.addEventListener('pointercancel', up)

/** Tap a shard on the reconstruction board to see who recovered it. */
function describeShard(e: PointerEvent) {
  const w = fit.toWorld(e)
  const px = Math.floor(w.x - BOARD_PX)
  const py = Math.floor(w.y - BOARD_PY)
  if (px < 0 || py < 0 || px >= PLATE || py >= PLATE) return
  const s = plate.shard[py * PLATE + px]
  if (s < 0) return
  const cell = board[s]
  const n = `Shard ${s + 1}`
  if (s === mine && myStats) toast(`${n}: yours · ${myStats.grade}`, 2200)
  else if (cell?.recovered && cell.volunteer)
    toast(`${n}: recovered by a site volunteer`, 2200)
  else if (cell?.recovered)
    toast(
      `${n}: recovered by u/${cell.finder ?? 'a digger'} · ${cell.grade ?? ''}`,
      2400,
    )
  else toast(`${n}: still in the ground`, 2000)
}

// ---------- Digging ----------
let newCracks = 0
function applyTool(px: number, py: number, dt: number) {
  const T = TOOLS[tool]
  for (let y = Math.floor(py - T.r); y <= Math.ceil(py + T.r); y++)
    for (let x = Math.floor(px - T.r); x <= Math.ceil(px + T.r); x++) {
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue
      const d = Math.hypot(x + 0.5 - px, y + 0.5 - py)
      if (d > T.r) continue
      const fall = 1 - (d / T.r) ** 2
      const i = y * COLS + x
      const isArt = art[i] >= 0
      let amt = T.rate * fall * dt
      if (
        isArt &&
        tool === 'pick' &&
        fall > 0.3 &&
        z[i] >= zA[i] - 0.3 &&
        !cracked[i]
      ) {
        cracked[i] = 1
        newCracks++
      }
      if (isArt && tool === 'brush' && zA[i] - z[i] < 0.7) amt *= 0.55
      const nz = Math.min(isArt ? zA[i] : BED, z[i] + amt)
      const rem = nz - z[i]
      if (rem <= 0) continue
      const cost = rem * T.cost
      if (energy <= 0) return
      energy = Math.max(0, energy - cost)
      z[i] = nz
      if (Math.random() < rem * 2.5 && dust.length < 300) {
        dust.push({
          x: x + 0.5,
          y: y + 0.5,
          vx: (Math.random() - 0.5) * 12,
          vy: (Math.random() - 0.5) * 12 - 4,
          life: 0.6,
          c: soilColor(i),
        })
      }
    }
}

function updateDig(dt: number) {
  if (down && energy > 0) {
    const len = Math.hypot(cur.x - lastApplied.x, cur.y - lastApplied.y)
    const steps = Math.max(1, Math.ceil(len / (TOOLS[tool].r * 0.5)))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      applyTool(
        lastApplied.x + (cur.x - lastApplied.x) * t,
        lastApplied.y + (cur.y - lastApplied.y) * t,
        dt / steps,
      )
    }
    lastApplied = {...cur}
  }
  if (newCracks) {
    navigator.vibrate?.(25)
    if (!flags.crackTold) {
      flags.crackTold = true
      toast('Crack! The pick is too rough this close.')
    }
    newCracks = 0
  }
  // Contextual hints, in the order a player discovers things.
  if (!flags.dug && energy < energyMax - 6) {
    flags.dug = true
    setHint(
      'Digging costs stamina. The Pick is faster and cheaper, but rough on finds.',
    )
  }
  if (!flags.ghost || !flags.found) {
    for (let i = 0; i < N; i++) {
      if (art[i] < 0) continue
      if (!flags.ghost && zA[i] - z[i] < 0.7) {
        flags.ghost = true
        setHint('Colour is showing through the soil. Switch to the Brush.')
      }
      if (!flags.found && z[i] >= zA[i] - 0.02) {
        flags.found = true
        setHint('Glaze! Uncover the whole shard, then press Lift.')
        break
      }
    }
  }
  ;($('#energy') as HTMLElement).style.width = `${(energy / energyMax) * 100}%`
  if (energy <= 0 && phase === 'dig' && !down && !busy) {
    setHint('Out of stamina. Lifting what you found…')
    void lift()
  }
}

function digStats(): Stats {
  let exposed = 0
  let crackedN = 0
  for (let i = 0; i < N; i++) {
    if (art[i] < 0) continue
    if (z[i] >= zA[i] - 0.15) exposed++
    if (cracked[i]) crackedN++
  }
  const e = artCount ? exposed / artCount : 0
  const k = artCount ? 1 - crackedN / artCount : 1
  const q = e * k
  const grade: Grade =
    q >= 0.9
      ? 'Museum piece'
      : q >= 0.7
        ? 'Display quality'
        : q >= 0.4
          ? 'Study collection'
          : 'Fragmentary'
  return {exposed: e, intact: k, grade}
}

// ---------- Reconstruction board ----------
let boardImgs: ReturnType<typeof renderBoard> | undefined
/** Count an unsaved (logged-out/offline) dig toward this player's own board. */
let countLocalMine = false

function buildBoard(fromDig: boolean) {
  const b = plate.bbox[mine]
  boardImgs = renderBoard(plate, board, mine, (px, py, c) => {
    if (!fromDig) return c
    const cx = px - b.x0 + shardOx
    const cy = py - b.y0 + shardOy
    if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return c
    const i = cy * COLS + cx
    let out: RGB = c
    if (z[i] < zA[i] - 0.15) out = mix(out, [120, 92, 64], 0.7)
    if (cracked[i]) out = [out[0] * 0.45, out[1] * 0.45, out[2] * 0.45]
    return out
  })
}

/** Shards the crew has, split into real players and volunteers. */
function crewCounts(stats: Stats | undefined, countMine: boolean) {
  let players = 0
  let volunteers = 0
  for (const c of board) {
    if (!c.recovered) continue
    if (c.volunteer) volunteers++
    else players++
  }
  // Unsaved digs (logged out / offline) still count on the player's own board.
  if (
    countMine &&
    stats &&
    stats.exposed >= RECOVER_THRESHOLD &&
    !board[mine]?.recovered
  )
    players++
  return {players, volunteers, total: players + volunteers}
}

async function lift() {
  if (busy || phase !== 'dig') return
  busy = true
  down = false
  let stats = digStats()
  const practice = alreadyDug || liftedOnce
  let saved = false
  let flair: string | undefined

  if (canSubmit) {
    const rsp = await fetchFinish(stats)
    if (rsp) {
      saved = true
      canSubmit = false
      alreadyDug = true
      board = rsp.board
      streakNow = rsp.streak.current
      flair = rsp.flair
      // If a result was already stored, show that one, not this attempt.
      if (!rsp.saved) stats = rsp.result
    } else {
      toast('Could not save your find. Try again from the card.', 2600)
    }
  }
  liftedOnce = true
  myStats = stats
  goToBoard(true, stats, {practice, saved})
  if (flair) setTimeout(() => toast(`New flair: ${flair}`, 3000), 1800)
  void fetchGallery().then(g => {
    if (g) gallery = g.days.filter(d => d.dayKey !== dayKey)
  })
  busy = false
}

function goToBoard(
  fromDig: boolean,
  stats: Stats,
  opts: {practice: boolean; saved: boolean},
) {
  phase = 'board'
  down = false
  countLocalMine = !opts.practice
  buildBoard(fromDig)
  fit.setWorld(BOARD_W, BOARD_H)
  boardStart = performance.now() / 1000
  $('#digBar').style.visibility = 'hidden'
  setHint(`Your shard joins today's ${plate.name}.`)
  setTimeout(() => showCard(stats, opts), 1300)
}

function shareText(stats: Stats): string {
  return `Strata #${dayNo} · ${plate.name}\nShard ${mine + 1}/${SHARDS} ${GRADE_EMOJI[stats.grade] ?? ''} ${stats.grade}\nExposed ${Math.round(stats.exposed * 100)}% · Intact ${Math.round(stats.intact * 100)}%`
}

function showCard(stats: Stats, opts: {practice: boolean; saved: boolean}) {
  $('#cardTitle').textContent = `Shard ${mine + 1} of ${SHARDS}`
  $('#grade').textContent = stats.grade
  $('#cardSub').textContent =
    `Dig #${dayNo} · ${plate.name}${opts.practice ? ' · practice, not saved' : ''}`
  $('#stExposed').textContent = `${Math.round(stats.exposed * 100)}%`
  $('#stIntact').textContent = `${Math.round(stats.intact * 100)}%`
  $('#stStreak').textContent = String(streakNow)

  const c = crewCounts(stats, !opts.practice)
  let line = `The crew has ${c.total} of ${SHARDS} shards: ${c.players} dug by players, ${c.volunteers} shown by site volunteers.`
  line +=
    c.total >= SHARDS
      ? ` The ${plate.name.toLowerCase()} is whole.`
      : ` At ${SHARDS}, the ${plate.name.toLowerCase()} goes on display.`
  if (!opts.practice && stats.exposed < RECOVER_THRESHOLD)
    line = `Too little exposed to count (needs ${Math.round(RECOVER_THRESHOLD * 100)}%). ${line}`
  if (!username) line += ' Log in to save your find and keep a streak.'
  else if (!opts.saved && !alreadyDug) line += ' Your find was not saved.'
  $('#crewLine').textContent = line
  $('#card').classList.add('show')

  $<HTMLButtonElement>('#share').onclick = async () => {
    const text = shareText(stats)
    try {
      await showShareSheet({title: `Strata #${dayNo}`, text})
    } catch {
      toast((await copyText(text)) ? 'Copied' : 'Copy failed', 2000)
    }
  }
  if (!username && !opts.practice) {
    toast('Log in to save your find', 2600)
    showLoginPrompt()
  }
}

$<HTMLButtonElement>('#again').onclick = () => {
  $('#card').classList.remove('show')
  $('#digBar').style.visibility = ''
  setupSite(rngFor('strata-site', dayKey, String(Math.random())))
  flags = {dug: false, ghost: false, found: false, crackTold: false}
  phase = 'dig'
  fit.setWorld(COLS, ROWS)
  setTool('brush')
  if (canSubmit) setHint('Dig again. Press Lift to save your find.')
  else if (!username) setHint('Practice dig. Log in to save your finds.')
  else setHint('Practice dig. Your first result is saved.')
}

// ---------- Rendering ----------
function drawSite(dt: number) {
  const d = siteImg.data
  for (let i = 0; i < N; i++) {
    let c: RGB
    if (art[i] >= 0) {
      const gap = zA[i] - z[i]
      const q = art[i] * 4
      const glaze: RGB = [plate.rgba[q], plate.rgba[q + 1], plate.rgba[q + 2]]
      if (gap <= 0.02)
        c = cracked[i]
          ? [glaze[0] * 0.45, glaze[1] * 0.45, glaze[2] * 0.45]
          : glaze
      else if (gap < 0.7) c = mix(soilColor(i), glaze, (1 - gap / 0.7) * 0.4)
      else c = soilColor(i)
    } else c = soilColor(i)
    const p = i * 4
    d[p] = c[0]
    d[p + 1] = c[1]
    d[p + 2] = c[2]
    d[p + 3] = 255
  }
  siteCtx.putImageData(siteImg, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(siteCanvas, 0, 0, COLS, ROWS)

  // survey strings every 8 cells + corner stakes
  ctx.strokeStyle = 'rgba(245,235,215,0.16)'
  ctx.lineWidth = 0.12
  ctx.beginPath()
  for (let x = 8; x < COLS; x += 8) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, ROWS)
  }
  for (let y = 8; y < ROWS; y += 8) {
    ctx.moveTo(0, y)
    ctx.lineTo(COLS, y)
  }
  ctx.stroke()
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'
  ctx.lineWidth = 0.5
  ctx.strokeRect(0.25, 0.25, COLS - 0.5, ROWS - 0.5)

  // dust
  for (let k = dust.length - 1; k >= 0; k--) {
    const p = dust[k]
    p.life -= dt
    if (p.life <= 0) {
      dust.splice(k, 1)
      continue
    }
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += 20 * dt
    ctx.fillStyle = `rgba(${p.c[0] + 30},${p.c[1] + 30},${p.c[2] + 30},${p.life / 0.6})`
    ctx.fillRect(p.x, p.y, 0.6, 0.6)
  }

  if (down) {
    ctx.strokeStyle =
      tool === 'pick' ? 'rgba(255,170,120,0.9)' : 'rgba(255,245,225,0.8)'
    ctx.lineWidth = 0.25
    ctx.beginPath()
    ctx.arc(cur.x, cur.y, TOOLS[tool].r, 0, Math.PI * 2)
    ctx.stroke()
  }
}

function drawLegend(y: number) {
  const items: [string, string][] = [
    ['#d9c9a8', 'Player find'],
    ['#a8906a', 'Site volunteer'],
    ['rgba(243,234,217,0.25)', 'Still buried'],
  ]
  ctx.font = '5px system-ui, sans-serif'
  ctx.textAlign = 'start'
  let x = 8
  for (const [color, label] of items) {
    ctx.fillStyle = color
    ctx.fillRect(x, y - 4, 5, 5)
    ctx.fillStyle = 'rgba(243,234,217,0.7)'
    ctx.fillText(label, x + 7, y)
    x += 7 + ctx.measureText(label).width + 8
  }
}

function drawBoard(now: number) {
  const felt = ctx.createRadialGradient(
    BOARD_W / 2,
    BOARD_PY + 75,
    10,
    BOARD_W / 2,
    BOARD_PY + 75,
    140,
  )
  felt.addColorStop(0, '#2e2620')
  felt.addColorStop(1, '#17130f')
  ctx.fillStyle = felt
  ctx.fillRect(0, 0, BOARD_W, BOARD_H)

  ctx.fillStyle = '#f3ead9'
  ctx.font = '600 9px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.fillText(plate.name, BOARD_W / 2, 16)
  ctx.fillStyle = 'rgba(243,234,217,0.55)'
  ctx.font = '5px system-ui, sans-serif'
  ctx.fillText(`Dig #${dayNo} · reconstruction`, BOARD_W / 2, 24)

  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.beginPath()
  ctx.ellipse(
    BOARD_W / 2 + 3,
    BOARD_PY + PLATE / 2 + 5,
    R,
    R,
    0,
    0,
    Math.PI * 2,
  )
  ctx.fill()
  ctx.imageSmoothingEnabled = false
  if (boardImgs) ctx.drawImage(boardImgs.base, BOARD_PX, BOARD_PY, PLATE, PLATE)

  const t = Math.min(1, (now - boardStart) / 1.1)
  const e = 1 - (1 - t) ** 3
  ctx.save()
  ctx.globalAlpha = 0.3 + 0.7 * e
  ctx.shadowColor = 'rgba(233,196,106,0.95)'
  ctx.shadowBlur = (6 + Math.sin(now * 3) * 3) * fit.view.scale * fit.view.dpr
  if (boardImgs)
    ctx.drawImage(
      boardImgs.mine,
      BOARD_PX,
      BOARD_PY + (1 - e) * 90,
      PLATE,
      PLATE,
    )
  ctx.restore()

  // Summary, legend, past digs.
  const c = crewCounts(myStats, countLocalMine)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#f3ead9'
  ctx.font = '600 7px Georgia, serif'
  ctx.fillText(`${c.total} of ${SHARDS} shards recovered`, BOARD_W / 2, 198)
  drawLegend(208)
  if (gallery.length) {
    ctx.textAlign = 'center' // drawLegend leaves it left-aligned
    ctx.fillStyle = 'rgba(243,234,217,0.55)'
    ctx.font = '5px system-ui, sans-serif'
    ctx.fillText('PAST DIGS', BOARD_W / 2, 226)
    ctx.fillStyle = 'rgba(243,234,217,0.8)'
    ctx.font = '5.5px system-ui, sans-serif'
    gallery.slice(0, 6).forEach((g, i) => {
      ctx.fillText(
        `#${g.dayNo} ${g.name} · ${g.recovered}/${SHARDS}`,
        BOARD_W / 2,
        236 + i * 9,
      )
    })
  }
  ctx.textAlign = 'start'
}

let last = performance.now()
function frame(nowMs: number) {
  const dt = Math.min(0.05, (nowMs - last) / 1000)
  last = nowMs
  clearScreen(ctx, '#17130f')
  fit.apply(ctx)
  if (phase === 'dig') {
    updateDig(dt)
    drawSite(dt)
  } else drawBoard(nowMs / 1000)
  requestAnimationFrame(frame)
}

// ---------- Boot ----------
function useInit(init: InitRsp) {
  dayKey = init.dayKey
  username = init.username
  mine = init.myShard ?? 0
  board = init.board
  streakNow = init.streak.current
  alreadyDug = init.alreadyDug
  canSubmit = !!init.username && !init.alreadyDug
}

function useOffline() {
  const k = context.postData?.dayKey
  dayKey = isDayKey(k) ? k : utcDayKey()
  username = context.username ?? null
  mine = hashString(`guest|${context.loid ?? ''}|${dayKey}`) % SHARDS
  board = Array.from({length: SHARDS}, () => ({recovered: false}))
  canSubmit = false
  toast('Offline: this dig will not be saved', 3000)
}

async function boot() {
  const init = await fetchInit()
  if (init) useInit(init)
  else useOffline()
  dayNo = dayNumber(dayKey)
  $('#dayLabel').textContent = `Dig #${dayNo} · ${WEEKDAYS[weekday(dayKey)]}`
  plate = makePlate(dayKey)
  setupSite(rngFor('strata-site', dayKey, String(mine)))

  if (new URLSearchParams(location.search).has('debug')) {
    // Dev only: simulate a dig without waiting on frames.
    ;(window as unknown as Record<string, unknown>).__strata = {
      excavate(fraction = 0.9, crackEvery = 0) {
        let k = 0
        for (let i = 0; i < N; i++) {
          if (art[i] < 0) continue
          if (Math.random() < fraction) z[i] = zA[i]
          if (crackEvery && k++ % crackEvery === 0) cracked[i] = 1
        }
      },
      lift,
    }
  }

  const saved = init?.myResult
  if (saved) {
    myStats = saved
    goToBoard(false, saved, {practice: false, saved: true})
    void fetchGallery().then(g => {
      if (g) gallery = g.days.filter(d => d.dayKey !== dayKey)
    })
  } else {
    setHint(
      "Pale crop marks in the grass hint at what's buried. Drag to brush away the soil.",
    )
  }
  requestAnimationFrame(frame)

  // How to play: shown on first visit and behind the ? button.
  howToPlay(
    'strata',
    'Strata',
    [
      'Look for paler patches in the grass. Something may be buried underneath, but some patches are decoys.',
      'Drag on the ground to dig. The Brush is gentle and slow.',
      'The Pick is fast and uses less stamina, but it cracks the find if you hit it directly.',
      'When the glaze colour starts showing through the soil, switch to the Brush.',
      'Watch the stamina bar. When you have uncovered the whole shard, press Lift.',
      "Your shard joins today's artifact, which everyone rebuilds together. Expose at least half of it for the crew to count it.",
    ],
    'Expose as much of your shard as you can while keeping it intact.',
  )
}

void boot()

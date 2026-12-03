import {context, requestExpandedMode} from '@devvit/web/client'
import type {BoardCell, InitRsp} from '../shared/api.ts'
import {makePlate, type Plate} from '../shared/plate.ts'
import {
  dayNumber,
  isDayKey,
  PLATE,
  R,
  SHARDS,
  utcDayKey,
  WEEKDAYS,
  weekday,
} from '../shared/strata.ts'
import {renderBoard} from './board.ts'
import {fetchInit} from './fetch.ts'

const startBtn = document.getElementById('start-btn') as HTMLButtonElement
startBtn.addEventListener('click', ev => requestExpandedMode(ev, 'game'))

const kicker = document.getElementById('kicker') as HTMLElement
const artifact = document.getElementById('artifact') as HTMLElement
const countEl = document.getElementById('count') as HTMLElement
const streakEl = document.getElementById('streak') as HTMLElement
const canvas = document.getElementById('plate') as HTMLCanvasElement
const pad = 8
canvas.width = canvas.height = PLATE + pad * 2
const ctx = canvas.getContext('2d') as CanvasRenderingContext2D

let plate: Plate | undefined
let plateDay = ''

function draw(dayKey: string, cells: BoardCell[]) {
  if (plateDay !== dayKey || !plate) {
    plate = makePlate(dayKey)
    plateDay = dayKey
    artifact.textContent = plate.name
  }
  const {base} = renderBoard(plate, cells, -1)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'rgba(0,0,0,0.4)'
  ctx.beginPath()
  ctx.ellipse(
    canvas.width / 2 + 2,
    canvas.height / 2 + 4,
    R,
    R,
    0,
    0,
    Math.PI * 2,
  )
  ctx.fill()
  ctx.drawImage(base, pad, pad)
}

function head(dayKey: string) {
  kicker.textContent = `Dig #${dayNumber(dayKey)} · ${WEEKDAYS[weekday(dayKey)]}`
}

// Instant first paint from the post's own data; the real board follows.
const postDay = context.postData?.dayKey
const dayKey0 = isDayKey(postDay) ? postDay : utcDayKey()
head(dayKey0)
const empty: BoardCell[] = Array.from({length: SHARDS}, () => ({
  recovered: false,
}))
// The placeholder must never paint over a board that already arrived.
let haveBoard = false
requestAnimationFrame(() => {
  if (!haveBoard) draw(dayKey0, empty)
})

function show(init: InitRsp) {
  haveBoard = true
  head(init.dayKey)
  draw(init.dayKey, init.board)
  const d = init.diggers
  const base = `${init.recovered} of ${SHARDS} shards recovered · ${d} digger${d === 1 ? '' : 's'}`
  countEl.textContent = base
  if (init.volunteers.count > 0) {
    const small = document.createElement('small')
    small.textContent = `${init.volunteers.count} shown by site volunteers (not players)`
    countEl.append(small)
  }
  if (!init.username) streakEl.textContent = 'Log in to keep a streak'
  else if (init.streak.current > 0)
    streakEl.textContent = `Streak: ${init.streak.current} day${init.streak.current === 1 ? '' : 's'}`
  else streakEl.textContent = 'Start a streak today'
  if (init.alreadyDug) startBtn.textContent = 'View the site'
}

void fetchInit(true).then(init => {
  if (init) show(init)
  else countEl.textContent = 'The site is quiet right now. Start a dig anyway.'
})

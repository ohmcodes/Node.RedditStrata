// Takes the submission screenshots from the local mock preview with headless Edge.
// Needs: node tools/mock-server.mjs 5178 running. Usage: node tools/capture.mjs [outDir]
// Uses the Chrome DevTools Protocol over Node's built-in WebSocket; no extra deps.
import {spawn} from 'node:child_process'
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const BASE = 'http://localhost:5178'
const OUT = process.argv[2] ?? 'media'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PORT = 9333
mkdirSync(OUT, {recursive: true})
const sleep = ms => new Promise(r => setTimeout(r, ms))

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, '--no-first-run', '--hide-scrollbars', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'strata-cap-'))}`, 'about:blank'], {stdio: 'ignore'})

let targets
for (let i = 0; i < 50 && !targets; i++) {
  await sleep(200)
  targets = await fetch(`http://127.0.0.1:${PORT}/json`).then(r => r.json()).catch(() => undefined)
}
const page = targets.find(t => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise(r => ws.addEventListener('open', r, {once: true}))
let id = 0
const pending = new Map()
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
})
const send = (method, params = {}) => new Promise((res, rej) => {
  const i = ++id
  pending.set(i, m => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)))
  ws.send(JSON.stringify({id: i, method, params}))
})
const evalJs = async expr => (await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true})).result?.value

async function view(width, height, scale = 3, mobile = true) {
  await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: scale, mobile})
}
async function go(path, wait = 1200) {
  await send('Page.navigate', {url: BASE + path})
  await sleep(wait)
}
async function shot(name) {
  const {data} = await send('Page.captureScreenshot', {format: 'png'})
  writeFileSync(join(OUT, name), Buffer.from(data, 'base64'))
  console.log('saved', name)
}
const mouse = (type, x, y) => send('Input.dispatchMouseEvent', {type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1})
async function stroke(points, stepMs = 40) {
  await mouse('mousePressed', ...points[0])
  for (const p of points) { await mouse('mouseMoved', ...p); await sleep(stepMs) }
  await mouse('mouseReleased', ...points.at(-1))
}
const canvasRect = () => evalJs(`(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return {x: r.x, y: r.y, w: r.width, h: r.height} })()`)
// Zig-zag scrub across a region given as fractions of the canvas.
function scrub(r, fx0, fy0, fx1, fy1, rows = 5, perRow = 8) {
  const pts = []
  for (let k = 0; k < rows; k++) {
    const y = r.y + r.h * (fy0 + ((fy1 - fy0) * k) / (rows - 1))
    for (let j = 0; j <= perRow; j++) {
      const t = k % 2 ? 1 - j / perRow : j / perRow
      pts.push([r.x + r.w * (fx0 + (fx1 - fx0) * t), y])
    }
  }
  return pts
}

await send('Page.enable')
await send('Runtime.enable')
await go('/api/reset', 200)

// 1. Feed card (inline post size), before playing.
await view(390, 520)
await go('/splash.html')
await shot('01-feed-card.png')

// 2. First open: how-to-play panel.
await view(390, 844)
await go('/game.html?debug', 1500)
await shot('02-how-to-play.png')
await evalJs(`document.querySelector('.howto-ok')?.click()`)
await sleep(500)

// 3. Untouched site with crop marks.
await shot('03-site-crop-marks.png')

// 4. Brushing: scrub where the crop marks are strongest (find the shard area from debug data if exposed).
const r = await canvasRect()
for (let i = 0; i < 6; i++) await stroke(scrub(r, 0.3, 0.55, 0.62, 0.72, 4, 6), 70)
await shot('04-brushing.png')

// 5. Pick strokes nearby.
await evalJs(`document.querySelector('#toolPick').click()`)
await stroke(scrub(r, 0.35, 0.62, 0.65, 0.72, 3, 8), 40)
await shot('05-pick.png')

// 6. First glaze showing through.
await evalJs(`document.querySelector('#toolBrush').click(); window.__strata.excavate(0.3)`)
await sleep(400)
await shot('06-first-glaze.png')

// 7. Mostly exposed shard, a few cracks.
await evalJs(`window.__strata.excavate(0.97, 23)`)
await sleep(400)
await shot('07-shard-exposed.png')

// 8. Lift: grade card.
await evalJs(`window.__strata.lift()`)
await sleep(2500)
await shot('08-result-card.png')
await sleep(2500)
await shot('09-board-slide-in.png')

// 10. Tap a shard on the board to see its finder.
const r2 = await canvasRect()
await evalJs(`document.querySelector('#card')?.classList.remove('show')`)
await sleep(400)
void r2
await stroke([[63, 338]], 10) // a player-found shard on the left of the plate (CSS px)
await sleep(600)
await shot('10-board-shard-finder.png')

// 11. Feed card after digging (View the site, streak up).
await view(390, 520)
await go('/splash.html')
await shot('11-feed-card-after.png')

// 12. Desktop view of the expanded game.
await view(1280, 800, 2, false)
await go('/game.html', 2000)
await shot('12-desktop-board.png')

ws.close()
edge.kill()
process.exit(0)

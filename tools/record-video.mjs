// Records a ~50 s captioned demo video of the local mock preview with headless Edge + ffmpeg.
// Needs: node tools/mock-server.mjs 5178 running, ffmpeg on PATH or FFMPEG env var.
// Usage: node tools/record-video.mjs [out.mp4]
import {spawn, spawnSync} from 'node:child_process'
import {mkdtempSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const BASE = 'http://localhost:5178'
const OUT = process.argv[2] ?? 'media/strata-demo.mp4'
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PORT = 9334
const W = 390, H = 844, DSF = 1.5
const FRAMES = mkdtempSync(join(tmpdir(), 'strata-frames-'))
const sleep = ms => new Promise(r => setTimeout(r, ms))

// Overlay injected into every page: caption band, finger marker, end card.
const OVERLAY = `
(() => {
  const css = document.createElement('style');
  css.textContent = \`
  #vcap{position:fixed;left:16px;right:16px;top:96px;z-index:99999;text-align:center;pointer-events:none;
    font:600 21px/1.3 Georgia,serif;color:#f6ecd9;background:rgba(20,17,14,.82);border:1px solid rgba(232,196,110,.35);
    border-radius:14px;padding:12px 14px;opacity:0;transform:translateY(-6px);transition:opacity .35s,transform .35s}
  #vcap.on{opacity:1;transform:none}
  #vdot{position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;z-index:99998;pointer-events:none;
    background:rgba(255,248,230,.35);border:2px solid rgba(255,248,230,.85);opacity:0;transition:opacity .15s}
  #vend{position:fixed;inset:0;z-index:100000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
    background:#14110e;color:#f6ecd9;font-family:Georgia,serif;opacity:0;transition:opacity .6s;text-align:center;padding:24px}
  #vend.on{opacity:1}
  #vend h1{font-size:56px;margin:0} #vend p{margin:0;font:18px/1.4 system-ui,sans-serif;color:#cdbfa6}
  #vend b{color:#e8c46e;font-weight:600}\`;
  const add = () => {
    document.head.appendChild(css);
    const cap = Object.assign(document.createElement('div'), {id: 'vcap'});
    const dot = Object.assign(document.createElement('div'), {id: 'vdot'});
    document.body.append(cap, dot);
    const at = e => { dot.style.left = e.clientX + 'px'; dot.style.top = e.clientY + 'px'; };
    addEventListener('pointerdown', e => { at(e); dot.style.opacity = 1; }, true);
    addEventListener('pointermove', at, true);
    addEventListener('pointerup', () => { dot.style.opacity = 0; }, true);
    window.__cap = t => {
      if (!t) { cap.classList.remove('on'); return; }
      // The feed card fills the top half, so its captions sit low instead.
      const low = location.pathname.includes('splash');
      cap.style.top = low ? 'auto' : '96px'; cap.style.bottom = low ? '40px' : 'auto';
      cap.textContent = t; cap.classList.add('on');
    };
    window.__end = () => {
      const end = Object.assign(document.createElement('div'), {id: 'vend'});
      end.innerHTML = '<h1>Strata</h1><p>A daily archaeology dig on Reddit.<br>Everyone digs one shard. The subreddit rebuilds the plate.</p><p><b>developers.reddit.com/apps/strata-dig</b></p><p>Built with Devvit Web</p>';
      document.body.appendChild(end); requestAnimationFrame(() => end.classList.add('on'));
    };
  };
  if (document.body) add(); else addEventListener('DOMContentLoaded', add);
})();`

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, '--no-first-run', '--hide-scrollbars', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'strata-vid-'))}`, 'about:blank'], {stdio: 'ignore'})
setTimeout(() => { console.error('watchdog: recording stalled, giving up'); edge.kill(); process.exit(2) }, 180000)
let targets
for (let i = 0; i < 50 && !targets; i++) {
  await sleep(200)
  targets = await fetch(`http://127.0.0.1:${PORT}/json`).then(r => r.json()).catch(() => undefined)
}
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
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
const js = async expr => (await send('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true})).result?.value
const cap = t => js(`window.__cap && window.__cap(${JSON.stringify(t)})`)
const mouse = (type, x, y) => send('Input.dispatchMouseEvent', {type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1})
async function stroke(points, stepMs) {
  await mouse('mousePressed', ...points[0])
  for (const p of points) { await mouse('mouseMoved', ...p); await sleep(stepMs) }
  await mouse('mouseReleased', ...points.at(-1))
}
async function tap(x, y) { await mouse('mousePressed', x, y); await sleep(120); await mouse('mouseReleased', x, y) }
const rect = sel => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return {x: r.x, y: r.y, w: r.width, h: r.height} })()`)
const centre = async sel => { const r = await rect(sel); return [r.x + r.w / 2, r.y + r.h / 2] }
function scrub(r, fx0, fy0, fx1, fy1, rows, perRow) {
  const pts = []
  for (let k = 0; k < rows; k++) {
    const y = r.y + r.h * (fy0 + ((fy1 - fy0) * k) / Math.max(1, rows - 1))
    for (let j = 0; j <= perRow; j++) {
      const t = k % 2 ? 1 - j / perRow : j / perRow
      pts.push([r.x + r.w * (fx0 + (fx1 - fx0) * t), y])
    }
  }
  return pts
}
async function go(path, wait = 900) { await send('Page.navigate', {url: BASE + path}); await sleep(wait) }

// ---- frame recorder on its own CDP connection, so captures never queue behind input ----
const frames = []
let recording = false
const ws2 = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
await new Promise(r => ws2.addEventListener('open', r, {once: true}))
let id2 = 0
const pending2 = new Map()
ws2.addEventListener('message', ev => {
  const m = JSON.parse(ev.data)
  if (m.id && pending2.has(m.id)) { pending2.get(m.id)(m); pending2.delete(m.id) }
})
const shot = () => new Promise(res => {
  const i = ++id2
  const timer = setTimeout(() => { pending2.delete(i); res(undefined) }, 2000)
  pending2.set(i, m => { clearTimeout(timer); res(m.result?.data) })
  ws2.send(JSON.stringify({id: i, method: 'Page.captureScreenshot', params: {format: 'jpeg', quality: 85}}))
})
async function recorder() {
  while (recording) {
    const t = performance.now()
    const data = await shot()
    if (!data) { await sleep(30); continue } // mid-navigation
    const f = join(FRAMES, `f${String(frames.length).padStart(5, '0')}.jpg`)
    writeFileSync(f, Buffer.from(data, 'base64'))
    frames.push({f, t})
  }
}
const startCast = async () => {}
const goRec = go

await send('Page.enable')
await send('Runtime.enable')
await send('Page.addScriptToEvaluateOnNewDocument', {source: OVERLAY})
await send('Emulation.setDeviceMetricsOverride', {width: W, height: H, deviceScaleFactor: DSF, mobile: true})
await go('/api/reset', 200)
await go('/splash.html', 1200)

recording = true
await startCast()
const rec = recorder()
const t0 = performance.now()

// 0:00 feed card
await cap('Every day, a new plate is broken into 12 shards and buried.')
await sleep(3300)
await cap('Each player digs one shard. The subreddit rebuilds the plate.')
await sleep(2800)
await tap(...(await centre('#start-btn')))

// game opens with how-to
await goRec('/game.html?debug', 700)
await cap('Quick rules, then straight in.')
await sleep(2000)
await tap(...(await centre('.howto-ok')))
await sleep(300)

// crop marks
await cap('Crop marks hint where your shard lies. Some are decoys.')
await sleep(3000)

// brush
const r = await rect('#cv')
await cap('The Brush is slow and safe.')
for (let i = 0; i < 4; i++) await stroke(scrub(r, 0.3, 0.52, 0.6, 0.6, 3, 4), 45)

// pick
await tap(...(await centre('#toolPick')))
await cap('The Pick is fast, but it cracks the glaze near the surface.')
for (let i = 0; i < 2; i++) await stroke(scrub(r, 0.3, 0.68, 0.62, 0.74, 2, 5), 45)
await sleep(500)

// uncover with the brush (helped along so the video stays short)
await tap(...(await centre('#toolBrush')))
await cap('Switch back and uncover it. Mind your stamina.')
for (let i = 0; i < 4; i++) {
  await js('window.__strata.excavate(0.22)')
  await stroke(scrub(r, 0.2, 0.55 + i * 0.09, 0.75, 0.6 + i * 0.09, 2, 5), 35)
}
await js('window.__strata.excavate(0.96, 31)')
await sleep(1100)

// lift
await cap('Lift it and get graded.')
await tap(...(await centre('#lift')))
await sleep(3600)
await cap('Your shard slides into today\u2019s shared plate.')
await sleep(3000)
await cap('Quiet day? Volunteers fill gaps, clearly marked. Real finds replace them.')
await js(`document.querySelector('#card')?.classList.remove('show')`)
await sleep(3600)

// back to the feed
await goRec('/splash.html', 700)
await cap('Share it, post your grade in the comments, keep your streak.')
await sleep(3400)
await cap('')
await js('window.__end()')
await sleep(3800)

recording = false
await send('Page.stopScreencast').catch(() => {})
await rec
const total = (performance.now() - t0) / 1000
ws.close()
edge.kill()

// ---- encode: concat demuxer with real per-frame durations ----
const lines = []
for (let i = 0; i < frames.length; i++) {
  const d = ((frames[i + 1]?.t ?? frames[i].t + 66) - frames[i].t) / 1000
  lines.push(`file '${frames[i].f.replaceAll('\\', '/')}'`, `duration ${d.toFixed(4)}`)
}
lines.push(`file '${frames.at(-1).f.replaceAll('\\', '/')}'`)
const list = join(FRAMES, 'list.txt')
writeFileSync(list, lines.join('\n'))
console.log(`recorded ${frames.length} frames over ${total.toFixed(1)} s (${(frames.length / total).toFixed(1)} fps)`)
const ff = spawnSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
  '-vf', 'scale=-2:1920:flags=lanczos,pad=1080:1920:(ow-iw)/2:0:color=0x14110e,fps=30,format=yuv420p',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-movflags', '+faststart', OUT], {stdio: 'inherit'})
console.log(ff.status === 0 ? `saved ${OUT}` : `ffmpeg failed (${ff.status})`)
process.exit(ff.status ?? 1)

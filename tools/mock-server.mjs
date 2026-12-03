// Local preview of the built client (public/) with mocked API responses.
// For screenshots and offline UI checks only; the real server runs on Reddit.
// Usage: node tools/mock-server.mjs [port]   then open /splash.html or /game.html?debug
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname, join, normalize} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('../public/', import.meta.url))
const port = Number(process.argv[2] ?? 5178)
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.map': 'application/json', '.png': 'image/png'}

const dayKey = new Date().toISOString().slice(0, 10)
const dayNo = Math.floor((Date.parse(dayKey) - Date.parse('2026-11-11')) / 864e5) + 1
const MY = 5
// Demo board: a few real finds, some volunteers, the rest still buried.
const board = Array.from({length: 12}, () => ({recovered: false}))
const finds = {0: ['kiln_crawler', 'Museum piece'], 2: ['sherd_sorter', 'Display quality'], 3: ['trowel_and_error', 'Study collection'], 7: ['glazed_and_confused', 'Display quality'], 9: ['dig_deeper', 'Museum piece']}
for (const [i, [finder, grade]] of Object.entries(finds)) board[i] = {recovered: true, finder, grade}
for (const i of [10, 11]) board[i] = {recovered: true, volunteer: true}
let mine = null

const init = () => ({
  dayKey, dayNo, username: 'you', myShard: MY, alreadyDug: !!mine, myResult: mine,
  board, recovered: board.filter(b => b.recovered).length, diggers: 5 + (mine ? 1 : 0),
  streak: {current: mine ? 4 : 3, best: 6}, digs: mine ? 7 : 6, volunteers: {count: 2},
})
const gallery = () => ({days: Array.from({length: 6}, (_, k) => {
  const d = new Date(Date.parse(dayKey) - (k + 1) * 864e5).toISOString().slice(0, 10)
  return {dayKey: d, dayNo: dayNo - k - 1, name: ['Cobalt Dish', 'Celadon Bowl', 'Ochre Platter', 'Lapis Dish', 'Terracotta Bowl', 'Celadon Platter'][k], recovered: [12, 11, 12, 9, 12, 10][k], real: [9, 7, 10, 5, 8, 6][k]}
})})

const json = (res, body) => { res.writeHead(200, {'Content-Type': 'application/json'}); res.end(JSON.stringify(body)) }

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/api/init') return json(res, init())
  if (url.pathname === '/api/gallery') return json(res, gallery())
  if (url.pathname === '/api/finish') {
    let body = ''
    for await (const c of req) body += c
    const f = JSON.parse(body || '{}')
    mine = {exposed: f.exposed, intact: f.intact, grade: f.grade, shard: MY}
    if (f.exposed >= 0.5) board[MY] = {recovered: true, finder: 'you', grade: f.grade}
    return json(res, {result: mine, saved: true, ...init(), flair: 'Surveyor'})
  }
  if (url.pathname === '/api/reset') { mine = null; board[MY] = {recovered: false}; return json(res, {ok: true}) }
  const file = normalize(join(root, url.pathname === '/' ? 'splash.html' : url.pathname))
  if (!file.startsWith(root)) { res.writeHead(403); return res.end() }
  try {
    let data = await readFile(file)
    if (extname(file) === '.html') {
      // Stub the Devvit webview globals that Reddit injects.
      const stub = `<script>globalThis.devvit={context:{postData:{dayKey:'${dayKey}'},postId:'t3_demo',subredditName:'strata_dig_dev',appName:'strata-dig',client:undefined}};</script>`
      data = Buffer.from(data.toString('utf8').replace('<head>', `<head>${stub}`))
    }
    res.writeHead(200, {'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream'})
    res.end(data)
  } catch { res.writeHead(404); res.end('not found') }
}).listen(port, () => console.log(`mock preview on http://localhost:${port}`))

// Small DOM and canvas helpers shared by the splash and the game.

export type Fit = {
  apply(ctx: CanvasRenderingContext2D): void
  toWorld(e: {clientX: number; clientY: number}): {x: number; y: number}
  setWorld(w: number, h: number): void
  readonly view: {
    scale: number
    ox: number
    oy: number
    dpr: number
    w: number
    h: number
  }
}

/** Fits a fixed-size "world" into a responsive canvas (letterboxed, DPR-aware). */
export function fitCanvas(
  canvas: HTMLCanvasElement,
  worldW: number,
  worldH: number,
): Fit {
  const view = {scale: 1, ox: 0, oy: 0, dpr: 1, w: worldW, h: worldH}
  const resize = () => {
    const r = canvas.getBoundingClientRect()
    view.dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.max(1, Math.round(r.width * view.dpr))
    canvas.height = Math.max(1, Math.round(r.height * view.dpr))
    view.scale = Math.min(r.width / view.w, r.height / view.h)
    view.ox = (r.width - view.w * view.scale) / 2
    view.oy = (r.height - view.h * view.scale) / 2
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  return {
    view,
    apply(ctx) {
      const k = view.dpr
      ctx.setTransform(
        k * view.scale,
        0,
        0,
        k * view.scale,
        k * view.ox,
        k * view.oy,
      )
    },
    toWorld(e) {
      const r = canvas.getBoundingClientRect()
      return {
        x: (e.clientX - r.left - view.ox) / view.scale,
        y: (e.clientY - r.top - view.oy) / view.scale,
      }
    },
    setWorld(w, h) {
      view.w = w
      view.h = h
      resize()
    },
  }
}

export function clearScreen(ctx: CanvasRenderingContext2D, color: string) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.fillStyle = color
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
}

export const $ = <T extends HTMLElement = HTMLElement>(sel: string): T =>
  document.querySelector(sel) as T

export const esc = (s: string): string =>
  s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

let toastTimer = 0
export function toast(msg: string, ms = 1800) {
  const el = $('#toast')
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => el.classList.remove('show'), ms)
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/**
 * "How to play": a ? button in the header that opens a short numbered list.
 * Opens automatically the first time someone visits (localStorage flag only).
 */
export function howToPlay(
  game: string,
  title: string,
  steps: string[],
  goal: string,
) {
  const sheet = document.createElement('div')
  sheet.className = 'howto'
  sheet.setAttribute('role', 'dialog')
  sheet.setAttribute('aria-modal', 'true')
  sheet.setAttribute('aria-label', `How to play ${title}`)
  sheet.innerHTML = `
    <div class="howto-box">
      <h2>How to play ${esc(title)}</h2>
      <ol>${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      <p class="howto-goal"><b>Goal:</b> ${esc(goal)}</p>
      <button class="primary howto-ok">Got it</button>
    </div>`
  document.body.appendChild(sheet)
  const open = () => sheet.classList.add('show')
  const close = () => sheet.classList.remove('show')
  const ok = sheet.querySelector('.howto-ok') as HTMLButtonElement
  ok.onclick = close
  sheet.addEventListener('click', e => {
    if (e.target === sheet) close()
  })
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') close()
  })

  const btn = document.createElement('button')
  btn.className = 'help-btn'
  btn.textContent = '?'
  btn.setAttribute('aria-label', 'How to play')
  btn.onclick = open
  const meta = document.querySelector('.top .meta')
  if (meta) meta.after(btn)
  else document.querySelector('.top')?.appendChild(btn)

  const k = `howto:${game}`
  try {
    if (!localStorage.getItem(k)) {
      localStorage.setItem(k, '1')
      open()
    }
  } catch {
    open()
  }
}

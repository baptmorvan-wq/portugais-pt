// Dessine une fiche de révision en image PNG (canvas), dans le style de Fala :
// crème, bande d'azulejos, Sardi, typo Fredoka. Toujours en clair (lisible imprimée ou dans Photos).
import { markedParts, plain, type Fiche, type FicheBlock } from '../core/fiche'

const W = 1080
const k = W / 400
const PAD = 24 * k
const FONT = '"Fredoka Variable", ui-rounded, "SF Pro Rounded", -apple-system, system-ui, sans-serif'
const C = {
  bg: '#fff8e8',
  white: '#ffffff',
  ink: '#1b2440',
  ink2: '#5d6582',
  line: '#bba46f',
  blue: '#1f4fe0',
  blueSoft: '#e3eaff',
  sunSoft: '#fff1c4',
  sunInk: '#5a3d00',
  coral: '#c9471f',
  coralSoft: '#ffe5db',
}

type Ctx = CanvasRenderingContext2D

const font = (ctx: Ctx, weight: number, size: number) => {
  ctx.font = `${weight} ${size}px ${FONT}`
}

function rrect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath()
  const rr = Math.min(r, h / 2, w / 2)
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

/** Coupe un texte en lignes ; `indent` : place déjà prise sur la 1re ligne. */
function wrap(ctx: Ctx, text: string, maxW: number, indent = 0): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w
    const room = lines.length ? maxW : maxW - indent
    if (cur && ctx.measureText(t).width > room) {
      lines.push(cur)
      cur = w
    } else cur = t
  }
  if (cur || !lines.length) lines.push(cur)
  return lines
}

/** Taille de police la plus grande (≤ max) pour que le texte tienne dans la largeur. */
function fit(ctx: Ctx, text: string, weight: number, max: number, min: number, width: number): number {
  let s = max
  for (; s > min; s -= k / 2) {
    font(ctx, weight, s)
    if (ctx.measureText(text).width <= width) break
  }
  return s
}

/** Forme portugaise (partie entre crochets en corail), ou pointillés en version à trous. */
function drawForm(ctx: Ctx, s: string, x: number, y: number, size: number, blank: boolean, maxW: number) {
  font(ctx, 600, size)
  if (blank) {
    const w = Math.max(44 * k, Math.min(maxW, ctx.measureText(plain(s)).width))
    ctx.save()
    ctx.strokeStyle = C.line
    ctx.lineWidth = 2 * k
    ctx.lineCap = 'round'
    ctx.setLineDash([0.5, 6 * k])
    ctx.beginPath()
    ctx.moveTo(x + k, y + size * 0.15)
    ctx.lineTo(x + w, y + size * 0.15)
    ctx.stroke()
    ctx.restore()
    return
  }
  let cx = x
  for (const [t, mark] of markedParts(s)) {
    ctx.fillStyle = mark ? C.coral : C.ink
    ctx.fillText(t, cx, y)
    cx += ctx.measureText(t).width
  }
}

function azulejos(ctx: Ctx, y: number, h: number) {
  ctx.fillStyle = C.blueSoft
  ctx.fillRect(0, y, W, h)
  const t = h
  for (let x = 0; x < W + t; x += t) {
    ctx.beginPath()
    ctx.moveTo(x + t / 2, y + 1)
    ctx.lineTo(x + t - 1, y + h / 2)
    ctx.lineTo(x + t / 2, y + h - 1)
    ctx.lineTo(x + 1, y + h / 2)
    ctx.closePath()
    ctx.fillStyle = C.blue
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x + t / 2, y + h / 2, h * 0.16, 0, Math.PI * 2)
    ctx.fillStyle = C.bg
    ctx.fill()
  }
}

let sardiImg: Promise<HTMLImageElement | null> | null = null
function loadSardi(): Promise<HTMLImageElement | null> {
  sardiImg ??= new Promise((res) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = () => res(null)
    img.src = new URL('icon.svg', document.baseURI).href
  })
  return sardiImg
}

async function loadFonts() {
  try {
    await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 40px "Fredoka Variable"`, 'Aãçéô')))
  } catch {
    /* police système en secours */
  }
}

const fmtDate = (t: number) => {
  const d = new Date(t)
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Dessine un bloc à partir de y ; renvoie le y suivant. */
function block(ctx: Ctx, b: FicheBlock, y: number, blanks: boolean): number {
  const x = PAD
  const w = W - PAD * 2
  ctx.textBaseline = 'alphabetic'
  if (b.t === 'note') {
    font(ctx, 500, 16 * k)
    const lines = wrap(ctx, b.text, w - 28 * k)
    const lh = 16 * k * 1.35
    const h = lines.length * lh + 20 * k
    rrect(ctx, x, y, w, h, 16 * k, C.white)
    ctx.fillStyle = C.ink
    lines.forEach((l, i) => ctx.fillText(l, x + 14 * k, y + 10 * k + lh * (i + 0.78)))
    return y + h + 10 * k
  }
  if (b.t === 'conj') {
    const cols = b.forms.length
    const rowH = 34 * k
    const gap = 5 * k
    if (cols === 1) {
      font(ctx, 500, 16 * k)
      const labW = Math.min(w * 0.42, Math.max(...b.persons.map((p) => ctx.measureText(p).width)) + 26 * k)
      b.persons.forEach((p, i) => {
        const ry = y + i * (rowH + gap)
        rrect(ctx, x, ry, w, rowH, 12 * k, C.white)
        const s = fit(ctx, p, 500, 16 * k, 11 * k, labW - 18 * k)
        font(ctx, 500, s)
        ctx.fillStyle = C.ink2
        ctx.fillText(p, x + 12 * k, ry + rowH * 0.66)
        const f = b.forms[0][i] ?? ''
        const fs = fit(ctx, plain(f), 600, 19 * k, 12 * k, w - labW - 16 * k)
        drawForm(ctx, f, x + labW, ry + rowH * 0.68, fs, blanks, w - labW - 16 * k)
      })
      return y + b.persons.length * (rowH + gap) + 7 * k
    }
    const pronW = 58 * k
    const colW = (w - pronW) / cols
    font(ctx, 600, 13 * k)
    ctx.fillStyle = C.ink2
    b.heads.forEach((h, c) => {
      const s = fit(ctx, h, 600, 13 * k, 9 * k, colW - 10 * k)
      font(ctx, 600, s)
      ctx.fillText(h, x + pronW + c * colW, y + 13 * k)
    })
    y += 22 * k
    b.persons.forEach((p, i) => {
      const ry = y + i * (rowH + gap)
      rrect(ctx, x, ry, w, rowH, 12 * k, C.white)
      font(ctx, 500, 15 * k)
      ctx.fillStyle = C.ink2
      ctx.fillText(p, x + 12 * k, ry + rowH * 0.66)
      for (let c = 0; c < cols; c++) {
        const f = b.forms[c]?.[i]
        if (!f) continue
        const cx = x + pronW + c * colW
        if (b.irr?.[c]?.[i]) rrect(ctx, cx - 6 * k, ry + 4 * k, colW - 4 * k, rowH - 8 * k, 9 * k, C.sunSoft)
        const fs = fit(ctx, plain(f), 600, 18 * k, 11 * k, colW - 14 * k)
        drawForm(ctx, f, cx, ry + rowH * 0.68, fs, blanks, colW - 14 * k)
      }
    })
    return y + b.persons.length * (rowH + gap) + 7 * k
  }
  if (b.t === 'grid') {
    const gap = 7 * k
    const cw = (w - gap) / 2
    const ch = 50 * k
    b.cells.forEach((cell, i) => {
      const cx = x + (i % 2) * (cw + gap)
      const cy = y + Math.floor(i / 2) * (ch + gap)
      rrect(ctx, cx, cy, cw, ch, 14 * k, C.white)
      const ls = fit(ctx, cell.l, 500, 13 * k, 9 * k, cw - 22 * k)
      font(ctx, 500, ls)
      ctx.fillStyle = C.ink2
      ctx.fillText(cell.l, cx + 11 * k, cy + 19 * k)
      const fs = fit(ctx, plain(cell.pt), 600, 18 * k, 10 * k, cw - 22 * k)
      drawForm(ctx, cell.pt, cx + 11 * k, cy + 40 * k, fs, blanks, cw - 22 * k)
    })
    return y + Math.ceil(b.cells.length / 2) * (ch + gap) + 5 * k
  }
  if (b.t === 'ex') {
    const inner = w - 28 * k
    font(ctx, 700, 17 * k)
    const ptLines = blanks ? [] : wrap(ctx, b.pt, inner)
    font(ctx, blanks ? 600 : 400, blanks ? 16 * k : 13 * k)
    const frLines = b.fr ? wrap(ctx, b.fr, inner) : []
    const lhPt = 17 * k * 1.3
    const lhFr = (blanks ? 16 : 13) * k * 1.35
    const h = 20 * k + ptLines.length * lhPt + frLines.length * lhFr + (blanks ? 26 * k : 2 * k)
    rrect(ctx, x, y, w, h, 16 * k, C.sunSoft)
    let ty = y + 10 * k
    font(ctx, 700, 17 * k)
    ctx.fillStyle = C.ink
    for (const l of ptLines) {
      ctx.fillText(l, x + 14 * k, ty + lhPt * 0.78)
      ty += lhPt
    }
    font(ctx, blanks ? 600 : 400, blanks ? 16 * k : 13 * k)
    ctx.fillStyle = blanks ? C.ink : C.sunInk
    for (const l of frLines) {
      ctx.fillText(l, x + 14 * k, ty + lhFr * 0.78)
      ty += lhFr
    }
    if (blanks) drawForm(ctx, b.pt, x + 14 * k, ty + 16 * k, 17 * k, true, inner)
    return y + h + 10 * k
  }
  // Piège : caché dans la version à trous (il donnerait les réponses).
  if (blanks) return y
  const inner = w - 28 * k
  font(ctx, 700, 15 * k)
  const lab = 'Piège : '
  const labW = ctx.measureText(lab).width
  font(ctx, 400, 15 * k)
  const lines = wrap(ctx, b.text, inner, labW)
  const lh = 15 * k * 1.35
  const h = lines.length * lh + 18 * k
  rrect(ctx, x, y, w, h, 16 * k, C.coralSoft)
  font(ctx, 700, 15 * k)
  ctx.fillStyle = C.coral
  ctx.fillText(lab, x + 14 * k, y + 9 * k + lh * 0.78)
  font(ctx, 400, 15 * k)
  ctx.fillStyle = C.ink
  lines.forEach((l, i) => ctx.fillText(l, x + 14 * k + (i ? 0 : labW), y + 9 * k + lh * (i + 0.78)))
  return y + h + 10 * k
}

/** Dessine la fiche sur un canvas (hauteur selon le contenu). */
export async function drawFiche(f: Fiche, blanks = false): Promise<HTMLCanvasElement> {
  await loadFonts()
  const sardi = await loadSardi()
  const draft = document.createElement('canvas')
  draft.width = W
  draft.height = 4000
  const ctx = draft.getContext('2d')!
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, W, draft.height)
  const band = 18 * k
  azulejos(ctx, 0, band)

  let y = band + 22 * k
  if (sardi) {
    ctx.save()
    const s = 64 * k
    ctx.translate(W - PAD - s / 2 + 8 * k, band + 14 * k + s / 2)
    ctx.rotate((8 * Math.PI) / 180)
    ctx.drawImage(sardi, -s / 2, -s / 2, s, s)
    ctx.restore()
  }
  const textW = W - PAD * 2 - 76 * k
  font(ctx, 600, 12 * k)
  ;(ctx as Ctx & { letterSpacing?: string }).letterSpacing = `${k}px`
  ctx.fillStyle = C.ink2
  ctx.fillText((blanks ? `${f.kicker} · à trous` : f.kicker).toUpperCase(), PAD, y + 10 * k)
  ;(ctx as Ctx & { letterSpacing?: string }).letterSpacing = '0px'
  y += 16 * k
  const ts = fit(ctx, f.title, 700, 30 * k, 24 * k, textW)
  font(ctx, 700, ts)
  ctx.fillStyle = C.ink
  for (const l of wrap(ctx, f.title, textW)) {
    ctx.fillText(l, PAD, y + ts * 0.9)
    y += ts * 1.08
  }
  if (f.sub) {
    font(ctx, 400, 15 * k)
    ctx.fillStyle = C.ink2
    for (const l of wrap(ctx, f.sub, textW)) {
      ctx.fillText(l, PAD, y + 17 * k)
      y += 15 * k * 1.3
    }
    y += 4 * k
  }
  y = Math.max(y + 14 * k, band + 96 * k)
  for (const b of f.blocks) y = block(ctx, b, y, blanks)

  y += 14 * k
  font(ctx, 400, 12 * k)
  ctx.fillStyle = C.ink2
  ctx.fillText(`Fala · ${fmtDate(f.createdAt)}`, PAD, y + 12 * k)
  const right = blanks ? 'Récite, puis vérifie' : 'Récite sans regarder'
  ctx.fillText(right, W - PAD - ctx.measureText(right).width, y + 12 * k)
  const H = Math.ceil(y + 30 * k)

  const out = document.createElement('canvas')
  out.width = W
  out.height = H
  out.getContext('2d')!.drawImage(draft, 0, 0)
  return out
}

export async function ficheBlob(f: Fiche, blanks = false): Promise<Blob> {
  const c = await drawFiche(f, blanks)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Image impossible'))), 'image/png'))
}

/** Nom de fichier lisible : fiche-vir-au-passe.png */
export function ficheFileName(f: Fiche, blanks = false): string {
  const slug = f.title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return `fiche-${slug || 'fala'}${blanks ? '-a-trous' : ''}.png`
}

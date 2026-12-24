import { channels, color, rgb, type Color } from '../core/color'
import type { Atlas } from '../gpu/atlas'
import { KIND, NO_CLIP, type Quads, type Rect } from '../gpu/quads'
import { Shader } from '../gpu/shader'
import type { Focus, InkInput } from './focus'
import { Input, Picture, Text, type UINode } from './node'
import { edges, P, paintColor } from './style'
import { measure, type Font } from './text'

const INK = rgb(0, 0, 0)
const FOCUS_RING = rgb(90, 160, 255)
const baselines = new Map<string, number>()

/** How far a line starts from the left edge of its text element. */
export const lineOffset = (n: Text, width: number): number =>
  n.style.textAlign === 'center' ? (n.size[0] - width) / 2 : n.style.textAlign === 'right' ? n.size[0] - width : 0

/** Write the UI as quads in device pixels. Returns false if the atlas ran out of room. */
export function paintUI(root: UINode, quads: Quads, atlas: Atlas, dpr: number, inputs: Focus | InkInput): boolean {
  const focus = typeof inputs === 'function' ? null : inputs
  let fits = true
  const snap = (v: number) => Math.round(v * dpr)

  const rings: (() => void)[] = []
  const baseline = (font: Font): number => {
    const key = JSON.stringify(font)
    let base = baselines.get(key)
    if (base === undefined) baselines.set(key, (base = measure().baseline(font)))
    return base
  }

  /** The text and caret of an input. In browsers the input shows its own. */
  const typed = (n: Input, x: number, y: number, clip: Rect, alpha: number, ink: Color, focus: Focus): void => {
    const [top, right, , left] = edges(n.style.padding)
    const value = n.value.peek()
    const shown = value || n.hint
    const [r, g, b, a] = channels(ink)
    const tint = rgb(r, g, b, a * alpha * (value ? 1 : 0.5))
    const inside: Rect = [Math.max(clip[0], snap(x + left)), clip[1], Math.min(clip[2], snap(x + n.size[0] - right)), clip[3]]
    const before = focus.node === n ? measure().width(value.slice(0, focus.caret), n.font) : 0
    // Keep the caret in view.
    const start = x + left - Math.max(0, before + 2 - (n.size[0] - left - right))
    const s = shown ? atlas.get(shown, n.font, dpr, r * 0.3 + g * 0.6 + b * 0.1 < 128) : null
    if (shown && !s) fits = false
    if (s) {
      quads.add(s.image ? KIND.image : KIND.mask, snap(start) - s.originX + s.width / 2, snap(y + top + baseline(n.font)) - s.originY + s.height / 2,
        s.width / 2, s.height / 2, tint, inside, 0, 0, 0, 0, 0, tint, 0, [s.u, s.v, s.u + s.width, s.v + s.height])
    }
    if (focus.node === n) {
      const height = n.font.size * 1.2
      quads.add(KIND.shape, snap(start + before) + dpr / 2, snap(y + top + n.font.line / 2), dpr / 2, height * dpr / 2, rgb(r, g, b, a * alpha), clip)
    }
  }

  const visit = (n: UINode, ox: number, oy: number, clip: Rect, opacity: number, inherited: Color): void => {
    const v = n.paint
    const x = ox + n.pos[0]
    const y = oy + n.pos[1]
    const alpha = opacity * v[P.opacity]
    if (alpha <= 0) return
    const left = snap(x), top = snap(y), right = snap(x + n.size[0]), bottom = snap(y + n.size[1])
    const ink = n.style.color === undefined && v[19] === 0 ? inherited : paintColor(v, 4)
    const cx = (left + right) / 2, cy = (top + bottom) / 2, hx = (right - left) / 2, hy = (bottom - top) / 2
    const radius = v[P.radius] * dpr

    const shadow = paintColor(v, 3, alpha)
    if (shadow >>> 24) {
      const dx = v[P.shadowX] * dpr, dy = v[P.shadowY] * dpr
      quads.add(KIND.shadow, cx + dx, cy + dy, hx, hy, shadow, clip, radius, 0, 0, 0, v[P.shadowBlur] * dpr, shadow, 0, [dx, dy, 0, 0])
    }
    const from = paintColor(v, 0, alpha), to = paintColor(v, 1, alpha), border = paintColor(v, 2, alpha)
    const borderWidth = v[P.borderWidth] * dpr
    if ((from | to) >>> 24 || (borderWidth > 0 && border >>> 24)) {
      quads.add(KIND.shape, cx, cy, hx, hy, from, clip, radius, border, borderWidth, 0, 0, to, v[P.angle] * Math.PI / 180, undefined,
        n.style.fill instanceof Shader ? n.style.fill : null)
    }

    if (n instanceof Picture) {
      const [u0, v0, u1, v1] = n.sheet.rect(n.frame)
      quads.add(KIND.sprite, cx, cy, hx, hy, rgb(255, 255, 255, alpha), clip, 0, 0, 0, 0, 0, 0, n.sheet.smooth ? 1 : 0, [u0, v0, u1, v1], null, n.sheet)
      return
    }
    if (n instanceof Text) {
      const inkOf = channels(ink)
      const plain = rgb(inkOf[0], inkOf[1], inkOf[2], inkOf[3] * alpha)
      const base = baseline(n.font)
      const [top, right, , left] = edges(n.style.padding)
      n.lines.forEach((line, i) => {
        const lineTop = y + top + i * n.font.line
        if (snap(lineTop + n.font.line) < clip[1] || snap(lineTop) > clip[3]) return
        const lx = x + left + lineOffset(n, line.width + left + right)
        const by = snap(lineTop + base)
        for (const run of line.runs) {
          const own = run.mark?.color
          const [r, g, b, a] = own === undefined ? inkOf : channels(color(own))
          const tint = own === undefined ? plain : rgb(r, g, b, a * alpha)
          const s = atlas.get(run.text, run.mark?.font ?? n.font, dpr, r * 0.3 + g * 0.6 + b * 0.1 < 128)
          if (!s) { fits = false; continue }
          const gx = snap(lx + run.x) - s.originX + s.width / 2
          const gy = by - s.originY + s.height / 2
          quads.add(s.image ? KIND.image : KIND.mask, gx, gy, s.width / 2, s.height / 2, tint, clip, 0, 0, 0, 0, 0, tint, 0,
            [s.u, s.v, s.u + s.width, s.v + s.height])
        }
      })
      return
    }
    if (focus?.visible && focus.node === n && n.base.focus === undefined) {
      const gap = 3 * dpr
      rings.push(() => quads.add(KIND.shape, cx, cy, hx + gap, hy + gap, 0, clip, radius + gap, FOCUS_RING, 2 * dpr))
    }
    if (n instanceof Input) {
      if (typeof inputs !== 'function') return typed(n, x, y, clip, alpha, ink, inputs)
      const [r, g, b, a] = channels(ink)
      return inputs(n, `rgb(${r} ${g} ${b} / ${a * alpha})`)
    }
    if (n.style.scroll) {
      const inside: Rect = [Math.max(clip[0], left), Math.max(clip[1], top), Math.min(clip[2], right), Math.min(clip[3], bottom)]
      for (const c of n.items()) visit(c, x, y - n.scrollY, inside, alpha, ink)
    } else for (const c of n.items()) visit(c, ox, oy, clip, alpha, ink)
  }
  visit(root, 0, 0, NO_CLIP, 1, INK)
  // Last, so that neighbours do not cover them.
  for (const ring of rings) ring()
  return fits
}

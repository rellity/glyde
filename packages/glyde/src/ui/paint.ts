import { channels, color, rgb, type Color } from '../core/color'
import type { Atlas } from '../gpu/atlas'
import { KIND, NO_CLIP, type Quads, type Rect } from '../gpu/quads'
import { Shader } from '../gpu/shader'
import type { Focus, InkInput } from './focus'
import { Input, Picture, Text, type UINode } from './node'
import { edges, type Edges, P, paintColor, Slice } from './style'
import { measure, type FontSpec } from './text'

const INK = rgb(0, 0, 0)
const FOCUS_RING = rgb(90, 160, 255)
const baselines = new Map<string, number>()

/** How far a line starts from the left edge of its text element. */
export const lineOffset = (n: Text, width: number): number =>
  n.style.textAlign === 'center' ? (n.size[0] - width) / 2 : n.style.textAlign === 'right' ? n.size[0] - width : 0

/** The nine parts of a Slice, on whole pixels so that nothing shows between them. */
function nine(quads: Quads, { sheet, edges: [t, r, b, l], scale, frame }: Slice, left: number, top: number, right: number, bottom: number, tint: Color, clip: Rect, dpr: number): void {
  if (!sheet.width) return
  const [u0, v0, u3, v3] = sheet.rect(frame)
  // In a box that is too small for them, the corners shrink.
  const size = scale * dpr * Math.min(1, (right - left) / Math.max(1e-6, (l + r) * scale * dpr), (bottom - top) / Math.max(1e-6, (t + b) * scale * dpr))
  const xs = [left, left + Math.round(l * size), 0, right], ys = [top, top + Math.round(t * size), 0, bottom]
  // Rounded away from each other, the corners of a tiny box could overlap.
  xs[2] = Math.max(xs[1], right - Math.round(r * size)); ys[2] = Math.max(ys[1], bottom - Math.round(b * size))
  const us = [u0, u0 + l, u3 - r, u3], vs = [v0, v0 + t, v3 - b, v3]
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) {
    const w = xs[x + 1] - xs[x], h = ys[y + 1] - ys[y]
    if (w <= 0 || h <= 0 || us[x + 1] <= us[x] || vs[y + 1] <= vs[y]) continue
    quads.add(KIND.sprite, xs[x] + w / 2, ys[y] + h / 2, w / 2, h / 2, tint, clip, 0, 0, 0, 0, 0, 0, sheet.smooth ? 1 : 0, [us[x], vs[y], us[x + 1], vs[y + 1]], null, sheet)
  }
}

/** Write the UI as quads in device pixels. Returns false if the atlas ran out of room. */
export function paintUI(root: UINode, quads: Quads, atlas: Atlas, dpr: number, inputs: Focus | InkInput, safe?: Edges): boolean {
  const focus = typeof inputs === 'function' ? null : inputs
  let fits = true
  const snap = (v: number) => Math.round(v * dpr)

  const rings: (() => void)[] = []
  const baseline = (font: FontSpec): number => {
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
    const s = shown ? atlas.get(shown, n.font, dpr, tint) : null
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
    let left = snap(x), top = snap(y), right = snap(x + n.size[0]), bottom = snap(y + n.size[1])
    // What covers everything, such as the shade behind a menu, does so behind the camera as well.
    if (safe && left <= snap(safe[3]) && top <= snap(safe[0]) && right >= snap(root.size[0] - safe[1]) && bottom >= snap(root.size[1] - safe[2])) {
      left = Math.min(left, 0); top = Math.min(top, 0); right = Math.max(right, snap(root.size[0])); bottom = Math.max(bottom, snap(root.size[1]))
    }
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
    const { fill } = n.style
    if (fill instanceof Slice) {
      if (from >>> 24) nine(quads, fill, left, top, right, bottom, from, clip, dpr)
      if (borderWidth > 0 && border >>> 24) quads.add(KIND.shape, cx, cy, hx, hy, 0, clip, radius, border, borderWidth)
    } else if ((from | to) >>> 24 || (borderWidth > 0 && border >>> 24)) {
      quads.add(KIND.shape, cx, cy, hx, hy, from, clip, radius, border, borderWidth, 0, 0, to, v[P.angle] * Math.PI / 180, undefined,
        fill instanceof Shader ? fill : null)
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
          const s = atlas.get(run.text, run.mark?.font ?? n.font, dpr, tint)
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
  /** Colors go down from parents, also to what lies over them. */
  const inkOf = (n: UINode | null): Color => {
    for (; n; n = n.parent) if (n.style.color !== undefined) return paintColor(n.paint, 4)
    return INK
  }
  const showRings = () => { for (const ring of rings.splice(0)) ring() }
  const { layers } = root
  root.layers = []
  visit(root, 0, 0, NO_CLIP, 1, INK)
  root.layers = layers
  // Last, so that neighbours do not cover them.
  showRings()
  for (const l of layers) { visit(l, 0, 0, NO_CLIP, 1, inkOf(l.parent)); showRings() }
  return fits
}

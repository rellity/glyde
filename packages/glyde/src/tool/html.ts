// Turns an interface into HTML that needs no script. Its layout was modelled on
// flex boxes, so real ones put everything in the same place, on any screen.

import { faceOf, type Font } from '../font'
import { channels, color, type Color, type ColorInput } from '../core/color'
import { Shader } from '../gpu/shader'
import type { Sheet } from '../gpu/sheet'
import { Box, Button, Input, Picture, Text, type UINode } from '../ui/node'
import { edges, Slice, type Style } from '../ui/style'

const n = (v: number) => String(+v.toFixed(2))
const css = (c: Color) => { const [r, g, b, a] = channels(c); return `rgb(${r} ${g} ${b}${a < 1 ? ` / ${+a.toFixed(3)}` : ''})` }
const paint = (c: ColorInput) => (typeof c === 'number' ? css(c) : c)
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

export class HtmlWriter {
  /** What HTML cannot show. */
  readonly missing = new Set<string>()
  readonly fonts = new Set<Font>()
  /** `address` says where the page finds an image. */
  constructor(private address: (url: string) => string) {}

  /** After a layout, which rounds the height of lines in a way that CSS does not. */
  write(root: Box): string { return root.items().map((c) => this.node(c, 'stack', 'column')).join('') }

  private family(font: Font | string): string {
    if (typeof font === 'string') return font
    this.fonts.add(font)
    return font.family
  }

  private picture(sheet: Sheet, w: number, h: number): string {
    const url = `url(${this.address(sheet.url)})`
    const size = `${n(sheet.width * w / sheet.frameWidth)}px ${n(sheet.height * h / sheet.frameHeight)}px`
    return `background:${url} 0 0/${size}${sheet.smooth ? '' : ';image-rendering:pixelated'}`
  }

  private node(node: UINode, inside: string, across: string): string {
    const s: Style = node.style
    const rules: string[] = []
    const direction = s.direction ?? 'column'
    const stacked = inside === 'stack'
    const main = across === 'row' ? 'width' : 'height'
    for (const axis of ['width', 'height'] as const) {
      const size = s[axis] ?? 'fit'
      const along = !stacked && axis === main
      if (typeof size === 'number') rules.push(`${axis}:${n(size)}px`, ...(along ? ['flex-shrink:0'] : []))
      else if (size.endsWith('%')) rules.push(`${axis}:${size}`)
      else if (size === 'grow') rules.push(along ? 'flex:1 1 0' : stacked ? `${axis}:100%` : 'align-self:stretch')
    }
    if (stacked) {
      const place = s.place ?? 'top-left'
      const of = (low: string, high: string) => (place.includes(low) ? 'start' : place.includes(high) ? 'end' : 'center')
      rules.push('grid-area:1/1', `justify-self:${of('left', 'right')}`, `align-self:${of('top', 'bottom')}`)
    }
    for (const [name, value] of [['min-width', s.minWidth], ['max-width', s.maxWidth], ['min-height', s.minHeight], ['max-height', s.maxHeight]] as const) if (value !== undefined) rules.push(`${name}:${n(value)}px`)
    if (s.padding) rules.push(`padding:${edges(s.padding).map((v) => `${n(v)}px`).join(' ')}`)
    if (s.font) rules.push(`font-family:${this.family(s.font)}`)
    if (s.size !== undefined) rules.push(`font-size:${n(s.size)}px`)
    if (s.weight !== undefined && !(node instanceof Text)) rules.push(`font-weight:${s.weight}`)
    if (s.letterSpacing !== undefined) rules.push(`letter-spacing:${n(s.letterSpacing)}px`)
    if (s.color !== undefined) rules.push(`color:${paint(s.color)}`)
    if (s.textAlign) rules.push(`text-align:${s.textAlign}`)
    const { fill } = s
    if (fill instanceof Shader) this.missing.add('boxes with a shader')
    else if (fill instanceof Slice) {
      const { sheet, edges: [t, r, b, l], scale, tint } = fill
      if (sheet.frameWidth !== sheet.width || sheet.frameHeight !== sheet.height || color(tint) !== 0xffffffff) this.missing.add('slices with a tint or several frames')
      else rules.push('border:0 solid', `border-image:url(${this.address(sheet.url)}) ${t} ${r} ${b} ${l} fill/${[t, r, b, l].map((v) => `${n(v * scale)}px`).join(' ')}`, ...(sheet.smooth ? [] : ['image-rendering:pixelated']))
    } else if (typeof fill === 'object') rules.push(`background:linear-gradient(${n(fill.angle + 90)}deg,${css(fill.from)},${css(fill.to)})`)
    else if (fill !== undefined) rules.push(`background:${paint(fill)}`)
    if (s.radius) rules.push(`border-radius:${n(s.radius)}px`)
    const shadows = [
      ...(s.border?.width ? [`inset 0 0 0 ${n(s.border.width)}px ${paint(s.border.color)}`] : []),
      ...(s.shadow ? [`${n(s.shadow.x ?? 0)}px ${n(s.shadow.y ?? 0)}px ${n(s.shadow.blur ?? 0)}px ${paint(s.shadow.color)}`] : []),
    ]
    if (shadows.length) rules.push(`box-shadow:${shadows.join()}`)
    if (s.opacity !== undefined) rules.push(`opacity:${n(s.opacity)}`)

    if (node instanceof Input) { this.missing.add('text fields'); return '' }
    if (node instanceof Picture) {
      const { sheet } = node
      const w = typeof s.width === 'number' ? s.width : sheet.frameWidth, h = typeof s.height === 'number' ? s.height : sheet.frameHeight
      const [u, v] = sheet.rect(node.frame)
      rules.push(this.picture(sheet, w, h), `background-position:${n(-u * w / sheet.frameWidth)}px ${n(-v * h / sheet.frameHeight)}px`)
      return `<div style="${escape(rules.join(';'))}"></div>`
    }
    if (node instanceof Text) {
      const inner = node.spans?.map((p) => {
        if (typeof p === 'string') return escape(p)
        const look = [
          p.font && `font-family:${this.family(p.font)}`, p.size !== undefined && `font-size:${n(p.size)}px`, (p.font || p.weight !== undefined) && `font-weight:${faceOf(p.font, p.weight, node.font).weight}`,
          p.letterSpacing !== undefined && `letter-spacing:${n(p.letterSpacing)}px`, p.color !== undefined && `color:${paint(p.color)}`, 'line-height:0',
        ].filter(Boolean).join(';')
        return `<span style="${escape(look)}">${escape(p.text)}</span>`
      }).join('') ?? escape(node.text)
      return `<div style="${escape(['white-space:pre-wrap', `line-height:${node.font.line}px`, `font-weight:${node.font.weight}`, ...rules].join(';'))}">${inner}</div>`
    }
    if (s.scroll) rules.push('overflow:hidden')
    if (direction === 'stack') rules.push('display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr)')
    else {
      rules.push(`display:flex;flex-direction:${direction}`, `align-items:${s.align === 'center' ? 'center' : s.align === 'end' ? 'flex-end' : s.align === 'stretch' ? 'stretch' : 'flex-start'}`)
      if (s.justify && s.justify !== 'start') rules.push(`justify-content:${s.justify === 'between' ? 'space-between' : s.justify === 'end' ? 'flex-end' : 'center'}`)
      if (s.gap) rules.push(`gap:${n(s.gap)}px`)
    }
    if (node instanceof Button && node.range) {
      // Its parts are where the layout has put them, which no style says.
      const [track, bar, knob] = node.items(), at = n(node.range.at()), wide = `(100% - ${n(knob.size[0])}px)*${at}`
      const put = (part: UINode, more: string) => this.node(part, 'stack', 'row').replace('style="', `style="${more};`)
      const moved = put(bar, '').replace('width:0px', `width:calc(${wide} + ${n(knob.size[0] / 2)}px)`)
      return `<div style="${escape(rules.join(';'))}">${put(track, '')}${moved}${put(knob, `margin-left:calc(${wide})`)}</div>`
    }
    return `<div style="${escape(rules.join(';'))}">${node.items().map((c) => this.node(c, direction === 'stack' ? 'stack' : 'flex', direction)).join('')}</div>`
  }
}

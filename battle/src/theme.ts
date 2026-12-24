import { gradient, rgb, style } from 'glyde'
import type { StatusName } from './data'

export const window = style({
  fill: gradient(90, '#2b3f94f2', '#141c4cf2'), radius: 8, border: { width: 2, color: '#d7def5' }, padding: 10,
  shadow: { y: 3, blur: 10, color: '#00000070' }, color: '#f3f5ff', size: 15, lineHeight: 1.35,
})
export const entry = style({
  padding: [5, 10], radius: 5, justify: 'between', gap: 14, transition: 0.08, width: 'grow',
  hover: { fill: '#ffffff26' }, focus: { fill: '#ffffff3d' }, press: { fill: '#ffffff14' }, disabled: { opacity: 0.4 },
})
export const small = style({ size: 12, color: '#b9c4ee' })
export const chip = style({
  padding: [5, 9], radius: 6, size: 13, weight: 600, fill: '#141c4cd9', color: '#f3f5ff', border: { width: 1, color: '#d7def580' }, transition: 0.1,
  hover: { fill: '#2b3f94' }, focus: { border: { width: 1, color: '#fff' } },
})
export const statusColor: Record<StatusName, string & `#${string}`> = { burn: '#ff8a4a', poison: '#b67cf0', guard: '#8fb8ff', haste: '#ffe066', slow: '#a8b0c0' }
export const ink = { damage: rgb(255, 255, 255), heal: rgb(140, 245, 160), mana: rgb(130, 190, 255), weak: rgb(255, 214, 90), dark: rgb(20, 16, 34) }

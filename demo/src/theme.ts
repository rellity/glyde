import { gradient, style } from 'glyde'

export const panel = style({
  padding: 16, gap: 10, radius: 14, fill: '#141a2ae6', border: { width: 1, color: '#ffffff1f' },
  shadow: { y: 8, blur: 28, color: '#00000080' }, color: '#e6ebf7',
})
export const title = style({ size: 22, weight: 700, lineHeight: 1.25 })
export const muted = style({ size: 14, color: '#9fabc7' })
export const control = style({
  padding: [9, 14], radius: 9, size: 14, weight: 600, color: '#e6ebf7', fill: '#2a3350', transition: 0.15,
  hover: { fill: '#3a4670' }, press: { fill: '#202842' }, disabled: { opacity: 0.4 },
})
export const primary = style(control, {
  fill: gradient(90, '#6d8dff', '#4a63f0'), color: '#fff',
  hover: { fill: gradient(90, '#86a2ff', '#5d76ff') }, press: { fill: gradient(90, '#4a63f0', '#3d53d0') },
})
export const field = style({
  width: 'grow', padding: [9, 12], radius: 9, size: 14, fill: '#0b0f1a', color: '#fff', transition: 0.15,
  border: { width: 1, color: '#ffffff26' }, focus: { border: { width: 1, color: '#6d8dff' } },
})

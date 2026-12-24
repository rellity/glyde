import { style } from 'glyde'

export const MONO = 'ui-monospace, "Cascadia Mono", Consolas, Menlo, "Liberation Mono", monospace'
export const STAGE = '#2340ff' as const
export const ink = { text: '#15171c', quiet: '#5b606c', keyword: '#1f38e0', string: '#a23c00', number: '#8a2be2', comment: '#6b7280' } as const

export const sheet = style({ fill: '#ffffff', color: ink.text, size: 17, lineHeight: 1.6 })
export const quiet = style({ size: 14, color: ink.quiet, lineHeight: 1.45 })
export const navLink = style({
  width: 'grow', justify: 'start', padding: [6, 10], radius: 7, size: 15, lineHeight: 1.35, color: ink.text, transition: 0.1,
  hover: { fill: '#eef0f6' }, press: { fill: '#e2e5ef' },
})
export const here = style({ fill: STAGE, color: '#ffffff', weight: 600, hover: { fill: '#1c35e0' }, press: { fill: '#182dbd' } })
export const field = style({
  width: 'grow', padding: [8, 11], radius: 8, size: 15, fill: '#f1f2f6', color: ink.text, border: { width: 1, color: '#d5d8e2' }, transition: 0.1,
  focus: { border: { width: 2, color: STAGE }, fill: '#fff' },
})
export const code = style({ width: 'grow', fill: '#f3f4f8', radius: 10, padding: [14, 16], gap: 8 })
export const small = style({
  padding: [5, 10], radius: 7, size: 13, weight: 600, color: ink.text, fill: '#e3e6ef', transition: 0.1, hover: { fill: '#d5d9e6' }, press: { fill: '#c8cddd' },
})
export const turn = style({
  width: 'grow', padding: [12, 16], radius: 10, justify: 'start', border: { width: 1, color: '#d5d8e2' }, transition: 0.1,
  hover: { border: { width: 1, color: STAGE }, fill: '#f5f6ff' },
})
export const onStage = style(small, { color: '#fff', fill: '#1428b8', hover: { fill: '#0f1f94' }, press: { fill: '#0b1878' } })

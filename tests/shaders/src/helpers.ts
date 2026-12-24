import { hash as random, mix } from 'glyde'
export const DARK = '#102030'
const half = 1 / 2
export const wobble = (x: number, by = half * 4) => Math.sin(x * by) * half + half
export function checker(x: number, y: number): boolean { return (Math.floor(x) + Math.floor(y)) % 2 === 0 }
export const tone = (t: number) => mix(DARK, '#ffd60a', t)
export const speck = (x: number, y: number) => random(x - 5, y - 5)

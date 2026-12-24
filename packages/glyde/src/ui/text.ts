import type { ColorInput } from '../core/color'
import { platform } from '../platform'

// Measuring is left to the platform. In browsers that makes the canvas and the DOM mirror agree.

/** All that is needed to write with a font. `Font` is one from a file. */
export interface FontSpec { family: string; size: number; weight: number; line: number; spacing: number }
/** Part of a text with its own look. */
export interface Mark { start: number; end: number; font: FontSpec; color?: ColorInput }
/** A word. `mark` is set in texts that have marks. */
export interface Run { text: string; x: number; mark?: Mark }
export interface Line { text: string; width: number; runs: Run[]; hard: boolean; /** The line cut up by marks. */ parts?: { text: string; font: FontSpec }[] }
export interface Measurer { width(text: string, font: FontSpec): number; baseline(font: FontSpec): number }

export const cssFont = (f: FontSpec, scale = 1) => `${f.weight} ${f.size * scale}px ${f.family}`

let measurer: Measurer | null = null
export const measure = (): Measurer => (measurer ??= platform().measurer())
/** Replace text measuring, for tests without a browser. */
export const setMeasurer = (m: Measurer): void => { measurer = m }

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/

/** Width of the text between two positions. */
type Ruler = (from: number, to: number) => number
const ruler = (text: string, font: FontSpec, marks: Mark[] | null): Ruler => {
  const m = measure()
  if (!marks) return (from, to) => m.width(text.slice(from, to), font)
  return (from, to) => {
    let sum = 0
    for (const k of marks) if (k.start < to && k.end > from) sum += m.width(text.slice(Math.max(from, k.start), Math.min(to, k.end)), k.font)
    return sum
  }
}

/** The longest line, and the longest word. */
export function textWidths(text: string, font: FontSpec, marks: Mark[] | null = null): [line: number, word: number] {
  const w = ruler(text, font, marks)
  const longest = (parts: RegExp) => {
    let max = 0
    for (const m of text.matchAll(parts)) max = Math.max(max, w(m.index, m.index + m[0].length))
    return max
  }
  return [longest(/[^\n]+/g), longest(/[^ \n]+/g)]
}

/** Greedy line breaking. `hard` marks lines that end at a newline in the text. */
export function breakLines(text: string, font: FontSpec, width: number, marks: Mark[] | null = null): Line[] {
  const w = ruler(text, font, marks)
  const out: Line[] = []
  let at = 0
  for (const part of text.split('\n')) {
    const end = at + part.length
    const wordEnd = (from: number) => { const i = text.indexOf(' ', from); return i < 0 || i > end ? end : i }
    let start = at
    let stop = wordEnd(at)
    while (stop < end) {
      const next = wordEnd(stop + 1)
      // The tolerance keeps text on one line in a box sized to fit it. Indentation is not a line of its own.
      if (w(start, next) > width + 0.01 && text.slice(start, stop).trim()) {
        out.push(toLine(text, start, stop, w, marks, false))
        start = stop + 1
      }
      stop = next
    }
    out.push(toLine(text, start, end, w, marks, true))
    at = end + 1
  }
  return out
}

function toLine(text: string, start: number, end: number, w: Ruler, marks: Mark[] | null, hard: boolean): Line {
  const line = text.slice(start, end)
  const runs: Run[] = []
  let left = 0
  const add = (from: number, to: number, mark?: Mark) => {
    const piece = text.slice(from, to)
    // Bidi reorders words, so those are drawn as one run.
    if (RTL.test(piece)) runs.push({ text: piece, x: left, mark })
    else {
      let at = from
      for (const word of piece.split(' ')) {
        // Measuring the prefix keeps kerning across the space.
        const stop = at + word.length
        if (word) runs.push({ text: word, x: left + (at > from ? w(from, stop) - w(at, stop) : 0), mark })
        at = stop + 1
      }
    }
    left += w(from, to)
  }
  if (!marks) {
    add(start, end)
    return { text: line, width: left, runs, hard }
  }
  const parts: Line['parts'] = []
  for (const k of marks) {
    const from = Math.max(start, k.start), to = Math.min(end, k.end)
    if (from >= to) continue
    parts.push({ text: text.slice(from, to), font: k.font })
    add(from, to, k)
  }
  return { text: line, width: left, runs, hard, parts }
}

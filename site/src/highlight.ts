import { span, type Span } from 'glyde'
import { ink, MONO } from './look'

const TOKENS = /(\/\/.*|\/\*[^]*?\*\/|^#.*)|('(?:[^'\\\n]|\\.)*'|"[^"\n]*"|`(?:[^`\\]|\\.)*`)|\b(import|export|from|default|class|extends|implements|const|let|var|function|return|yield|new|this|if|else|for|of|in|type|private|readonly|async|await|static|override|fn|true|false|null)\b|\b(\d[\d.]*)\b/gm

/** Code with colors. */
export function highlight(code: string): (string | Span)[] {
  const out: (string | Span)[] = []
  let at = 0
  for (const m of code.matchAll(TOKENS)) {
    if (m.index > at) out.push(code.slice(at, m.index))
    out.push(span(m[0], { color: m[1] ? ink.comment : m[2] ? ink.string : m[3] ? ink.keyword : ink.number }))
    at = m.index + m[0].length
  }
  if (at < code.length) out.push(code.slice(at))
  return out
}

/** Text with `code` and *strong* words. */
export const prose = (source: string): (string | Span)[] =>
  source.split(/(`[^`]+`|\*[^*]+\*)/).filter(Boolean).map((p) =>
    p[0] === '`' ? span(p.slice(1, -1), { font: MONO, size: 14.5, color: ink.keyword })
      : p[0] === '*' && p.length > 2 ? span(p.slice(1, -1), { weight: 700 }) : p)

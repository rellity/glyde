// The page with the tools. It shows what `link.ts` tells about a game, and asks
// it for things. It is docked next to the game with F1, or a page of its own.

import type { Report, Row, Tab, Value, Wish } from './link'

const CSS = `
:root { color-scheme: dark; --back: #14161d; --raised: #1f222c; --line: #2c303d; --ink: #e4e7f0; --quiet: #949bb0; --mark: #ff5adc; --live: #7aa2ff }
* { box-sizing: border-box }
body { margin: 0; height: 100vh; display: flex; flex-direction: column; background: var(--back); color: var(--ink); font: 12px/1.45 system-ui, sans-serif }
button, input, select { font: inherit; color: inherit; background: var(--raised); border: 1px solid var(--line); border-radius: 4px; padding: 3px 7px; min-width: 0 }
button { cursor: pointer; white-space: nowrap }
button:hover { border-color: var(--quiet) }
button[aria-pressed=true], [role=tab][aria-selected=true] { background: var(--live); border-color: var(--live); color: #0b1020 }
:focus-visible { outline: 2px solid var(--live); outline-offset: 1px }
header, nav { display: flex; flex-wrap: wrap; gap: 5px; padding: 7px 8px; border-bottom: 1px solid var(--line) }
nav button { border-color: transparent; background: none }
nav { justify-content: space-between } nav div { display: flex; flex-wrap: wrap }
main { flex: 1; min-height: 0; display: flex; flex-direction: column }
.list { flex: 1; overflow: auto; padding: 4px 0 }
.row { display: block; width: 100%; text-align: left; border: 0; border-radius: 0; background: none; padding: 2px 10px; overflow: hidden; text-overflow: ellipsis }
.row:hover { background: var(--raised) }
.row[aria-pressed=true] { background: #ff5adc2e; color: var(--ink); box-shadow: inset 3px 0 var(--mark) }
.row small, .quiet { color: var(--quiet) }
.detail { flex: 1.2; border-top: 1px solid var(--line) }
h2 { margin: 0; padding: 8px 10px 3px; font-size: 12px; font-weight: 600; color: var(--live) }
.field { display: grid; grid-template-columns: minmax(90px, 38%) 1fr; align-items: center; gap: 8px; padding: 1px 10px; min-height: 25px }
.field > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--quiet) }
.field > span.drag { cursor: ew-resize; touch-action: none; user-select: none }
.field input:not([type=checkbox]) { width: 100% }
.field input[type=checkbox] { justify-self: start }
.pair { display: grid; grid-template-columns: 34px 1fr; gap: 5px }
.pair input[type=color] { padding: 1px; height: 24px }
.field output { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.find { margin: 7px 8px 3px }
canvas { display: block; width: calc(100% - 20px); height: 90px; margin: 10px; background: var(--raised); border-radius: 4px }
table { width: calc(100% - 20px); margin: 0 10px 10px; border-collapse: collapse; font-variant-numeric: tabular-nums }
td, th { padding: 3px 0; border-bottom: 1px solid var(--line); text-align: left; font-weight: 400 } td:last-child { text-align: right }
.log { font: 12px/1.5 ui-monospace, Consolas, monospace } .log div { padding: 2px 10px; white-space: pre-wrap; overflow-wrap: anywhere; border-bottom: 1px solid var(--line) }
.log .error { color: #ff9aae } .log .warn { color: #ffd479 }
.empty { padding: 16px 12px; color: var(--quiet) }
`
type Props = Record<string, unknown>
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) if (k in el) (el as any)[k] = v; else el.setAttribute(k, String(v))
  el.append(...children)
  return el
}

const docked = location.search.includes('docked')
document.head.append(h('style', {}, CSS))
let socket: WebSocket | null = null
let tab: Tab = 'entities'
let last: Report | null = null
const ask = (w: Wish | { game: number }) => { if (socket?.readyState === 1) socket.send(JSON.stringify(w)) }

const pause = h('button', { onclick: () => ask({ rate: last?.paused ? 1 : 0 }) }, 'Pause')
const step = h('button', { title: 'One step of the simulation. With Shift ten', onclick: (e: MouseEvent) => ask({ step: e.shiftKey ? 10 : 1 }) }, 'Step')
const rate = h('select', { ariaLabel: 'How fast time goes', onchange: () => ask({ rate: Number(rate.value) }) }, ...['0.1', '0.25', '0.5', '1', '2', '4'].map((v) => h('option', { value: v }, `${v}×`)))
const restart = h('button', { title: 'The scene from its start', onclick: () => ask({ restart: true }) }, 'Restart')
const outlines = h('button', { title: 'What collides', onclick: () => ask({ outlines: !last?.outlines }) }, 'Outlines')
const picking = h('button', { title: 'Then click something in the game', onclick: () => { go('entities'); ask({ picking: !last?.picking }) } }, 'Pick')
const games = h('select', { ariaLabel: 'Which game', hidden: true, onchange: () => ask({ game: Number(games.value) }) })
const find = h('input', { className: 'find', type: 'search', placeholder: 'Find by name or component', ariaLabel: 'Find', oninput: () => look() })
const main = h('main')
const TABS: [Tab, string][] = [['entities', 'Entities'], ['values', 'Values'], ['scene', 'Scene'], ['speed', 'Speed'], ['log', 'Log']]
const tabs = TABS.map(([id, name]) => h('button', { role: 'tab', onclick: () => go(id) }, name))
document.body.append(
  h('header', {}, pause, step, rate, restart, outlines, picking, games),
  h('nav', {}, h('div', { role: 'tablist' }, ...tabs), ...(docked ? [h('button', { title: 'F1', onclick: () => parent.postMessage('glyde-tools', location.origin) }, 'Close')] : [])), main)
window.addEventListener('keydown', (e) => { if (e.key === 'F1' && docked) { e.preventDefault(); parent.postMessage('glyde-tools', location.origin) } })

const look = () => ask({ look: tab, find: find.value })
const rows = h('div', { className: 'list' }), detail = h('div', { className: 'list detail' }), fields = h('div', { className: 'list' }), lines = h('div', { className: 'list log' })
const chart = h('canvas', { role: 'img', ariaLabel: 'Time of the last frames' }), numbers = h('table'), systems = h('table')
const speed = h('div', { className: 'list' }, chart, numbers, h('h2', {}, 'In each step'), systems)
let gaps: number[] = []

function go(to: Tab): void {
  tab = to
  tabs.forEach((t, i) => { t.ariaSelected = String(TABS[i][0] === to) })
  main.replaceChildren(...(to === 'entities' ? [find, rows, detail] : to === 'speed' ? [speed] : to === 'log' ? [lines] : [fields]))
  shown.delete(fields)
  if (to === 'values' || to === 'scene') fields.replaceChildren(h('div', { className: 'empty' }, 'One moment'))
  look()
}

/** What is in a list of fields, so that it can stay while only the values change. */
const shown = new Map<HTMLElement, { key: string; set: ((v: Value) => void)[] }>()
interface Group { name: string; values: Value[]; set(name: string, value: Value['value']): void }
function show(where: HTMLElement, id: string, groups: Group[], empty: string): void {
  const all = groups.flatMap((g) => g.values)
  const key = id + groups.map((g) => g.name + g.values.map((v) => v.name + v.kind).join()).join('|')
  let had = shown.get(where)
  if (had?.key !== key) {
    had = { key, set: [] }
    const { set } = had
    where.replaceChildren(...groups.flatMap((g) => [...(g.name ? [h('h2', {}, g.name)] : []), ...g.values.map((v) => { const [el, update] = field(v, (to) => g.set(v.name, to)); set.push(update); return el })]))
    if (!all.length) where.replaceChildren(h('div', { className: 'empty' }, empty))
    shown.set(where, had)
  }
  all.forEach((v, i) => had.set[i](v))
}
const short = (n: number) => String(Math.round(n * 1000) / 1000)

function field(v: Value, change: (to: Value['value']) => void): [HTMLElement, (v: Value) => void] {
  const name = h('span', { title: v.name }, v.name)
  // What is being typed must not be replaced.
  const busy = (el: Element) => document.activeElement === el
  if (v.kind === 'boolean') {
    const box = h('input', { type: 'checkbox', ariaLabel: v.name, onchange: () => change(box.checked) })
    return [h('label', { className: 'field' }, name, box), (v) => { box.checked = v.value === true }]
  }
  if (v.kind === 'color') {
    const text = h('input', { ariaLabel: v.name, onchange: () => { if (/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(text.value)) change(text.value) } })
    const color = h('input', { type: 'color', ariaLabel: `${v.name}, choose`, oninput: () => change(color.value + (text.value.length === 9 ? text.value.slice(7) : '')) })
    return [h('div', { className: 'field' }, name, h('div', { className: 'pair' }, color, text)), (v) => {
      const c = String(v.value), long = c.length < 6 ? '#' + [...c.slice(1)].map((l) => l + l).join('') : c
      if (!busy(text)) text.value = c
      if (!busy(color)) color.value = long.slice(0, 7)
    }]
  }
  if (v.kind === 'other') { const out = h('output'); return [h('div', { className: 'field' }, name, out), (v) => { out.textContent = out.title = String(v.value) }] }
  const input = h('input', { ariaLabel: v.name, ...(v.kind === 'number' ? { type: 'number', step: 'any' } : {}) })
  const send = () => { if (v.kind === 'text') change(input.value); else if (input.value !== '' && Number.isFinite(input.valueAsNumber)) change(input.valueAsNumber) }
  input.onchange = send
  if (v.kind === 'number') {
    input.oninput = send
    // Pulling the name changes the number: more for a large one.
    name.className = 'drag'
    name.onpointerdown = (e) => {
      const from = Number(input.value), x = e.clientX, unit = Math.max(0.01, Math.abs(from) / 100)
      name.setPointerCapture(e.pointerId)
      name.onpointermove = (m) => { const to = Number(short(from + (m.clientX - x) * unit)); input.value = String(to); change(to) }
      name.onpointerup = name.onpointercancel = () => { name.onpointermove = null }
    }
  }
  return [h('div', { className: 'field' }, name, input), (v) => { if (!busy(input)) input.value = typeof v.value === 'number' ? short(v.value) : String(v.value) }]
}

function showRows(all: Row[], count: number, picked: number | undefined): void {
  if (!all.length) { rows.replaceChildren(h('div', { className: 'empty' }, find.value ? 'Nothing has this name' : 'No entities in this scene')); return }
  while (rows.children.length > all.length || rows.firstElementChild?.className === 'empty') rows.lastElementChild!.remove()
  all.forEach((r, i) => {
    let el = rows.children[i] as HTMLButtonElement | undefined
    if (!el) rows.append((el = h('button', { className: 'row' }, '', h('small'))))
    const key = `${r.row} ${r.name} ${r.depth} ${r.parts}`
    if (el.dataset.key !== key) {
      el.dataset.key = key
      el.firstChild!.textContent = r.name + ' '
      el.lastElementChild!.textContent = r.parts.filter((p) => p !== r.name && p !== 'Transform').join(', ')
      el.style.paddingLeft = `${10 + r.depth * 14}px`
      el.onclick = () => ask({ pick: r.row })
    }
    const on = String(r.row === picked)
    if (el.ariaPressed !== on) { el.ariaPressed = on; if (on === 'true') el.scrollIntoView({ block: 'nearest' }) }
  })
  tabs[0].textContent = `Entities ${count}`
}

function showSpeed(s: NonNullable<Report['speed']>): void {
  gaps = [...gaps, ...s.gaps].slice(-240)
  const w = (chart.width = chart.clientWidth * devicePixelRatio), hi = (chart.height = chart.clientHeight * devicePixelRatio), g = chart.getContext('2d')!
  const most = Math.max(34, ...gaps), y = (ms: number) => hi - ms / most * hi * 0.92
  g.strokeStyle = '#ffffff30'
  g.fillStyle = '#949bb0'
  g.font = `${10 * devicePixelRatio}px system-ui`
  for (const ms of [16.7, 33.3]) { g.beginPath(); g.moveTo(0, y(ms)); g.lineTo(w, y(ms)); g.stroke(); g.fillText(`${ms} ms`, 4 * devicePixelRatio, y(ms) - 3 * devicePixelRatio) }
  gaps.forEach((ms, i) => { g.fillStyle = ms > 34 ? '#ff5a7a' : ms > 17.5 ? '#ffd479' : '#7aa2ff'; g.fillRect(i / 240 * w, y(ms), Math.max(1, w / 240 - 1), hi - y(ms)) })
  const mean = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length)
  const table = (at: HTMLTableElement, all: [string, string][]) => at.replaceChildren(...all.map(([k, v]) => h('tr', {}, h('th', { scope: 'row' }, k), h('td', {}, v))))
  table(numbers, [['Frames per second', mean ? String(Math.round(1000 / mean)) : 'Nothing moves'], ['Slowest frame', `${Math.max(0, ...gaps).toFixed(1)} ms`], ['Steps', `${s.step.toFixed(2)} ms`], ['Drawing', `${s.draw.toFixed(2)} ms`],
    ['Bodies', String(s.bodies)], ['Quads', `${s.quads} in ${s.calls} calls`]])
  table(systems, [...s.systems].sort((a, b) => b.ms - a.ms).map(({ name, ms }) => [name, `${ms.toFixed(3)} ms`]))
}

function take(r: Report): void {
  last = r
  pause.textContent = r.paused ? 'Go on' : 'Pause'
  pause.ariaPressed = String(r.paused)
  outlines.ariaPressed = String(r.outlines)
  picking.ariaPressed = String(r.picking)
  if (!r.paused && document.activeElement !== rate) rate.value = String(r.rate)
  document.title = `${r.scene} – glyde tools`
  for (const { kind, text } of r.log) lines.append(h('div', { className: kind }, text))
  while (lines.children.length > 500) lines.firstElementChild!.remove()
  if (r.log.length && tab === 'log') lines.scrollTop = lines.scrollHeight
  tabs[2].textContent = r.scene
  if (tab === 'entities' && r.rows) {
    showRows(r.rows, r.count, r.picked?.row)
    show(detail, String(r.picked?.row), (r.picked?.parts ?? []).map((p) => ({ ...p, set: (name, value) => ask({ set: 'part', part: p.name, name, value }) })), 'Choose an entity, or press Pick and click it in the game.')
  } else if (tab === 'scene' && r.fields) show(fields, r.scene, [{ name: '', values: r.fields, set: (name, value) => ask({ set: 'scene', name, value }) }], 'This scene has no fields.')
  else if (tab === 'values' && r.values) show(fields, '', r.values.map((f) => ({ name: f.file, values: f.values, set: (name, value) => ask({ set: 'value', name: `${f.file}#${name}`, value }) })), 'Numbers, texts and signals at the top of your files appear here.')
  else if (tab === 'speed' && r.speed) showSpeed(r.speed)
}

function open(): void {
  socket = new WebSocket(`${location.origin.replace('http', 'ws')}/glyde-link?as=tools`)
  socket.onopen = look
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data) as Report | { games: { id: number; what: string }[]; game: number }
    if (!('games' in m)) return take(m)
    games.hidden = m.games.length < 2
    games.replaceChildren(...m.games.map((g) => h('option', { value: g.id, selected: g.id === m.game }, `${g.what} ${g.id}`)))
    if (!m.games.length) { rows.replaceChildren(h('div', { className: 'empty' }, 'No game is open. Open one, and it appears here.')); shown.delete(detail); detail.replaceChildren() }
    look()
  }
  socket.onclose = () => { setTimeout(open, 1000) }
}
go('entities')
open()

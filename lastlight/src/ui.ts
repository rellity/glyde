// The parts that the menus are made of.

import { button, checkbox, column, dropdown, heading, row, signal, slider, style, text, type Child, type Signal, type Value, type Writable } from 'glyde'
import { weathers } from './rules'
import { change, settings, type Settings, type Weather } from './store'

export const CREAM = '#f7ebcf', AMBER = '#ffb52e', INK = '#04100f'
export const SERIF = 'Georgia, "Times New Roman", serif'
export const title = style({ font: SERIF, weight: 700, color: CREAM, lineHeight: 1.05 })
export const body = style({ size: 17, lineHeight: 1.45, color: CREAM })
/** Dark enough to read on, whatever the light behind it does. */
export const panel = style({ fill: '#04100fee', padding: [22, 24], radius: 4, gap: 14, color: CREAM, border: { width: 2, color: '#f7ebcf40' } })

/** A list where one entry is lit: the one under the pointer, or with the focus. */
export class Choice {
  readonly at: Signal<number>
  constructor(private moved: () => void = () => {}, first = 0) { this.at = signal(first) }

  item(i: number, label: Value<string>, press: () => void, look: Parameters<typeof style>[0] = null) {
    const item = button(() => {
      const lit = this.at.value === i
      return [{
        padding: [9, 16], radius: 3, justify: 'start' as const, font: SERIF, size: 23, weight: 700, lineHeight: 1.25, transition: 0.12,
        color: lit ? INK : CREAM, fill: lit ? AMBER : '#04100f99', focus: {}, press: { fill: '#fff0c9' },
      }, look]
    }, press, typeof label === 'string' ? label : text(label as () => string))
    item.active((on) => { if (on && this.at.peek() !== i) { this.at.value = i; this.moved() } })
    return item
  }
}

const small = style({
  padding: [6, 13], radius: 3, size: 17, weight: 700, color: CREAM, fill: '#f7ebcf24', transition: 0.12,
  hover: { fill: '#f7ebcf4d' }, focus: { fill: AMBER, color: INK }, press: { fill: '#fff0c9', color: INK }, disabled: { opacity: 0.35 },
})

const Line = (name: string, control: Child) =>
  row({ width: 'grow', justify: 'between', align: 'center', gap: 12 }, [text(name, body), control])

/** One of the settings, for a control to change. */
const setting = <K extends keyof Settings>(key: K, then: () => void = () => {}): Writable<Settings[K]> => ({
  get value() { return settings.value[key] },
  set value(v) { if (v !== settings.peek()[key]) { change({ [key]: v }); then() } },
})
const Volume = (name: string, key: 'sound' | 'music', heard?: () => void) =>
  Line(name, slider(setting(key, heard), { width: 180 }, {
    step: 0.1, say: (v) => `${Math.round(v * 100)} percent`, track: { fill: '#f7ebcf2e' }, bar: { fill: AMBER }, knob: { fill: CREAM },
  }).label(name))
const Switch = (name: string, key: 'shake' | 'flashes' | 'tv') =>
  checkbox(setting(key), name, [body, { width: 'grow', padding: [3, 0] }], { box: { fill: '#f7ebcf24' }, checked: { fill: AMBER, color: INK } })

export const Options = (back: () => void, heard: () => void) =>
  column([panel, { width: 'grow', maxWidth: 440 }], [
    heading(2, 'Options', [title, { size: 30 }]),
    Volume('Sounds', 'sound', heard),
    Volume('Music', 'music'),
    Switch('Shaking', 'shake'),
    Switch('Bright flashes', 'flashes'),
    Switch('Old television', 'tv'),
    Line('Weather', dropdown(setting('weather'), Object.fromEntries(Object.entries(weathers).map(([id, w]) => [id, w.name])) as Record<Weather, string>, [small, { minWidth: 130 }], {
      list: { fill: '#0b201e', color: CREAM, border: { width: 2, color: '#f7ebcf40' } }, chosen: { fill: AMBER, color: INK, hover: { fill: AMBER }, focus: { fill: AMBER } },
    }).label('Weather')),
    text('Shades are quicker and tougher in a storm. A change counts for the shades that come after it.', { size: 14, lineHeight: 1.4, color: '#f7ebcfb8' }),
    button([small, { width: 'grow', padding: 11 }], back, 'Back').autoFocus(),
  ]).arrows()

export const HowTo = (back: () => void) =>
  column([panel, { width: 'grow', maxWidth: 440 }], [
    heading(2, 'How to play', [title, { size: 30 }]),
    text('Shades come out of the sea to put out your light. Hold the beam on them until they burn away.', body),
    text('Turn it with the mouse, by touching the sea, or with A and D or the arrow keys. In the dark, look for their eyes.', body),
    text('Burning shades fills the flare. Press Space or its button to throw light in every direction.', body),
    text('Each shade that reaches the rock puts out one of three flames. Last for seven nights, and choose something for the lamp after each.', body),
    button([small, { width: 'grow', padding: 11 }], back, 'Back').autoFocus(),
  ]).arrows()

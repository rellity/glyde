import { box, button, column, each, image, row, stack, swap, text, when, type Child } from 'glyde'
import { portrait } from './actors'
import type { Arena, Menu } from './arena'
import { Arena as ArenaScene } from './arena'
import { waves, type StatusName } from './data'
import type { Fighter } from './rules'
import { sounds } from './sounds'
import { chip, entry, small, statusColor, window } from './theme'

/** Height of the bottom panel, with its margins. */
export const PANEL = 208

export const Hud = (arena: Arena) =>
  stack({ width: 'grow', height: 'grow', padding: 8 }, [
    column({ width: 'grow', gap: 8, align: 'center' }, [
      row({ width: 'grow', justify: 'between', align: 'center', gap: 8 }, [
        TurnOrder(arena),
        row({ gap: 6 }, [
          button(chip, () => { arena.auto.value = !arena.auto.value }, () => (arena.auto.value ? 'Auto on' : 'Auto off')),
          button(chip, () => { arena.fast.value = !arena.fast.value }, () => (arena.fast.value ? '3×' : '1×')).label(() => `Speed ${arena.fast.value ? 3 : 1}×`),
          button(chip, () => { arena.sound.value = !arena.sound.value }, () => (arena.sound.value ? 'Sound' : 'Muted')).label(() => (arena.sound.value ? 'Sound on' : 'Sound off')),
        ]),
      ]),
      text(() => arena.message.value, [window, { padding: [6, 16], textAlign: 'center', size: 14 }]).role('status'),
    ]),
    row(() => ({ place: 'bottom', width: 'grow', maxWidth: 860, height: PANEL - 16, gap: 8, transition: 0.2, opacity: arena.cinema.value ? 0 : 1 }), [
      box([window, { width: '42%', height: 'grow', padding: 8 }],
        swap(() => arena.menu.value, (menu) => (menu ? Commands(arena, menu) : Foes(arena)))),
      column([window, { width: 'grow', height: 'grow', justify: 'between', padding: [8, 12] }], arena.battle.heroes.map((h) => HeroLine(arena, h))),
    ]),
    when(() => arena.ending.value, () => Ending(arena)),
  ])

const TurnOrder = (arena: Arena) =>
  row({ gap: 4, align: 'center' }, swap(() => arena.battle.order.value, (order) => order.slice(0, 5).map((f, i) => {
    const { sheet, frame } = portrait(f.kind)
    return stack({
      width: 34, height: 34, radius: 6, fill: f.isHero ? '#2b3f94e6' : '#7a2740e6',
      border: { width: i === 0 ? 2 : 1, color: i === 0 ? '#ffe066' : '#d7def580' },
    }, image(sheet, { width: 30, height: 30, place: 'center' }, frame).label(`${i === 0 ? 'Now' : `Turn ${i + 1}`}: ${f.name}`))
  }))).label('Turn order').role('group')

const Commands = (arena: Arena, menu: Menu): Child =>
  column({ width: 'grow', height: 'grow', gap: 4 }, [
    row({ width: 'grow', justify: 'between', align: 'center' }, [
      text(menu.title, [small, { weight: 700 }]),
      menu.back && button([small, { padding: [2, 8], radius: 4, hover: { fill: '#ffffff26' }, focus: { fill: '#ffffff3d' } }], menu.back, 'Back'),
    ]),
    column({ width: 'grow', height: 'grow', scroll: true }, menu.items.map((item, i) => {
      const b = button(entry, () => { arena.audio.play(sounds.pick, { volume: 0.4 }); item.pick() }, [text(item.label), item.detail && text(item.detail, small)])
        .disabled(() => item.disabled ?? false)
        .active((on) => {
          if (!on) return
          arena.aim(item.aim ?? [])
          arena.message.value = item.hint
        })
      return i === menu.items.findIndex((m) => !m.disabled) ? b.autoFocus() : b
    })),
  ]).arrows().label(menu.title).role('group')

const Foes = (arena: Arena) =>
  column({ width: 'grow', gap: 6, padding: 4 }, [
    text(() => `Wave ${arena.wave.value + 1} of ${waves.length}`, small),
    each(() => arena.battle.foes.value.filter((f) => f.alive), (f) => f.id, (foe) => {
      const f = foe.value
      return column({ width: 'grow', gap: 2 }, [
        row({ width: 'grow', justify: 'between' }, [text(f.name, { size: 14 }), Statuses(f)]),
        Bar(() => f.hp.value / f.max.hp, '#e0566b'),
      ])
    }),
  ])

const HeroLine = (arena: Arena, h: Fighter) =>
  column(() => ({
    width: 'grow', gap: 3, padding: [4, 8], radius: 6, transition: 0.2,
    fill: arena.active.value === h ? '#ffffff24' : '#ffffff00', opacity: h.alive ? 1 : 0.5,
  }), [
    row({ width: 'grow', justify: 'between', align: 'center', gap: 6 }, [
      row({ gap: 6, align: 'center' }, [text(h.name, { weight: 700, size: 14 }), Statuses(h)]),
      text(() => `${h.hp.value}/${h.max.hp}`, () => ({ size: 13, weight: 600, color: h.hp.value < h.max.hp * 0.3 ? '#ff9a8a' : '#f3f5ff' })).label(`${h.name} HP`),
    ]),
    row({ width: 'grow', gap: 8, align: 'center' }, [
      Bar(() => h.hp.value / h.max.hp, '#6fd68a'),
      row({ width: '34%', gap: 6, align: 'center' }, [Bar(() => h.mp.value / h.max.mp, '#6fa8ff'), text(() => h.mp.value, small)]),
    ]),
    Gauge(h),
  ])

const Bar = (share: () => number, fill: `#${string}`) =>
  stack({ width: 'grow', height: 6, radius: 3, fill: '#00000066' },
    box(() => ({ width: `${Math.max(0, Math.min(1, share())) * 100}%`, height: 6, radius: 3, fill })))

const Gauge = (h: Fighter) =>
  stack({ width: 'grow', height: 3, radius: 1.5, fill: '#00000066' },
    box(() => ({ width: `${h.gauge.value}%`, height: 3, radius: 1.5, fill: h.gauge.value >= 100 ? '#ffe066' : '#b8863a' }))).role('img').label(`${h.name}’s ultimate gauge`)

const Statuses = (f: Fighter) =>
  row({ gap: 3 }, each(() => Object.keys(f.statuses.value) as StatusName[], (n) => n, (n) =>
    text(n.value, { size: 10, weight: 700, color: '#141c4c', fill: statusColor[n.value], radius: 3, padding: [0, 4] })))

const Ending = (arena: Arena) =>
  column([window, { place: 'center', padding: 24, gap: 14, align: 'center' }], [
    text(() => (arena.ending.value === 'won' ? 'Victory!' : 'Defeat'), { size: 30, weight: 800 }),
    text(() => (arena.ending.value === 'won' ? 'The road home is open.' : 'The dusk swallows the road.'), small),
    button([chip, { padding: [9, 18], size: 15 }], () => void arena.game?.go(ArenaScene), 'Fight again').autoFocus(),
  ])

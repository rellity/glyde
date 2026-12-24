// Makes the models that move: bun lanterns/tools/make.ts
// They are normal .glb files. Open them in Blender, or put others with the same names in their place.

import { Mesh } from 'glyde'
import { limb, over, rig, type Turn } from './rig'

const { box, tube, cone, ball, join } = Mesh
const TAU = Math.PI * 2, sin = (t: number) => Math.sin(t * TAU), up = (v: number) => Math.max(0, v)
const DARK = '#4a3226', COAT = '#2f6a58', TROUSERS = '#4b4456', FUR = '#8a5f3e'

// The walker

const sides = { L: -1, R: 1 } as const
const both = <T,>(make: (side: 'L' | 'R', s: number) => T[]) => (['L', 'R'] as const).flatMap((side) => make(side, sides[side]))
const walker = rig(
  {
    Hips: { at: [0, 0, 15] }, Chest: { at: [0, 0, 23], parent: 'Hips' }, Head: { at: [0, 0, 32], parent: 'Chest' }, Tip: { at: [0, 0, 47], parent: 'Head' },
    ...Object.fromEntries(both((n, s) => [
      [`Arm.${n}`, { at: [0, s * 7, 29.5], parent: 'Chest' }], [`Elbow.${n}`, { at: [0, s * 9.5, 22], parent: `Arm.${n}` }], [`Hand.${n}`, { at: [0, s * 11, 14.5], parent: `Elbow.${n}` }],
      [`Leg.${n}`, { at: [0, s * 3.6, 15], parent: 'Hips' }], [`Knee.${n}`, { at: [0, s * 3.6, 8.5], parent: `Leg.${n}` }],
    ])) as Record<string, { at: [number, number, number]; parent: string }>,
  },
  [
    [limb([[[0, 0, 11], 9.8], [[0, 0, 15], 9.2], [[0, 0, 19], 8.4], [[0, 0, 23], 7.8], [[0, 0, 27], 7.2], [[0, 0, 32], 6]], COAT, 10), over('Hips', 'Chest', 20, 8)],
    [tube(10.1, 2.5, '#e9dcc0', { sides: 10 }).turn(Math.PI / 10).move(0, 0, 10.5), 'Hips'],
    [join(tube(7.6, 3.4, '#c8452f').move(0, 0, 30.5), box(4, 11, 13, DARK).move(-9, 0, 17), box(3, 12, 3, '#a5774c').move(-9, 0, 30)), 'Chest'],
    [join(
      ball(6, '#e8b48c').move(0, 0, 32), box(2.5, 2.5, 2, '#d99a72').move(6, 0, 36.5), box(1.2, 1.6, 2, '#20242e').move(5.4, 2.4, 39), box(1.2, 1.6, 2, '#20242e').move(5.4, -2.4, 39),
      tube(6.6, 3, '#f1e6d0').move(0, 0, 39.5),
    ), 'Head'],
    [join(limb([[[0, 0, 42], 6.2], [[0, 0, 46], 4], [[-1, 0, 50], 2.2], [[-2.5, 0, 53], 0.6]], '#c8452f', 10)), over('Head', 'Tip', 47, 4)],
    [ball(2.2, '#f1e6d0').move(-3, 0, 51.5), 'Tip'],
    ...both((n, s): [Mesh, Parameters<typeof rig>[1][number][1]][] => [
      [limb([[[0, s * 6.4, 31], 2.4], [[0, s * 7.6, 27.5], 3], [[0, s * 8.8, 24], 2.8], [[0, s * 9.5, 22], 2.7], [[0, s * 9.9, 20], 2.7], [[0, s * 10.8, 15.5], 2.5]], COAT), over(`Elbow.${n}`, `Arm.${n}`, 22, 3)],
      [ball(2.8, '#c8452f', { sides: 8 }).move(0, s * 11, 11), `Hand.${n}`],
      [limb([[[0, s * 3.6, 16], 3.4], [[0, s * 3.6, 11], 3.1], [[0, s * 3.6, 8.5], 2.9], [[0, s * 3.6, 6], 2.8], [[0, s * 3.6, 3], 2.7]], TROUSERS), over(`Knee.${n}`, `Leg.${n}`, 8.5, 3)],
      [box(8.4, 5.6, 4.5, DARK).move(1.2, s * 3.6, 0), `Knee.${n}`],
    ]),
  ],
  (() => {
    /** The right hand holds a lantern, which always hangs straight down. */
    const carry = (arm: number, elbow: number): Record<string, Turn> => ({ 'Arm.R': { tilt: arm, roll: 0.1 }, 'Elbow.R': { tilt: elbow }, 'Hand.R': { tilt: -arm - elbow, roll: -0.1 } })
    const stride = (t: number, leg: number, knee: number, arm: number, elbow: number, lean: number, bob: number): Record<string, Turn> => ({
      Hips: { tilt: -lean, turn: -0.12 * sin(t), move: [0, 0, bob * (Math.cos(t * 2 * TAU) - 1)] }, Chest: { turn: 0.24 * sin(t) }, Head: { tilt: lean * 0.7, turn: -0.12 * sin(t) }, Tip: { tilt: 0.25 * sin(t * 2 + 0.2) },
      'Leg.L': { tilt: leg * sin(t) + lean }, 'Knee.L': { tilt: -0.12 - knee * up(sin(t + 0.25)) }, 'Leg.R': { tilt: -leg * sin(t) + lean }, 'Knee.R': { tilt: -0.12 - knee * up(sin(t + 0.75)) },
      'Arm.L': { tilt: -arm * sin(t), roll: -0.08 }, 'Elbow.L': { tilt: elbow + elbow * 0.4 * up(-sin(t)) }, ...carry(0.35 + arm * 0.18 * sin(t), 0.55),
    })
    return {
      Stand: { seconds: 3.2, pose: (t) => ({ Chest: { tilt: 0.025 * sin(t) }, Head: { turn: 0.12 * sin(t), tilt: -0.03 * sin(t) }, Tip: { roll: 0.1 * sin(t + 0.2) }, 'Arm.L': { tilt: 0.04 * sin(t), roll: -0.06 }, 'Elbow.L': { tilt: 0.15 }, ...carry(0.3 + 0.03 * sin(t), 0.45) }) },
      Walk: { seconds: 0.6, pose: (t) => stride(t, 0.62, 0.8, 0.5, 0.25, 0.05, 0.7) },
      Run: { seconds: 0.45, pose: (t) => stride(t, 1, 1.5, 0.9, 1, 0.22, 1.4) },
      Jump: { seconds: 0.5, pose: (t) => ({ Hips: { tilt: -0.1 }, Tip: { tilt: -0.5 }, 'Leg.L': { tilt: 0.7 }, 'Knee.L': { tilt: -1.1 }, 'Leg.R': { tilt: -0.3 }, 'Knee.R': { tilt: -0.7 }, 'Arm.L': { tilt: 0.3, roll: -1.1 - 0.1 * sin(t) }, 'Elbow.L': { tilt: 0.3 }, ...carry(0.7, 0.5) }) },
      // The hand goes up to the lantern on the post, stays, and comes back.
      Light: { seconds: 1.1, pose: (t) => { const k = Math.sin(Math.min(1, t * 1.15) * Math.PI) ** 0.6; return { Hips: { tilt: -0.08 * k }, Chest: { turn: -0.25 * k }, Head: { tilt: 0.25 * k }, 'Arm.L': { roll: -0.06, tilt: -0.2 * k }, 'Elbow.L': { tilt: 0.15 }, ...carry(0.3 + 1.9 * k, 0.45 - 0.2 * k) } } },
      Cheer: { seconds: 0.8, pose: (t) => { const k = up(sin(t)); return { Hips: { move: [0, 0, 5 * k - 1.2 * up(-sin(t))] }, Head: { tilt: 0.15 }, Tip: { tilt: 0.4 * sin(t + 0.15) }, 'Leg.L': { tilt: 0.3 * up(-sin(t)) }, 'Knee.L': { tilt: -0.7 * up(-sin(t)) }, 'Leg.R': { tilt: 0.3 * up(-sin(t)) }, 'Knee.R': { tilt: -0.7 * up(-sin(t)) }, 'Arm.L': { tilt: 2.7, roll: -0.35 - 0.2 * sin(t) }, 'Elbow.L': { tilt: 0.2 }, ...carry(2.3, 0.3) } } },
    }
  })(),
)

// A deer

const corners = { FL: [14, -4], FR: [14, 4], BL: [-14, -4], BR: [-14, 4] } as const
const legs = Object.entries(corners) as [keyof typeof corners, readonly [number, number]][]
const deer = rig(
  {
    Body: { at: [0, 0, 30] }, Neck: { at: [15, 0, 36], parent: 'Body' }, Head: { at: [25, 0, 54], parent: 'Neck' }, Tail: { at: [-18, 0, 36], parent: 'Body' },
    ...Object.fromEntries(legs.flatMap(([n, [x, y]]) => [[`Leg.${n}`, { at: [x, y, 28], parent: 'Body' }], [`Knee.${n}`, { at: [x, y, 14], parent: `Leg.${n}` }]])) as Record<string, { at: [number, number, number]; parent: string }>,
  },
  [
    [join(box(20, 13, 13, FUR).move(-9, 0, 25.5), box(20, 12, 14, FUR).move(9, 0, 25), box(6, 10, 8, '#e4d6bf').move(-16.5, 0, 28)), 'Body'],
    [box(5, 3.4, 7, '#f1e8d6').move(-20, 0, 31), 'Tail'],
    [limb([[[12, 0, 31], 6.2], [[16, 0, 38], 5.4], [[19, 0, 43], 4.8], [[22, 0, 48], 4.3], [[25, 0, 54], 4]], FUR, 6), ([x, , h]) => { const a = Math.min(1, up((h - 33) / 10)), b = Math.min(1, up((h - 47) / 8)) * (x > 15 ? 1 : 0); return { Body: 1 - a, Neck: a * (1 - b), Head: a * b } }],
    [join(
      box(16, 7.5, 8, '#94694a').move(29, 0, 51), box(7, 5.6, 5.4, '#a87c5a').move(37, 0, 51.6), box(2, 5, 3, '#2c2320').move(40.6, 0, 53.6), box(2.4, 12, 3, '#7a5236').move(23, 0, 57.4),
      ...[-1, 1].flatMap((s) => [box(1.8, 1.8, 17, '#d8c8a4').turn(0, 0.3, -s * 0.45).move(24, s * 3, 58), box(1.6, 1.6, 10, '#d8c8a4').turn(0, -0.6, -s * 0.2).move(23, s * 7, 66), box(1.4, 1.2, 2, '#15161c').move(31, s * 3.7, 55)]),
    ), 'Head'],
    ...legs.flatMap(([n, [x, y]]): [Mesh, Parameters<typeof rig>[1][number][1]][] => [
      [limb([[[x, y, 31], 4], [[x, y, 22], 2.9], [[x, y, 14], 2.2], [[x, y, 9], 1.9], [[x, y, 2], 1.8]], '#6f4a30', 6), over(`Knee.${n}`, `Leg.${n}`, 14, 4)],
      [box(4.6, 3.6, 3, '#2c2320').move(x + 0.4, y, 0), `Knee.${n}`],
    ]),
  ],
  (() => {
    const step = (t: number, much: number, bend: number) => Object.fromEntries(legs.flatMap(([n], i) => {
      const at = t + [0, 0.5, 0.75, 0.25][i]
      return [[`Leg.${n}`, { tilt: much * sin(at) }], [`Knee.${n}`, { tilt: -bend * up(sin(at + 0.25)) }]]
    }))
    return {
      Stand: { seconds: 4, pose: (t) => ({ Neck: { turn: 0.25 * sin(t), tilt: 0.05 * sin(t * 2) }, Head: { turn: 0.25 * sin(t) }, Tail: { turn: 0.5 * sin(t * 6) * up(sin(t)) } }) },
      Graze: { seconds: 3, pose: (t) => ({ Neck: { tilt: -1.65 + 0.06 * sin(t), turn: 0.12 * sin(t) }, Head: { tilt: 0.35 + 0.1 * sin(t * 3) }, 'Leg.FL': { tilt: 0.15 }, 'Leg.FR': { tilt: -0.1 }, Tail: { turn: 0.3 * sin(t * 4) } }) },
      Walk: { seconds: 1.1, pose: (t) => ({ Body: { move: [0, 0, 0.6 * sin(t * 2)] }, Neck: { tilt: -0.12 + 0.07 * sin(t * 2) }, Head: { tilt: 0.1 }, ...step(t, 0.42, 0.5) }) },
      // Front legs together, then the back ones, and in between it flies.
      Run: { seconds: 0.5, pose: (t) => ({
        Body: { tilt: 0.16 * sin(t), move: [0, 0, 6 * up(sin(t + 0.15))] }, Neck: { tilt: -0.3 - 0.14 * sin(t) }, Head: { tilt: 0.2 }, Tail: { tilt: -0.9 },
        ...Object.fromEntries(legs.flatMap(([n], i) => { const at = t + [0, 0.06, 0.5, 0.56][i]; return [[`Leg.${n}`, { tilt: 0.95 * sin(at) }], [`Knee.${n}`, { tilt: -1.2 * up(sin(at + 0.25)) }]] })),
      }) },
    }
  })(),
)

for (const [name, bytes] of Object.entries({ walker, deer })) {
  await Bun.write(new URL(`../src/${name}.glb`, import.meta.url), bytes)
  console.log(`${name}.glb ${(bytes.length / 1024).toFixed(0)} kB`)
}

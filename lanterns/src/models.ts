// Everything one sees, made from boxes, tubes, cones and balls.

import { Mesh } from 'glyde'

const SNOW = '#e8eefa', WOOD = '#7a5236', DARK = '#4a3226', STONE = '#6d7488', IRON = '#23262f'
const { box, tube, cone, ball, join } = Mesh

/** A long roof with two sides, whose ends are triangles. */
const gable = (width: number, depth: number, height: number, fill: `#${string}`) =>
  tube(1, 1, fill, { sides: 3 }).turn(0, Math.PI / 2).move(0.5, 0, 0.5).scale(width, depth / Math.sqrt(3), height / 1.5)

const pine = (height: number, wide: number, green: `#${string}`, layers: number) => join(
  tube(5, height * 0.3, DARK, { sides: 6 }),
  ...Array.from({ length: layers }, (_, i) => {
    const k = i / layers, r = wide * (1 - k * 0.72), at = height * (0.16 + k * 0.7), h = height * 0.4
    return join(cone(r, h, green, { sides: 7 }).turn(i * 0.7), cone(r * 0.62, h * 0.62, SNOW, { sides: 7 }).turn(i * 0.7).move(0, 0, h * 0.4))
  }).map((m, i) => m.move(0, 0, height * (0.16 + i / layers * 0.7))),
)
export const pines = [pine(150, 42, '#1f4a40', 4), pine(190, 50, '#1b4338', 5), pine(110, 36, '#2a574a', 3), pine(170, 40, '#234b45', 4)]
export const rock = join(ball(20, STONE, { sides: 6 }).scale(1.2, 0.9, 0.7), ball(15, SNOW, { sides: 6 }).scale(1.2, 0.9, 0.5).move(0, 0, 17))

/** The parts of someone who walks. Arms and legs hang from where they turn. */
export const walker = {
  body: join(
    tube(9.5, 20, '#2f6a58', { sides: 10, top: 6.5 }).move(0, 0, 13), tube(9.8, 2.5, '#e9dcc0', { sides: 10 }).move(0, 0, 13),
    ball(6, '#e8b48c').move(0, 0, 32), box(2.5, 2.5, 2, '#d99a72').move(6, 0, 36.5),
    box(1.2, 1.6, 2, '#20242e').move(5.4, 2.4, 39), box(1.2, 1.6, 2, '#20242e').move(5.4, -2.4, 39),
    tube(6.6, 3, '#f1e6d0').move(0, 0, 39.5), cone(6.2, 11, '#c8452f').move(0, 0, 42), ball(2.2, '#f1e6d0').move(0, 0, 51.5),
    tube(7.6, 3.4, '#c8452f').move(0, 0, 30.5), box(4, 11, 13, DARK).move(-9, 0, 16),
  ),
  leg: join(box(5.5, 5, 13, '#4b4456').move(0, 0, -13), box(8, 5.6, 4, DARK).move(1, 0, -14)),
  arm: join(box(4.4, 4.4, 14, '#2f6a58').move(0, 0, -14), ball(2.5, '#c8452f').move(0, 0, -17.5)),
}
export const handLamp = join(tube(3.4, 1.2, IRON, { sides: 6 }), cone(3.8, 3, IRON, { sides: 6 }).move(0, 0, 7), box(0.8, 0.8, 4, IRON).move(0, 0, 9.5)).move(0, 0, -13)
export const handFlame = tube(2.7, 6, '#ffc866', { sides: 6 }).move(0, 0, -11.8)

export const deer = {
  body: join(
    box(36, 13, 14, '#8a5f3e').move(0, 0, 25), box(8, 11, 9, '#e4d6bf').move(-15.5, 0, 28.4), box(9, 8, 22, '#8a5f3e').turn(0, -0.5).move(15, 0, 32),
    box(16, 7.5, 8, '#94694a').move(29, 0, 50), box(3, 5, 4, '#2c2320').move(37, 0, 51), box(3, 14, 3, '#7a5236').move(23, 0, 57),
    ...[-1, 1].flatMap((s) => [
      box(1.8, 1.8, 17, '#d8c8a4').turn(0, 0.3, -s * 0.45).move(24, s * 3, 57), box(1.6, 1.6, 10, '#d8c8a4').turn(0, -0.6, -s * 0.2).move(23, s * 7, 65),
      box(1.4, 1.2, 2, '#15161c').move(31, s * 3.6, 54),
    ]),
  ),
  leg: box(4, 4, 27, '#6f4a30').move(0, 0, -27),
}

export const post = join(
  tube(15, 7, STONE, { sides: 8, top: 13 }), tube(6.5, 38, STONE, { sides: 6, top: 5 }).move(0, 0, 7), tube(12, 5, STONE, { sides: 6 }).move(0, 0, 45),
  ...[0, 1, 2, 3].map((i) => box(2, 2, 18, IRON).move(7.5, 7.5).turn(i * Math.PI / 2).move(0, 0, 50)),
  cone(15, 12, IRON, { sides: 4 }).turn(Math.PI / 4).move(0, 0, 68), cone(10.5, 9, SNOW, { sides: 4 }).turn(Math.PI / 4).move(0, 0, 72.5),
)
export const flame = join(ball(5.6, '#ffb648', { sides: 8 }).scale(1, 1, 1.35), ball(3, '#fff0c0', { sides: 8 }).move(0, 0, 3))
export const beam = tube(1.6, 420, '#7fb4ff', { sides: 6, top: 0.3 })

export const WALL = { width: 230, depth: 170, height: 78, thick: 10, door: 46 }
const logs = (width: number, depth: number) => join(...Array.from({ length: 6 }, (_, i) => box(width, depth, 12, i % 2 ? WOOD : '#855b3d').move(0, 0, i * 13)))
/** The pieces of the cabin that one bumps into: the middle of each on the floor, and its size. */
export const walls = (() => {
  const { width: w, depth: d, thick: t, door } = WALL, side = (w - door) / 2
  return [
    { x: 0, y: -d / 2, width: w, depth: t }, { x: -w / 2, y: 0, width: t, depth: d }, { x: w / 2, y: 0, width: t, depth: d },
    { x: -(door + side) / 2, y: d / 2, width: side, depth: t }, { x: (door + side) / 2, y: d / 2, width: side, depth: t },
  ].map((p) => ({ ...p, mesh: logs(p.width + (p.width > p.depth ? t : 0), p.depth) }))
})()
const slope = Math.hypot(WALL.depth / 2 + 16, 62), lean = Math.atan2(62, WALL.depth / 2 + 16)
export const roof = join(
  gable(WALL.width + 6, WALL.depth + 6, 62, WOOD).move(-(WALL.width + 6) / 2, 0, WALL.height),
  ...[-1, 1].map((s) => box(WALL.width + 44, slope + 6, 9, SNOW).turn(0, 0, -s * lean).move(0, s * (WALL.depth / 2 + 16) / 2, WALL.height + 24)),
  box(20, 20, 52, STONE).move(68, -34, WALL.height + 14), box(23, 23, 5, SNOW).move(68, -34, WALL.height + 66),
)
export const inside = join(
  box(WALL.width - 6, WALL.depth - 6, 2.5, '#94683f'),
  box(62, 34, 14, DARK).move(-74, -56, 2), box(60, 32, 7, '#a83a35').move(-74, -56, 16), box(14, 26, 5, '#f1e6d0').move(-96, -56, 23),
  box(40, 30, 4, '#a5774c').move(-60, 42, 24), ...[[-16, -11], [16, -11], [-16, 11], [16, 11]].map(([x, y]) => box(4, 4, 24, DARK).move(-60 + x, 42 + y)),
  tube(17, 40, IRON, { sides: 10 }).move(80, -46), tube(5, 60, IRON, { sides: 8 }).move(80, -46, 38), box(14, 3, 14, '#ff8a3c').move(80, -28, 10),
  box(90, 60, 0.8, '#7a3540').move(10, 20, 2.5),
)
export const panes = join(...[-70, 70].flatMap((x) => [-1, 1].map((s) => box(26, 3, 22, '#ffd27a').move(x, s * (WALL.depth / 2 + 5), 34))).filter((_, i) => i !== 9))
export const bars = join(...[-70, 70].flatMap((x) => [-1, 1].flatMap((s) => [box(3, 4, 24, DARK).move(x, s * (WALL.depth / 2 + 5.4), 33), box(30, 4, 3, DARK).move(x, s * (WALL.depth / 2 + 5.4), 44), box(30, 5, 3, DARK).move(x, s * (WALL.depth / 2 + 5.4), 32)])))

export const flake = box(1.5, 1.5, 1.5, '#ffffff')
export const star = ball(1, '#ffffff', { sides: 4 })
export const print = box(6.5, 4, 0.7, '#9fb0d0')

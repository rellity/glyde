import { describe, expect, test } from 'bun:test'
import { Label, Light, Mesh, Model, perspective, Scene, simulate, Transform } from 'glyde'
import { MESH_STRIDE, turned } from '../packages/glyde/src/space/mesh'
import { SOLID_STRIDE } from '../packages/glyde/src/space/solids'
import { Quads } from '../packages/glyde/src/gpu/quads'
import { Walk } from '../lanterns/src/walk'
import { POSTS } from '../lanterns/src/valley'

/** The volume inside, which is only right if every triangle faces outward. */
const volume = ({ corners: c, triangles: t }: Mesh) => {
  let sum = 0
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, d] = [t[i], t[i + 1], t[i + 2]].map((k) => [...c.subarray(k * MESH_STRIDE, k * MESH_STRIDE + 3)])
    sum += (a[0] * (b[1] * d[2] - b[2] * d[1]) + a[1] * (b[2] * d[0] - b[0] * d[2]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6
  }
  return sum
}

describe('meshes', () => {
  test('are closed, face outward, and have the right size', () => {
    expect(volume(Mesh.box(2, 3, 4))).toBeCloseTo(24, 4)
    expect(volume(Mesh.tube(1, 2, '#fff', { sides: 64 }))).toBeCloseTo(Math.PI * 2, 1)
    expect(volume(Mesh.cone(1, 3, '#fff', { sides: 64 }))).toBeCloseTo(Math.PI, 1)
    expect(volume(Mesh.ball(1, '#fff', { sides: 48 }))).toBeCloseTo(Math.PI * 4 / 3, 1)
  })
  test('stay so when moved, turned, scaled, mirrored and joined', () => {
    const box = Mesh.box(2, 3, 4)
    expect(volume(box.move(9, -5, 3).turn(1, 0.4, -2))).toBeCloseTo(24, 3)
    expect(volume(box.scale(-1, 2, 0.5))).toBeCloseTo(24, 4)
    expect(volume(Mesh.join(box, box.move(5, 0)))).toBeCloseTo(48, 4)
  })
  test('normals are one long and point away from the surface', () => {
    for (const m of [Mesh.box(2, 3, 4), Mesh.tube(2, 5, '#fff', { sides: 20, top: 1 }), Mesh.ball(3, '#fff', { sides: 16 }), Mesh.ball(3, '#fff', { sides: 6 })].map((m) => m.scale(1, 2, 0.6).turn(0.7, 0.3))) {
      const { corners: c, triangles: t } = m
      for (let i = 0; i < t.length; i += 3) {
        const [a, b, d] = [t[i], t[i + 1], t[i + 2]].map((k) => c.subarray(k * MESH_STRIDE, k * MESH_STRIDE + 6))
        const u = [0, 1, 2].map((k) => b[k] - a[k]), v = [0, 1, 2].map((k) => d[k] - a[k])
        const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        expect(face[0] * a[3] + face[1] * a[4] + face[2] * a[5]).toBeGreaterThan(0)
        expect(Math.hypot(a[3], a[4], a[5])).toBeCloseTo(1, 4)
      }
    }
  })
  test('joining keeps every color', () => {
    const { corners } = Mesh.join(Mesh.box(1, 1, 1, '#ffffff'), Mesh.box(1, 1, 1, '#12ff80')), words = new Uint32Array(corners.buffer)
    expect(new Set(Array.from({ length: corners.length / MESH_STRIDE }, (_, i) => words[i * MESH_STRIDE + 6] >>> 0))).toEqual(new Set([0xffffffff, 0xff80ff12]))
  })
  test('tilt lifts the front', () => {
    const m = turned(new Float64Array(12), 0, 0, 0, 0, Math.PI / 2, 0, 1)
    expect([m[0], m[4], m[8]].map((v) => Math.round(v))).toEqual([0, 0, 1])
  })
})

const hills = (x: number, y: number) => Math.sin(x / 130) * 30 + Math.cos(y / 90) * 20
class World3 extends Scene {
  view = perspective({ ground: hills, away: 260, down: 0.6, high: 20 })
  enter() { this.camera.width = 900; this.camera.height = 600 }
  draw() { const quads = new Quads(); this.paint(quads, 1); return this.view.solids }
}

describe('the view', () => {
  test('there and back: the ground under a point of the screen is drawn at that point', () => {
    const scene = simulate(new World3(), 0.1)
    for (let i = 0; i < 300; i++) {
      Object.assign(scene.camera, { x: (i * 37) % 500, y: (i * 91) % 700, zoom: 1 + i % 3 * 0.3 })
      Object.assign(scene.view, { looks: i * 0.7, down: 0.35 + i % 7 * 0.13, away: 60 + i % 5 * 90 })
      const x = (i * 53) % 900, y = 200 + (i * 29) % 400
      const at = scene.camera.toWorld(x, y)
      if (Math.hypot(at.x - scene.view.eye.x, at.y - scene.view.eye.y) > 1500) continue
      const back = scene.camera.toScreen(at.x, at.y)
      expect(Math.hypot(back.x - x, back.y - y)).toBeLessThan(0.5)
    }
  })
  test('the matrix for the GPU puts things where toScreen says', () => {
    const scene = simulate(new World3(), 0.1)
    scene.camera.zoom = 1.3
    const s = scene.draw().space
    for (const [x, y, up] of [[0, 0, 0], [50, -80, 30], [-120, 60, 90]]) {
      const h = hills(x, y) + up, clip = [0, 1, 2, 3].map((r) => s[r] * x + s[4 + r] * y + s[8 + r] * h + s[12 + r]), at = scene.camera.toScreen(x, y, 0, up)
      expect((clip[0] / clip[3] * 0.5 + 0.5) * 900).toBeCloseTo(at.x, 1)
      expect((0.5 - clip[1] / clip[3] * 0.5) * 600).toBeCloseTo(at.y, 1)
      expect(clip[2] / clip[3]).toBeGreaterThan(0)
      expect(clip[2] / clip[3]).toBeLessThan(1)
    }
  })
  test('children turn, lean and stand with their parent', () => {
    const scene = simulate(new World3(), 0.1), mesh = Mesh.box(1, 1, 1)
    const arm = scene.world.spawn(Transform.with({ x: 40, y: 10, rotation: Math.PI / 2, scale: 2 }), Model.with({ mesh, tilt: Math.PI / 2 }))
    arm.spawn(Transform.with({ x: 5 }), Model.with({ mesh }))
    const { things } = scene.draw()
    // 5 ahead of something that looks straight up, and is twice as large, is 10 above it.
    expect([3, 7, 11].map((k) => things[SOLID_STRIDE + k])).toEqual([40, 10, hills(40, 10) + 10].map((v) => expect.closeTo(v, 3)))
  })
  test('what is behind the eye is left out, and what is in front never is', () => {
    const scene = simulate(new World3(), 0.1), mesh = Mesh.ball(5)
    Object.assign(scene.view, { shadows: 1 })
    const at = scene.world.spawn(Transform, Model.with({ mesh })).get(Transform)
    let seen = 0
    for (let i = 0; i < 500; i++) {
      at.x = Math.sin(i * 7.1) * 900; at.y = Math.cos(i * 3.3) * 900
      const drawn = scene.draw().batches.some((b) => b.mesh === mesh), p = scene.camera.toScreen(at.x, at.y)
      if (p.x > 0 && p.x < 900 && p.y > 0 && p.y < 600) { seen++; expect(drawn).toBe(true) }
      if (p.x < -400 || p.x > 1300) expect(drawn).toBe(false)
    }
    expect(seen).toBeGreaterThan(20)
  })
  test('trees in front of the one it follows fade, and others do not', () => {
    const scene = simulate(new World3(), 0.1), mesh = Mesh.box(5, 5, 50)
    const { x, y } = (scene.draw(), scene.view.eye)
    for (const [k, seen] of [[0.5, false], [-0.3, true]] as const) {
      const tree = scene.world.spawn(Transform.with({ x: x * k, y: y * k }), Model.with({ mesh, clears: 20 }))
      const solids = scene.draw(), batch = solids.batches.find((b) => b.mesh === mesh)!
      expect(solids.words[batch.start * SOLID_STRIDE + 12] >>> 24 === 255).toBe(seen)
      tree.destroy()
    }
  })
  test('the nearest 16 lamps are lit, and labels without a model do no harm', () => {
    const scene = simulate(new World3(), 0.1)
    for (let i = 0; i < 40; i++) scene.world.spawn(Transform.with({ x: i * 20 }), Light)
    scene.world.spawn(Transform, Label.with({ text: 'hi' }))
    const { space } = scene.draw()
    expect(space[43]).toBe(16)
    expect(Math.max(...Array.from({ length: 16 }, (_, i) => space[56 + i * 8]))).toBe(300)
  })
})

describe('Lanterns', () => {
  test('a walk to all five lanterns brings the morning', () => {
    const walk = simulate(new Walk(), 0.5)
    const { input, view } = walk
    let seconds = 0
    const order = [0, 1, 2, 3, 4]
    for (const i of order) {
      const goal = POSTS[i]
      let last = { x: 0, y: 0 }, side = 0
      for (let n = 0; walk.lit.peek() < order.indexOf(i) + 1; n++) {
        if (n > 120 * 90) throw new Error(`Never came to lantern ${i}, but to ${walk.at.x}, ${walk.at.y}`)
        view.looks = Math.atan2(goal.y - walk.at.y, goal.x - walk.at.x) + side
        // Walks around what is in the way, like a player would.
        if (n % 30 === 29) { side = Math.hypot(walk.at.x - last.x, walk.at.y - last.y) < 20 ? side + 1.1 : side * 0.4; last = { x: walk.at.x, y: walk.at.y } }
        input.press('up'); input.press('run')
        if (walk.near.peek() && n % 5 === 0) input.press('use'); else input.release('use')
        walk.tick(); seconds += 1 / 120
      }
    }
    simulate(walk, 13)
    console.log(`all lanterns lit after ${Math.round(seconds)} seconds of running`)
    expect(walk.done.peek()).toBe(true)
  })
  test('the cabin has walls and a door', () => {
    const walk = simulate(new Walk(), 0.1)
    walk.view.looks = -Math.PI / 2
    Object.assign(walk.at, { x: 60, y: 150 })
    walk.input.press('up'); for (let i = 0; i < 150; i++) { walk.view.looks = -Math.PI / 2; walk.tick() }
    expect(walk.at.y).toBeGreaterThan(90)
    Object.assign(walk.at, { x: 0, y: 150 })
    for (let i = 0; i < 150; i++) { walk.view.looks = -Math.PI / 2; walk.tick() }
    expect(walk.at.y).toBeLessThan(60)
  })
})

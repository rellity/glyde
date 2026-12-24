import { describe, expect, test } from 'bun:test'
import { encode } from 'jpeg-js'
import { animate, Animated, Held, Mesh, Model, perspective, Scene, simulate, Transform, type Figure } from 'glyde'
import { bent, openGlb, readGlb } from '../packages/glyde/src/space/glb'
import { Figure as Made } from '../packages/glyde/src/space/figure'
import { MESH_STRIDE } from '../packages/glyde/src/space/mesh'
import { SOLID_STRIDE } from '../packages/glyde/src/space/solids'
import { readPng } from '../packages/glyde/src/native/png'
import { forWindows } from '../packages/glyde/src/tool/glb'
import { Quads } from '../packages/glyde/src/gpu/quads'
import robotFile from '../lanterns/src/robot.glb'
import walkerFile from '../lanterns/src/walker.glb'
import deerFile from '../lanterns/src/deer.glb'
import { sign } from './glb'

const load = async (f: Figure) => { if (!f.mesh.triangles.length) await f.fill(await Bun.file(f.url).bytes(), async (b) => readPng(b)); return f }
const small = async (bytes: Uint8Array) => { const { height, clips } = readGlb(bytes), f = new Made('sign.glb', '', height, Object.fromEntries(clips.map((c) => [c.name, c.seconds]))); await f.fill(bytes, async (b) => readPng(b)); return f }

/** Corners where they are now, with outward faces only if the volume is right. */
const volume = (f: Figure, playing: Parameters<NonNullable<Mesh['skeleton']>['pose']>[0] = []) => {
  const { corners, triangles, skeleton } = f.mesh, words = new Uint32Array(corners.buffer), rows = skeleton!.pose(playing).rows
  const at = Array.from({ length: corners.length / MESH_STRIDE }, (_, i) => bent(corners, words, i * MESH_STRIDE, rows))
  let sum = 0, low = Infinity, high = -Infinity
  for (const [, , h] of at) { low = Math.min(low, h); high = Math.max(high, h) }
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, d] = [at[triangles[i]], at[triangles[i + 1]], at[triangles[i + 2]]]
    sum += (a[0] * (b[1] * d[2] - b[2] * d[1]) + a[1] * (b[2] * d[0] - b[0] * d[2]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6
  }
  return { sum, low, high }
}

describe('models from files', () => {
  test('are as high as asked, stand on the ground, and face outward', async () => {
    for (const [f, height] of [[walkerFile, 54], [deerFile, 76], [robotFile, 50]] as const) {
      const { sum, low, high } = volume((await load(f)).tall(height))
      expect(high - low).toBeCloseTo(height, 1)
      expect(Math.abs(low)).toBeLessThan(height * 0.03)
      expect(sum).toBeGreaterThan(0)
    }
  })
  test('tall can be said before or after loading, and again', async () => {
    const f = await small(sign())
    for (const height of [10, 40, 3]) { f.tall(height); const { low, high } = volume(f); expect(high - low).toBeCloseTo(height, 4) }
  })
  test('the front is x, and their left hand is on the left', async () => {
    const { skeleton } = (await load(walkerFile)).tall(54).mesh, m = new Float64Array(12), pose = skeleton!.pose([])
    skeleton!.hold('Hand.R', pose, m)
    expect(m[7]).toBeGreaterThan(5)
    // At rest, what is held stands as it was made.
    expect([...m].filter((_, i) => i % 4 < 3).map((v) => Math.round(v * 1e5) / 1e5 + 0)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1])
    // The nose is in front.
    const { corners } = walkerFile.mesh
    let front = 0, back = 0
    for (let i = 0; i < corners.length; i += MESH_STRIDE) { const [x, , h] = bent(corners, new Uint32Array(corners.buffer), i, pose.rows); if (h > 36 && h < 38.5) { front = Math.max(front, x); back = Math.min(back, x) } }
    expect(front).toBeGreaterThan(-back + 0.5)
  })
  test('every corner follows joints that add up to one, in every file', async () => {
    for (const f of [walkerFile, deerFile, robotFile]) {
      const { corners, skeleton } = (await load(f)).mesh, words = new Uint32Array(corners.buffer)
      for (let i = 0; i < corners.length; i += MESH_STRIDE) {
        const w = words[i + 10], j = words[i + 9]
        expect((w & 255) + (w >>> 8 & 255) + (w >>> 16 & 255) + (w >>> 24)).toBe(255)
        expect(Math.max(j & 255, j >>> 8 & 255, j >>> 16 & 255, j >>> 24)).toBeLessThan(skeleton!.count)
      }
    }
  })
  test('clips move from key to key, repeat, or stop at their end', async () => {
    const f = (await small(sign())).tall(20), { Rise } = f.clips
    const low = (time: number, clip = Rise) => volume(f, [{ clip, time, much: 1 }]).low
    expect([0, 0.25, 0.5, 1.25, -0.25].map((t) => low(t))).toEqual([0, 5, 10, 5, 15].map((v) => expect.closeTo(v, 3)))
    expect([0.25, 1, 7].map((t) => low(t, Rise.once))).toEqual([5, 20, 20].map((v) => expect.closeTo(v, 3)))
    expect(Rise.once).toBe(Rise.once)
    expect(low(0.5, { ...Rise, channels: [{ node: 0, path: 0, times: new Float32Array([0, 1]), values: new Float32Array([0, 0, 0, 0, 2, 0]), how: 1 }] } as never)).toBe(0)
  })
  test('a loop has no jump where it starts again', async () => {
    for (const f of [walkerFile, deerFile]) for (const clip of Object.values((await load(f)).clips)) {
      if (clip.name === 'Light') continue
      const [a, b] = [0, clip.seconds - 1e-4].map((time) => f.mesh.skeleton!.pose([{ clip, time, much: 1 }]).rows)
      expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeLessThan(0.1)
    }
  })
  test('pictures and see-through parts are kept', async () => {
    const { parts } = (await small(sign())).mesh
    expect(parts).toHaveLength(1)
    expect(parts[0]).toMatchObject({ count: 6, holes: true, both: false })
    expect(parts[0].picture!.levels).toHaveLength(1)
    expect([...parts[0].picture!.levels[0].pixels]).toEqual([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0])
    const soft = await small(sign({ change: (j) => { j.samplers = undefined; j.materials[0].alphaMode = undefined } }))
    expect(soft.mesh.parts[0].picture!.levels.map((l) => l.width)).toEqual([2, 1])
    expect(soft.mesh.parts[0].picture!.levels[0].pixels[15]).toBe(255)
  })
  test('a file without animations has its places in the corners', async () => {
    const { mesh } = await small(sign({ change: (j) => { j.animations = undefined; j.nodes[0] = { mesh: 0, translation: [0, 5, 0], scale: [-1, 1, 3] } } }))
    expect(mesh.skeleton).toBeNull()
    expect([mesh.corners[0], mesh.corners[1], mesh.corners[2]]).toEqual([0, -1, 5])
    // Mirrored from left to right it still looks to where it did, and so do its triangles.
    expect(mesh.corners[3]).toBeCloseTo(1)
    const [a, b, c] = [0, 1, 2].map((i) => mesh.corners.subarray(mesh.triangles[i] * MESH_STRIDE, mesh.triangles[i] * MESH_STRIDE + 3))
    expect((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])).toBeGreaterThan(0)
  })
  test('mistakes are explained', () => {
    const say = (bytes: Uint8Array) => { try { readGlb(bytes); return 'fine' } catch (e) { return (e as Error).message } }
    expect(say(new Uint8Array(40))).toContain('not a .glb')
    expect(say(sign().subarray(0, 300))).toContain('damaged')
    expect(say(sign({ change: (j) => { j.extensionsRequired = ['KHR_draco_mesh_compression'] } }))).toContain('without compression')
    expect(say(sign({ change: (j) => { j.buffers[0].uri = 'a.bin' } }))).toContain('one .glb file')
    expect(say(sign({ change: (j) => { j.meshes[0].primitives[0].mode = 1 } }))).toContain('no mesh')
    expect(say(sign({ change: (j) => { j.accessors[0].count = 9999 } }))).toContain('too short')
    expect(() => robotFile.clips.Swim).toThrow('robot.glb has no animation "Swim". It has: Dance,')
    expect(() => robotFile.mesh.scale(2)).toThrow('tall()')
  })
  test('JPEG pictures become PNG for Windows', async () => {
    const image = encode({ width: 8, height: 8, data: Buffer.alloc(256, 200) }, 95).data, before = sign({ image, type: 'image/jpeg' }), after = forWindows('a.glb', before)
    expect(readPng(readGlb(after).images[0])).toMatchObject({ width: 8, height: 8 })
    expect(Math.abs(readPng(readGlb(after).images[0]).pixels[0] - 200)).toBeLessThan(4)
    // As words, because a color read as a number can be NaN.
    const words = (b: Uint8Array) => new Uint32Array(readGlb(b).corners.buffer)
    expect(words(after)).toEqual(words(before))
    expect(openGlb(after).json.buffers![0].byteLength).toBe(openGlb(after).data.length)
    expect(forWindows('a.glb', sign())).toEqual(sign())
    expect(() => forWindows('a.glb', sign({ image: new Uint8Array(20) }))).toThrow('PNG or JPEG')
  })
})

class Show extends Scene {
  view = perspective({ away: 200 })
  systems = [animate]
  enter() { this.camera.width = 900; this.camera.height = 600 }
  draw() { this.paint(new Quads(), 1); return this.view.solids }
}

describe('in a scene', () => {
  test('another clip starts at its beginning, and fades in', async () => {
    await load(walkerFile)
    const scene = simulate(new Show(), 0.1), { Walk, Run, Stand } = walkerFile.clips
    const state = scene.world.spawn(Transform, Model.with({ mesh: walkerFile.mesh }), Animated.with({ clip: Walk, fade: 0.2 })).get(Animated)
    simulate(scene, 0.4)
    expect(state.playing.map((p) => p.clip.name)).toEqual(['Walk'])
    state.clip = Run
    simulate(scene, 0.1)
    expect(state.time).toBeCloseTo(0.1, 2)
    expect(state.playing.map((p) => p.much)).toEqual([1, expect.closeTo(0.5, 1)])
    state.clip = Stand
    simulate(scene, 0.05)
    expect(state.playing.map((p) => p.clip.name)).toEqual(['Walk', 'Run', 'Stand'])
    simulate(scene, 0.4)
    expect(state.playing.map((p) => p.clip.name)).toEqual(['Stand'])
    // A game that cannot decide does not fill the memory.
    for (let i = 0; i < 200; i++) { state.clip = i % 2 ? Walk : Run; scene.tick() }
    expect(state.playing.length).toBeLessThan(8)
    state.clip = Run; state.time = 0.25
    scene.tick()
    expect(state.time).toBeGreaterThan(0.25)
  })
  test('no jump is seen while clips change, even in the middle of a change', async () => {
    await load(walkerFile)
    walkerFile.tall(54)
    const scene = simulate(new Show(), 0.1), names = ['Walk', 'Stand', 'Run', 'Light', 'Jump', 'Stand', 'Cheer', 'Stand']
    const e = scene.world.spawn(Transform, Model.with({ mesh: walkerFile.mesh }), Animated.with({ clip: walkerFile.clips.Stand })), state = e.get(Animated)
    let before: Float32Array = walkerFile.mesh.skeleton!.pose([]).worlds.slice(), most = 0, where = ''
    simulate(scene, 0.3)
    for (let i = 0; i < 400; i++) {
      if (i % 11 === 0) state.clip = walkerFile.clips[names[(i / 11) % names.length]]
      scene.tick()
      const { worlds } = walkerFile.mesh.skeleton!.pose(state.playing)
      if (i) for (let k = 3; k < worlds.length; k += 4) { const d = Math.abs(worlds[k] - before[k]) * 30; if (d > most) { most = d; where = `${walkerFile.mesh.skeleton!.names[k / 12 | 0]} ${state.playing.map((p) => p.clip.name + p.much.toFixed(2))}` } }
      before = worlds.slice()
    }
    // The feet of someone who runs move about 3 units in a 120th of a second.
    expect(`${most < 4} ${most} ${where}`).toStartWith('true')
  })
  test('what a joint holds goes with it, and equal models with other poses are drawn at once', async () => {
    const f = (await small(sign())).tall(20), scene = simulate(new Show(), 0.1), ball = Mesh.ball(2)
    const spawn = (x: number, time: number) => scene.world.spawn(Transform.with({ x, rotation: Math.PI / 2, scale: 2 }), Model.with({ mesh: f.mesh }), Animated.with({ clip: f.clips.Rise, playing: [{ clip: f.clips.Rise, time, much: 1 }] }))
    spawn(-20, 0.25).spawn(Transform.with({ x: 3 }), Held.with({ joint: 'Sign' }), Model.with({ mesh: ball }))
    spawn(20, 0.75)
    const { batches, things, jointCount } = scene.draw()
    const signs = batches.find((b) => b.mesh === f.mesh)!, o = batches.find((b) => b.mesh === ball)!.start * SOLID_STRIDE
    expect(signs.count).toBe(2)
    expect(jointCount).toBe(2)
    expect([0, 1].map((i) => things[(signs.start + i) * SOLID_STRIDE + 14]).sort()).toEqual([0, 1])
    // 3 in front of it, a quarter of the way up, and all of it twice as large.
    expect([things[o + 3], things[o + 7], things[o + 11]]).toEqual([-20, 6, 10].map((v) => expect.closeTo(v, 3)))
  })
  test('a wrong joint is explained, and nothing breaks before the file is there', async () => {
    const f = await small(sign()), scene = simulate(new Show(), 0.1)
    scene.world.spawn(Transform, Model.with({ mesh: f.mesh })).spawn(Transform, Held.with({ joint: 'Hand' }), Model.with({ mesh: Mesh.ball(2) }))
    expect(() => scene.draw()).toThrow('no joint "Hand". There are: Sign')
    const early = new Made('late.glb', '', 1, { Go: 1 }), other = simulate(new Show(), 0.1)
    other.world.spawn(Transform, Model.with({ mesh: early.mesh }), Animated.with({ clip: early.clips.Go })).spawn(Transform, Held.with({ joint: 'Hand' }), Model.with({ mesh: Mesh.ball(2) }))
    expect(simulate(other, 0.1).draw().batches).toHaveLength(2)
  })
  test('a crowd is quick', async () => {
    await load(robotFile)
    robotFile.tall(50)
    const scene = simulate(new Show(), 0.1)
    for (let i = 0; i < 100; i++) scene.world.spawn(Transform.with({ x: i % 10 * 12 - 60, y: (i / 10 | 0) * 12 - 60 }), Model.with({ mesh: robotFile.mesh }), Animated.with({ clip: robotFile.clips.Running, time: i / 50 }))
    simulate(scene, 0.1)
    for (let i = 0; i < 60; i++) scene.draw()
    expect(scene.view.solids.jointCount).toBe(100 * robotFile.mesh.skeleton!.count)
    const from = performance.now()
    for (let i = 0; i < 60; i++) scene.draw()
    const each = (performance.now() - from) / 60
    console.log(`100 robots with ${robotFile.mesh.skeleton!.count} joints: ${each.toFixed(1)} ms per picture`)
    expect(each).toBeLessThan(25)
  })
})

// Sounds with a place, music, rumble and fullscreen in a browser.
// Usage: node tests/controls.mjs   (CHROME=/path/to/chrome)
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

let failed = false
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); failed ||= !ok }
const server = await serve('tests/assets')
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 800, height: 500 } })
page.on('pageerror', (e) => check(false, e.message))
await page.goto(server.url)
await page.waitForFunction(() => window.game?.scene?.constructor.name === 'Assets', null, { timeout: 20000 })
await page.mouse.click(700, 450)

await page.evaluate(() => {
  const { context, main } = game.host.sound
  const split = context.createChannelSplitter(2)
  main.connect(split)
  const ears = [0, 1].map((i) => { const a = context.createAnalyser(); a.fftSize = 2048; split.connect(a, i); return a })
  /** How loud it is in both ears right now. */
  window.hear = () => ears.map((a) => { const f = new Float32Array(2048); a.getFloatTimeDomainData(f); return Math.sqrt(f.reduce((s, v) => s + v * v, 0) / 2048) })
  window.tone = async (hz) => {
    const wave = Float32Array.from({ length: 44100 }, (_, i) => Math.sin(i / 44100 * hz * Math.PI * 2) * 0.5)
    return { channels: [wave], rate: 44100, load: async () => {}, seconds: 1 }
  }
})
const hear = async (ms = 250) => { await page.waitForTimeout(ms); return page.evaluate(() => hear()) }
await page.evaluate(async () => { window.at = { x: 0, y: 0 }; window.voice = game.scene.audio.play(await tone(440), { loop: true, at, reach: 400 }) })
const middle = await hear()
check(middle[0] > 0.1 && Math.abs(middle[0] - middle[1]) < 0.01, `a sound in the middle is in both ears (${middle.map((v) => v.toFixed(2))})`)
await page.evaluate(() => { at.x = -200 })
const left = await hear()
check(left[0] > left[1] * 2 && left[0] < middle[0], `from the left it is louder there, and quieter further away (${left.map((v) => v.toFixed(3))})`)
await page.evaluate(() => { at.x = 500 })
check(Math.max(...await hear()) < 0.002, 'out of reach there is nothing')
await page.evaluate(() => { voice.stop() })

const music = await page.evaluate(async () => {
  const { audio } = game.scene
  const [one, two] = [await tone(220), await tone(330)]
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const loud = async (ms) => { let m = 0, l = 9; for (const end = performance.now() + ms; performance.now() < end; await wait(20)) { const [v] = hear(); m = Math.max(m, v); l = Math.min(l, v) } return [l, m] }
  audio.music(one, { volume: 0.5 })
  await wait(200)
  const alone = await loud(200)
  audio.music(two, { volume: 0.5, fade: 0.6 })
  const over = await loud(600)
  await wait(150)
  const after = await loud(200)
  const voices = audio.voices.size
  audio.music(two, { volume: 0.5 })
  const same = audio.voices.size === voices
  audio.music(null, { fade: 0.2 })
  await wait(400)
  return { alone, over, after, same, silent: hear()[0] }
})
check(Math.abs(music.alone[1] - music.after[1]) < 0.03 && music.over[0] > music.alone[1] * 0.4 && music.same && music.silent < 0.002,
  `music fades over without a gap (${[...music.alone, ...music.over, ...music.after].map((v) => v.toFixed(2)).join(' ')}), and ends`)

const shaken = await page.evaluate(() => {
  const calls = []
  navigator.getGamepads = () => [null, { index: 1, vibrationActuator: { playEffect: async (...a) => { calls.push(a) } } }, { }]
  game.input.rumble(0.5, 0.2)
  game.pad = true
  game.input.rumble(0.5, 0.2)
  return calls
})
check(JSON.stringify(shaken) === '[["dual-rumble",{"duration":200,"strongMagnitude":0.5,"weakMagnitude":0.5}]]', 'a gamepad shakes, if it is used')

// Scenes that say what they hear.
await page.evaluate(() => {
  const s = game.scene
  window.got = []
  s.wheel = (p, dy) => got.push(`wheel ${dy}`)
  s.typed = (t) => got.push(`typed ${t}`)
  s.dropped = async (files, p) => { got.push(`${files[0].name} ${files[0].size} ${await files[0].text()} ${Math.round(p.screenX)}`) }
})
const got = () => page.evaluate(() => got.splice(0).join('; '))
await page.mouse.move(700, 450)
await page.mouse.wheel(0, 120)
await page.keyboard.type('h')
// A layout that has this key.
await page.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'É', code: 'Digit2' })))
await page.keyboard.type(' ')
await page.keyboard.press('Control+b')
await page.keyboard.press('Enter')
await page.waitForTimeout(200)
const heard = await got()
check(heard === 'wheel 120; typed h; typed É; typed  ', `the wheel and letters (${heard})`)
const dropped = await page.evaluate(() => {
  const data = new DataTransfer()
  data.items.add(new File(['hello'], 'note.txt', { type: 'text/plain' }))
  const to = document.querySelector('canvas'), fire = (type) => { const e = new DragEvent(type, { dataTransfer: data, clientX: 600, clientY: 440, bubbles: true, cancelable: true }); to.dispatchEvent(e); return e.defaultPrevented }
  return [fire('dragover'), fire('drop')].join()
})
await page.waitForTimeout(100)
const note = await got()
check(dropped === 'true,true' && note === 'note.txt 5 hello 600', `a dropped file (${note})`)

const cursor = () => page.evaluate(() => getComputedStyle(document.querySelector('canvas')).cursor.slice(0, 26))
const cursors = [await cursor()]
await page.evaluate(() => { game.cursor = 'none' })
cursors.push(await cursor())
await page.evaluate(() => { const sheet = game.scene.constructor && { rect: () => [0, 0, 2, 2], width: 2, pixels: new Uint8ClampedArray(16).fill(255) }; game.cursor = { sheet, x: 1 } })
cursors.push(await cursor())
check(cursors.join('|') === 'auto|none|url("data:image/png;base64', `the cursor (${cursors.join(' | ')})`)
await page.evaluate(() => { game.cursor = 'default' })

await page.context().grantPermissions(['clipboard-read', 'clipboard-write', 'accelerometer', 'gyroscope'])
const board = await page.evaluate(async () => [await game.clipboard.write('AB12 ü'), await game.clipboard.read()].join())
check(board === 'true,AB12 ü', `the clipboard (${board})`)

await page.evaluate(() => { game.scene.pointerMove = (p) => got.push([p.screenX, p.dx, p.dy].map(Math.round).join('/')) })
await page.mouse.click(700, 450)
await got()
const lock = await page.evaluate(async () => [await game.lockPointer(), game.pointerLocked.value].join())
await page.mouse.move(710, 445)
await page.waitForTimeout(150)
const pulled = await got()
await page.evaluate(() => game.unlockPointer())
await page.waitForTimeout(150)
const free = await page.evaluate(() => game.pointerLocked.value)
check(lock === 'true,true' && pulled === '700/10/-5' && !free, `the mouse can be locked (${lock}, ${pulled})`)

const four = await page.evaluate(async () => {
  const pads = [0, 1].map((index) => ({ index, id: 'p' + index, connected: true, mapping: 'standard', axes: [index ? -1 : 1, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0 })) }))
  navigator.getGamepads = () => pads
  dispatchEvent(new Event('gamepadconnected'))
  await new Promise((r) => setTimeout(r, 200))
  const all = game.input.players.map((p) => p.number + ':' + p.axis('StickLeft', 'StickRight')).join()
  pads.shift()
  await new Promise((r) => setTimeout(r, 200))
  return all + ' ' + game.input.players.map((p) => p.number).join()
})
check(four === '0:1,1:-1 1', `two gamepads are two players (${four})`)

// How a phone is held. The sensor feels what holds it, so upright is +9.81 along y.
const tilt = await page.evaluate(async () => {
  const none = await game.feelMotion()
  const hold = (x, y, z, more = 0) => dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: x + more, y, z }, acceleration: { x: more, y: 0, z: 0 } }))
  const asked = game.feelMotion()
  const sensor = setInterval(() => hold(-9.81, 0, 0), 16)
  const there = await asked
  clearInterval(sensor)
  const { x, y } = game.input.tilt
  hold(-9.81, 0, 0, 30)
  const shake = game.input.shake
  game.stopMotion()
  hold(0, 9.81, 0)
  return [none, there, x.toFixed(2), Math.abs(y).toFixed(2), Math.round(shake), game.input.tilt.x].join()
})
check(tilt === 'false,true,1.00,0.00,30,0', `a tilted phone (${tilt})`)

const full = () => page.evaluate(() => [game.fullscreen.value, Boolean(document.fullscreenElement)].join())
// To the browser, a script from here is like a click. The page is told that it was not.
await page.evaluate(() => {
  const own = Object.getOwnPropertyDescriptor(Navigator.prototype, 'userActivation')
  Object.defineProperty(navigator, 'userActivation', { configurable: true, get: () => ({ isActive: false }) })
  addEventListener('pointerup', () => { Object.defineProperty(navigator, 'userActivation', own) }, { capture: true, once: true })
  game.fullscreen.value = true
})
await page.waitForTimeout(200)
const early = await full()
await page.mouse.click(700, 450)
await page.waitForFunction(() => document.fullscreenElement, null, { timeout: 3000 }).catch(() => {})
check(early === 'true,false' && await full() === 'true,true', 'fullscreen waits for a click')
await page.evaluate(() => document.exitFullscreen())
await page.waitForTimeout(300)
check(await full() === 'false,false', 'and the game knows when the player leaves it')
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

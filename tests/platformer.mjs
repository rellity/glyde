// Plays Ember in a real browser: keys, a gamepad, touch, changing keys, the debug view,
// and what happens after a mistake in the game or in another tab.
// Usage: node tests/platformer.mjs [wide|phone|crash ...]   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const parts = process.argv.length > 2 ? process.argv.slice(2) : ['wide', 'phone', 'crash']
const server = await serve('platformer')
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan',
    '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
const errors = []
async function open(options) {
  const page = await browser.newPage(options)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && /glyde|rror/.test(m.text()) && errors.push(m.text()))
  // A gamepad that the test can hold.
  await page.addInitScript(() => {
    const pad = { connected: true, mapping: 'standard', id: 'test', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }
    globalThis.pad = { on: false, ...pad }
    navigator.getGamepads = () => (globalThis.pad.on ? [globalThis.pad] : [])
  })
  await page.goto(server.url)
  await page.waitForFunction(() => globalThis.game?.scene?.hero && game.frames > 2, null, { timeout: 20000 })
  return page
}
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 }).then(() => true, () => false)
const button = (page, name) => page.getByRole('button', { name })
const x = (page) => page.evaluate(() => game.scene.hero.at.x)
const put = (page, column, row, seconds = 0.5) => page.evaluate(([c, r, s]) => { game.scene.hero.put(c * 16 + 8, r * 16); game.scene.camera.follow(game.scene.hero.entity, { smooth: 0.09, ahead: 0.35, restY: 14 }); for (let i = 0; i < s * 120; i++) game.scene.tick() }, [column, row, seconds])
const shot = async (page, name) => { await page.waitForTimeout(300); await page.screenshot({ path: `tests/out/platformer-${name}.png` }) }

async function wide() {
  const page = await open({ viewport: { width: 1280, height: 720 } })
  await shot(page, 'start')
  const start = await x(page)
  await page.keyboard.down('ArrowRight')
  check(await until(page, (s) => game.scene.hero.at.x > s + 40, start), 'arrow keys run')
  await page.keyboard.up('ArrowRight')
  await page.keyboard.down('Space')
  check(await until(page, () => game.scene.hero.mover.vy < 0), 'Space jumps')
  await page.keyboard.up('Space')
  check(await page.evaluate(() => Math.abs(game.scene.camera.viewX - game.scene.hero.at.x) < 500 && game.scene.camera.bounds.left >= -0.01), 'the camera follows and stays in the level')

  // The gamepad.
  await page.evaluate(() => { pad.on = true; dispatchEvent(new Event('gamepadconnected')) })
  await put(page, 5, 13)
  await page.evaluate(() => { pad.axes[0] = 1 })
  const from = await x(page)
  check(await until(page, (s) => game.scene.hero.at.x > s + 30, from), 'the stick of a gamepad runs')
  await page.evaluate(() => { pad.axes[0] = 0; pad.buttons[9].value = 1 })
  check(await button(page, 'Go on').waitFor({ timeout: 8000 }).then(() => true, () => false), 'Start pauses')
  await page.evaluate(() => { pad.buttons[9].value = 0; pad.buttons[13].value = 1 })
  check(await until(page, () => document.activeElement?.textContent === 'Change the keys'), 'the gamepad moves through the menu')
  await page.evaluate(() => { pad.buttons[13].value = 0 })
  await page.waitForTimeout(100)
  await shot(page, 'pause')
  await page.evaluate(() => { pad.buttons[0].value = 1 })
  check(await button(page, 'Done').waitFor({ timeout: 8000 }).then(() => true, () => false), 'A presses')
  await page.evaluate(() => { pad.buttons[0].value = 0 })

  // Another key for jumping.
  await button(page, /^Jump/).click()
  await page.getByText('Press the new key').waitFor()
  await page.keyboard.press('KeyJ')
  check(await until(page, () => [...document.querySelectorAll('button')].some((b) => /^JumpJ, Gamepad A/.test(b.textContent))), 'a key can be changed')
  await shot(page, 'keys')
  await button(page, 'Done').click()
  await button(page, 'Go on').click()
  await page.evaluate(() => { game.scene.hero.mover.vy = 0; pad.on = false })
  await page.keyboard.down('KeyJ')
  check(await until(page, () => game.scene.hero.mover.vy < -50), 'the new key jumps')
  await page.keyboard.up('KeyJ')
  await page.reload()
  await page.waitForFunction(() => globalThis.game?.scene?.hero && game.frames > 2)
  check(await page.evaluate(() => game.scene.actions.value.jump[0]) === 'KeyJ', 'and is still there after a reload')

  for (const [name, c, r] of [['steps', 43, 10], ['lift', 56, 13], ['crate', 69, 12], ['spikes', 88, 8], ['spring', 109, 10], ['end', 141, 13]]) {
    await put(page, c, r, 0.35)
    await shot(page, name)
  }
  await put(page, 43, 10)
  await page.keyboard.press('F2')
  await shot(page, 'debug')
  check(await page.evaluate(() => game.debug !== null), 'F2 shows the debug view')
  await page.keyboard.press('F2')
  await put(page, 145, 13, 0.4)
  check(await button(page, 'Play again').waitFor({ timeout: 8000 }).then(() => true, () => false), 'the last fire ends the level')
  await shot(page, 'won')
  await button(page, 'Play again').click()
  check(await until(page, () => !game.scene.won.peek() && game.scene.hero.at.x < 100), 'and it can be played again')
  await page.close()
}

async function phone() {
  const page = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  await shot(page, 'phone')
  const right = await button(page, 'Run right').boundingBox(), jump = await button(page, 'Jump').boundingBox()
  const cdp = await page.context().newCDPSession(page)
  const middle = (b, id) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2, id })
  const start = await x(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [middle(right, 1)] })
  check(await until(page, (s) => game.scene.hero.at.x > s + 25, start), 'holding a button on the screen runs')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [middle(right, 1), middle(jump, 2)] })
  check(await until(page, () => game.scene.hero.mover.vy < -50 && game.scene.hero.mover.vx > 50), 'two fingers run and jump')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  check(await until(page, () => game.scene.hero.mover.floor && Math.abs(game.scene.hero.mover.vx) < 5), 'letting go stops')
  await put(page, 31, 11, 0.3)
  await shot(page, 'phone-2')
  await page.close()
}

async function crash() {
  const page = await open({ viewport: { width: 900, height: 600 } })
  // Another tab: silent, paused, and the keys are let go.
  await page.keyboard.press('KeyM') // sound may start after a key
  await page.evaluate(() => {
    globalThis.hidden = false
    Object.defineProperty(document, 'hidden', { get: () => globalThis.hidden })
    globalThis.sound = () => game.host.sound.context.state
  })
  check(await until(page, () => sound() === 'running'), 'sound plays')
  await page.evaluate(() => { hidden = true; document.dispatchEvent(new Event('visibilitychange')) })
  check(await until(page, () => sound() === 'suspended' && game.scene.paused.peek()), 'in another tab the game is silent and pauses')
  await page.evaluate(() => { hidden = false; document.dispatchEvent(new Event('visibilitychange')) })
  check(await until(page, () => sound() === 'running'), 'the sound comes back')
  await button(page, 'Go on').click()

  const seen = errors.length
  await page.evaluate(() => { game.scene.step = () => { throw new TypeError('The bag has no bottom') } })
  check(await page.getByRole('heading', { name: 'The game stopped' }).waitFor({ timeout: 8000 }).then(() => true, () => false), 'a mistake in a step shows a message')
  check(await page.getByText('TypeError: The bag has no bottom').count() > 0, 'which says what it was')
  await shot(page, 'crash')
  check(errors.splice(seen).filter((e) => e.includes('no bottom')).length === 1, 'the browser hears about it once')
  await button(page, 'Start again').click()
  check(await until(page, () => game.scene.hero && !game.scene.paused.peek() && game.scene.steps > 30), 'and the game can start again')

  // A scene that cannot even begin.
  await page.evaluate(() => { const Q = game.scene.constructor; globalThis.enter = Q.prototype.enter; Q.prototype.enter = () => { throw new Error('No level') }; game.scene.restart() })
  check(await page.getByText('No level').first().waitFor({ timeout: 8000 }).then(() => true, () => false), 'also when the next scene cannot begin')
  errors.length = seen
  await page.close()
}

const all = { wide, phone, crash }
for (const part of parts) { console.log(part); await all[part]() }
check(errors.length === 0, `no errors ${errors.join(' | ')}`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

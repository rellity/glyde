// Plays Overland in a real browser: the menu, keys, pausing, falling over, the end of a road, the workshop, and touch.
// Usage: node tests/overland.mjs [wide|phone ...]   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const parts = process.argv.length > 2 ? process.argv.slice(2) : ['wide', 'phone']
const server = await serve('overland')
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
  await page.goto(server.url, { waitUntil: 'commit' })
  check(await page.getByText('Overland').first().waitFor({ state: 'attached', timeout: 5000 }).then(() => true, () => false), 'the name is in the page before the game')
  await page.waitForFunction(() => globalThis.game?.scene?.lorry && game.frames > 2, null, { timeout: 30000 })
  return page
}
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 20000 }).then(() => true, () => false)
const button = (page, name) => page.getByRole('button', { name })
const seen = (page, name) => button(page, name).waitFor({ timeout: 15000 }).then(() => true, () => false)
const shot = async (page, name) => { await page.waitForTimeout(400); await page.screenshot({ path: `tests/out/overland-${name}.png` }) }
/** Drives faster than the clock, until some place or the end. */
const go = (page, to, speed = 240) => page.evaluate(([to, speed]) => {
  const g = game.scene
  for (let i = 0; i < 90 * 120 && g.lorry.x < to && !g.result.peek() && g.state.peek() !== 'failed'; i++) {
    g.touch.value = g.lorry.speed < speed ? 1 : g.lorry.speed > speed + 50 ? -1 : 0
    g.tick()
    g.camera.update(1 / 120, (e) => g.placeOf(e, 1))
  }
  g.touch.value = 0
}, [to, speed])
const driving = (page, number) => until(page, (n) => game.scene.lorry && !('page' in game.scene) && game.scene.number === n && game.scene.steps > 5, number)

async function wide() {
  const page = await open({ viewport: { width: 1280, height: 720 } })
  await shot(page, 'menu')
  check(await until(page, () => game.scene.lorry.x > 5), 'the truck drives behind the menu')
  await button(page, 'Roads').click()
  check(await seen(page, /The river/), 'the menu lists the roads')
  await button(page, /The river/).click()
  await shot(page, 'roads')
  check(await page.evaluate(() => 'page' in game.scene), 'a closed road stays closed')
  await button(page, 'Back').click()
  await button(page, 'Drive').click()
  check(await driving(page, 0), 'Drive starts the first road')
  await page.waitForTimeout(800)
  await shot(page, 'start')

  await page.keyboard.down('ArrowRight')
  check(await until(page, () => game.scene.lorry.x > 60 && game.scene.state.peek() === 'driving'), 'the arrow key drives')
  await page.keyboard.up('ArrowRight')
  await page.keyboard.press('Escape')
  check(await seen(page, 'Go on') && await page.evaluate(() => game.scene.paused.peek()), 'Escape pauses')
  await shot(page, 'pause')
  await button(page, 'Go on').click()
  await page.keyboard.press('KeyR')
  check(await until(page, () => game.scene.lorry && Math.abs(game.scene.lorry.x) < 20 && game.scene.state.peek() === 'ready'), 'R starts over at once')

  await go(page, 1e9)
  check(await seen(page, /^Next/), 'the depot ends the road')
  await shot(page, 'result')
  const earned = await page.evaluate(() => game.scene.result.peek().pay)
  check(earned > 0, `it pays ${earned}`)
  await button(page, 'Workshop').click()
  await button(page, /^Springs/).click()
  check(await until(page, (left) => [...document.querySelectorAll('*')].some((e) => e.children.length === 0 && e.textContent === String(left)), earned - 60), 'the workshop takes money')
  await shot(page, 'workshop')
  await button(page, 'Back').click()
  await button(page, /^Next/).click()
  check(await driving(page, 1), 'the next road opens')
  await page.waitForTimeout(800)
  await go(page, 1340)
  await shot(page, 'river')
  for (const [number, at, name] of [[2, 1420, 'quarry'], [3, 2300, 'ice'], [4, 3950, 'pass']]) {
    await page.evaluate((n) => { game.scene.number = n; game.scene.again() }, number)
    await driving(page, number)
    await go(page, at)
    await shot(page, name)
  }
  await page.reload()
  await page.waitForFunction(() => globalThis.game?.scene?.lorry && game.frames > 2, null, { timeout: 30000 })
  check(await seen(page, 'Drive: The river'), 'what was reached is still there after a reload')
  await page.close()
}

async function phone() {
  const page = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  await shot(page, 'phone-menu')
  await button(page, 'Drive').click()
  check(await driving(page, 0), 'a touch starts it')
  await page.waitForTimeout(800)
  const gas = await button(page, 'Gas').boundingBox(), brake = await button(page, 'Brake').boundingBox()
  const cdp = await page.context().newCDPSession(page)
  const middle = (b, id) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2, id })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [middle(gas, 1)] })
  check(await until(page, () => game.scene.lorry.speed > 40), 'holding Gas drives')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [middle(brake, 2)] })
  check(await until(page, () => game.scene.lorry.speed < -10), 'holding Brake stops, and goes back')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await go(page, 1500)
  await shot(page, 'phone')
  await go(page, 1e9)
  check(await seen(page, /^Next/), 'the end fits on a phone')
  await shot(page, 'phone-result')
  await page.close()

  const flat = await open({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  await shot(flat, 'flat-menu')
  await flat.evaluate(() => game.scene.again())
  await driving(flat, 0)
  await go(flat, 1500)
  await shot(flat, 'flat')
  await flat.close()
}

try { for (const part of parts) { console.log(part); await { wide, phone }[part]() } } catch (error) { failed = true; console.log(error) }
if (errors.length) { failed = true; console.log('  FAIL errors:', errors.slice(0, 5)) }
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

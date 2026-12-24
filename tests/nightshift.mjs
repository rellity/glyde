// Plays Night Shift in a real browser: the menu, being seen and caught, finishing a floor, touch and options.
// Usage: node tests/nightshift.mjs [wide|phone ...]   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const parts = process.argv.length > 2 ? process.argv.slice(2) : ['wide', 'phone']
const server = await serve('nightshift')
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
  await page.goto(server.url)
  check(await page.getByText('Night Shift').count() > 0, 'the name is in the page before the game')
  await page.waitForFunction(() => globalThis.game?.scene?.constructor.name === 'Menu' && game.frames > 2, null, { timeout: 20000 })
  return page
}
// Long, because a phone's screen is a lot to draw without a real GPU.
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 30000 }).then(() => true, () => false)
const button = (page, name) => page.getByRole('button', { name })
const shot = async (page, name) => { await page.waitForTimeout(250); await page.screenshot({ path: `tests/out/nightshift-${name}.png` }) }
/** Puts them somewhere, and moves the clock by hand so that pictures do not depend on this machine. */
const put = (page, column, row, seconds = 0.5) => page.evaluate(([c, r, s]) => {
  const { scene } = game
  Object.assign(scene.hero.at, { x: (c + 0.5) * 16, y: (r + 0.5) * 16 })
  scene.camera.follow(scene.hero.entity, { smooth: 0.1, ahead: 0.25 })
  for (let i = 0; i < s * 120; i++) scene.tick()
}, [column, row, seconds])
const museum = (page, floor) => until(page, (f) => game.scene.constructor.name === 'Museum' && game.scene.floor.guards.length === f + 2 && game.scene.steps > 5 && !game.curtain, floor)
const takeAll = async (page) => {
  const places = await page.evaluate(() => game.scene.floor.map.flatMap((line, r) => [...line].flatMap((s, c) => (/[123]/.test(s) ? [[c, r + 1]] : []))))
  for (const [c, r] of places) await put(page, c, r, 0.2)
}
const hold = (page, on) => page.evaluate((v) => { game.scene.paused.value = v }, on)

async function wide() {
  const page = await open({ viewport: { width: 1280, height: 720 } })
  await shot(page, 'menu')
  await button(page, 'Options').click()
  await button(page, /^Rumble/).click()
  check(await button(page, /^Rumble ?off/).waitFor({ timeout: 5000 }).then(() => true, () => false), 'options change')
  await shot(page, 'options')
  await button(page, 'Done').click()
  await button(page, 'Choose a floor').click()
  check(await button(page, /The vault/).isDisabled(), 'the last floor is closed at first')
  await button(page, 'Back').click()
  await button(page, 'Break in').click()
  check(await museum(page, 0), 'the game starts')
  await shot(page, 'start')

  const y = await page.evaluate(() => game.scene.hero.at.y)
  await page.keyboard.down('KeyW')
  check(await until(page, (v) => game.scene.hero.at.y < v - 20, y), 'W sneaks')
  await page.keyboard.up('KeyW')
  check(await page.getByText('Take the three pieces').count() === 0, 'the hint goes away')

  await hold(page, true)
  await hold(page, false)
  await put(page, 9, 10, 0)
  const seen = await page.evaluate(() => {
    const { scene } = game, [guard] = scene.guards
    Object.assign(guard.at, { x: 72, y: 168 }); guard.looks = 0
    for (let i = 0; i < 240 && guard.mood !== 'chase'; i++) { guard.looks = 0; scene.tick() }
    for (let i = 0; i < 12; i++) scene.tick()
    return [guard.mood, scene.sightings, scene.hunted]
  })
  check(seen.join() === 'chase,1,true', `a guard sees them, and the music changes (${seen})`)
  await shot(page, 'chase')
  check(await until(page, () => game.scene.hero.caught), 'they are caught')
  await page.waitForFunction(() => game.curtain?.covered > 0.5 && !game.curtain.opening, null, { timeout: 8000 }).catch(() => {})
  await page.screenshot({ path: 'tests/out/nightshift-iris.png' })
  check(await until(page, () => game.scene.steps > 5 && !game.scene.hero.caught && !game.curtain), 'and the floor starts again')

  await page.evaluate(() => { for (const g of game.scene.guards) { g.step = () => {}; Object.assign(g.at, { x: -900, y: -900 }) } })
  await takeAll(page)
  check(await page.getByText('Now get out').waitFor({ timeout: 5000 }).then(() => true, () => false), 'with all three pieces the door opens')
  await put(page, 14, 3, 0.4)
  await shot(page, 'door')
  await put(page, 14, 2, 0.2)
  check(await button(page, 'Next floor').waitFor({ timeout: 5000 }).then(() => true, () => false), 'going through it ends the floor')
  await shot(page, 'won')
  await button(page, 'Next floor').click()
  check(await museum(page, 1), 'the next floor starts')
  for (const [name, c, r] of [['kings', 16, 9], ['kings-2', 5, 13]]) { await put(page, c, r, 0); await page.waitForTimeout(250); await shot(page, name) }
  await page.evaluate(() => { for (const g of game.scene.guards) { g.step = () => {}; Object.assign(g.at, { x: -900, y: -900 }) } })
  await takeAll(page)
  await put(page, 4, 2, 0.2)
  await button(page, 'Next floor').click()
  check(await museum(page, 2), 'and the last one')
  await put(page, 6, 14, 2.2)
  await shot(page, 'vault')
  await page.keyboard.press('Escape')
  check(await button(page, 'Go on').waitFor({ timeout: 5000 }).then(() => true, () => false), 'Escape pauses')
  await shot(page, 'pause')
  await button(page, 'Leave the museum').click()
  check(await until(page, () => game.scene.constructor.name === 'Menu'), 'and leads to the menu')
  await page.reload()
  await page.waitForFunction(() => globalThis.game?.scene?.constructor.name === 'Menu')
  await button(page, 'Choose a floor').click()
  check(await button(page, /The vault/).isEnabled(), 'the floors stay open')
  await shot(page, 'floors')
  await page.close()
}

async function phone() {
  const page = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true })
  await shot(page, 'phone-menu')
  await button(page, 'Break in').tap()
  check(await museum(page, 0), 'the game starts')
  await shot(page, 'phone')
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const y = await page.evaluate(() => game.scene.hero.at.y)
  await touch('touchStart', { x: 110, y: 640, id: 1 })
  await touch('touchMove', { x: 110, y: 580, id: 1 })
  check(await until(page, (v) => game.scene.hero.at.y < v - 20, y), 'sliding a finger sneaks')
  await shot(page, 'phone-stick')
  const b = await button(page, 'Dash').boundingBox()
  await touch('touchStart', { x: 110, y: 580, id: 1 }, { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 2 })
  check(await until(page, () => Math.hypot(game.scene.hero.mover.vx, game.scene.hero.mover.vy) > 150 || game.scene.hero.rest > 0), 'a second finger dashes')
  await touch('touchEnd')
  check(await until(page, () => !game.scene.input.down('StickUp') && game.scene.hero.mover.vy === 0), 'letting go stops')
  await page.close()
}

const all = { wide, phone }
for (const part of parts) { console.log(part); await all[part]() }
check(errors.length === 0, `no errors ${errors.join(' | ')}`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

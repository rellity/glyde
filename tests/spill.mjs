// Plays Spill in a real browser: the menu, seats, keys, two people, a lost gamepad, all arenas, the winners, and touch.
// Usage: node tests/spill.mjs [wide|pad|phone ...]   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const parts = process.argv.length > 2 ? process.argv.slice(2) : ['wide', 'pad', 'phone']
const server = await serve('spill')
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
  check(await page.getByText('Spill').first().waitFor({ state: 'attached', timeout: 5000 }).then(() => true, () => false), 'the name is in the page before the game')
  await page.waitForFunction(() => globalThis.game?.scene?.court && game.scene.steps > 5, null, { timeout: 30000 })
  return page
}
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 20000 }).then(() => true, () => false)
const button = (page, name) => page.getByRole('button', { name })
const shot = async (page, name) => { await page.waitForTimeout(400); await page.screenshot({ path: `tests/out/spill-${name}.png` }) }
const round = (page, name) => until(page, (n) => game.scene.state && game.scene.arena.name === n && game.scene.steps > 3 && !game.curtain, name)
/** Faster than the clock. */
const run = (page, seconds) => page.evaluate((s) => { for (let i = 0; i < 120 * s; i++) game.scene.tick() }, seconds)
const me = (page, i = 0) => page.evaluate((i) => { const { x, y } = game.scene.court.rollers[i]; return { x, y } }, i)

async function wide() {
  const page = await open({ viewport: { width: 1280, height: 720 } })
  await run(page, 6)
  await shot(page, 'menu')
  await button(page, 'Who plays?').click()
  await button(page, /^Pink/).click()
  // From a good bot on. Gamepads are left out, because none is there.
  for (const next of ['Lazy bot', 'Nobody', 'You', 'Arrows']) {
    await button(page, /^Teal/).click()
    await button(page, new RegExp(`^Teal.*${next}`)).waitFor({ timeout: 5000 })
  }
  check(await button(page, /^Pink.*W A S D/).count() === 1 && await button(page, /^Teal.*Arrows/).count() === 1, 'two people sit down')
  await shot(page, 'seats')
  await button(page, 'Done').click()
  await button(page, 'Rounds').click()
  await button(page, /^Rounds.*1/).waitFor({ timeout: 5000 })
  await button(page, 'Rounds').click()
  check(await button(page, /^Rounds.*3/).waitFor({ timeout: 5000 }).then(() => true, () => false), 'three rounds')
  await button(page, /^Play$/).click()
  check(await round(page, 'The court'), 'the first round starts')
  await run(page, 3)
  const before = [await me(page, 0), await me(page, 1)]
  await page.keyboard.down('KeyD')
  await page.keyboard.down('ArrowLeft')
  await run(page, 0.8)
  await page.keyboard.up('KeyD')
  await page.keyboard.up('ArrowLeft')
  const after = [await me(page, 0), await me(page, 1)]
  check(after[0].x > before[0].x + 60 && after[1].x < before[1].x - 60, 'each has their own keys')
  await page.keyboard.press('Escape')
  check(await button(page, 'Go on').waitFor({ timeout: 10000 }).then(() => true, () => false), 'Escape pauses')
  await button(page, 'Go on').click()
  await run(page, 20)
  await shot(page, 'court')
  await run(page, 45)
  await button(page, 'Next round').click({ timeout: 15000 })
  check(await round(page, 'The pipes'), 'the second round')
  await run(page, 25)
  await shot(page, 'pipes')
  await run(page, 45)
  await button(page, 'Next round').click({ timeout: 15000 })
  check(await round(page, 'The cellar'), 'the third one is dark')
  await run(page, 20)
  await shot(page, 'cellar')
  // What is on screen has to be what is counted.
  const same = await page.evaluate(async () => {
    const { court, camera } = game.scene, picture = await game.picture()
    const by = picture.width / camera.width
    let right = 0, all = 0
    for (const r of court.rollers) for (let a = 0; a < 6; a++) {
      const x = r.x + Math.cos(a) * 34, y = r.y + Math.sin(a) * 34, who = court.at(x, y)
      if (who > 3 || court.rollers.some((o) => Math.hypot(o.x - x, o.y - y) < 32) || court.items.some((i) => Math.hypot(i.x - x, i.y - y) < 22)) continue
      const same = [[8, 0], [-8, 0], [0, 8], [0, -8]].every(([dx, dy]) => court.at(x + dx, y + dy) === who)
      if (!same) continue
      const c = picture.get(Math.round(((x - camera.viewX) * camera.zoom + camera.width / 2) * by), Math.round(((y - camera.viewY) * camera.zoom + camera.height / 2) * by))
      const [red, green, blue] = [c & 255, (c >>> 8) & 255, (c >>> 16) & 255]
      const hues = [red > 1.7 * green && red > 1.2 * blue, green > 1.5 * red, red > 1.5 * blue && green > 1.5 * blue, blue > 1.5 * red && blue > 1.5 * green]
      all++
      if (hues[who]) right++
    }
    return { right, all }
  })
  check(same.all >= 3 && same.right / same.all >= 0.8, `the paint on screen is the paint that counts (${same.right} of ${same.all})`)
  await run(page, 50)
  await button(page, 'To the winners').click({ timeout: 15000 })
  check(await until(page, () => game.scene.flags && game.scene.steps > 120), 'the winners')
  await shot(page, 'winners')
  await button(page, 'Back to the menu').click()
  check(await until(page, () => 'page' in game.scene && game.scene.steps > 3 && !game.curtain), 'back to the menu')
  check(await page.getByText(/^Most ever/).count() === 1, 'the best floor is kept')
}

/** A gamepad that is pulled out in the middle of a round. */
async function pad() {
  const page = await open({ viewport: { width: 1000, height: 640 } })
  await page.evaluate(() => {
    globalThis.pads = [{ index: 0, id: 'test', connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }]
    navigator.getGamepads = () => globalThis.pads
    dispatchEvent(new Event('gamepadconnected'))
  })
  await button(page, 'Who plays?').click()
  await until(page, () => game.scene.input.players.length === 1)
  for (let i = 0; i < 8 && !await button(page, /^Violet.*Gamepad 1/).count(); i++) { await button(page, /^Violet/).click(); await page.waitForTimeout(600) }
  check(await button(page, /^Violet.*Gamepad 1/).count() === 1, 'a gamepad takes a seat')
  await button(page, 'Done').click()
  await button(page, /^Play$/).click()
  check(await round(page, 'The court'), 'the round starts')
  await run(page, 3)
  const before = await me(page, 3)
  await page.evaluate(() => { pads[0].axes[0] = 1; pads[0].timestamp++ })
  await until(page, () => game.scene.input.player(0).value('right') > 0.5)
  await run(page, 0.5)
  check((await me(page, 3)).x > before.x + 30 && (await page.evaluate(() => game.scene.court.rollers[0].wish.x)) === 0, 'it moves only its own')
  await page.evaluate(() => { globalThis.pads = [null] })
  check(await page.getByText(/^Gamepad 1 is not connected/).first().waitFor({ timeout: 10000 }).then(() => true, () => false), 'pulling it out pauses, and says why')
  await shot(page, 'pad')
}

async function phone() {
  const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await shot(page, 'phone-menu')
  await button(page, /^Play$/).tap()
  check(await round(page, 'The court'), 'the round starts')
  await run(page, 3)
  const touch = await page.context().newCDPSession(page), send = (type, points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  const before = await me(page)
  await send('touchStart', [[120, 500]])
  await send('touchMove', [[170, 500]])
  await run(page, 0.6)
  const after = await me(page)
  check(after.x > before.x + 40, 'a finger rolls')
  const { x, y, width, height } = await button(page, 'Dash').boundingBox()
  await send('touchStart', [[170, 500], [x + width / 2, y + height / 2]])
  check(await until(page, () => game.scene.court.rollers[0].rest > 0), 'a second finger dashes')
  await shot(page, 'phone')
  await send('touchEnd', [])
  await run(page, 1)
  check(await page.evaluate(() => Math.hypot(game.scene.court.rollers[0].wish.x, game.scene.court.rollers[0].wish.y) === 0), 'letting go stops')
}

const all = { wide, pad, phone }
for (const part of parts) {
  console.log(part)
  await all[part]().catch((e) => check(false, e.message))
}
check(errors.length === 0, errors.length ? errors.join('\n') : 'no errors')
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

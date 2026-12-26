// Plays Last Light in a real browser: the menus by keyboard, pointer and touch, and a dawn.
// Usage: node tests/lastlight.mjs [wide|phone ...]   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const parts = process.argv.length > 2 ? process.argv.slice(2) : ['wide', 'phone']
const server = await serve('lastlight')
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
  await button(page, 'New game').waitFor({ timeout: 20000 })
  return page
}
const button = (page, name) => page.getByRole('button', { name })
const seen = (locator) => locator.waitFor({ timeout: 8000 }).then(() => true, () => false)
const focused = (page) => page.evaluate(() => document.activeElement?.textContent ?? '')
const shot = async (page, name) => { await page.waitForTimeout(500); await page.screenshot({ path: `tests/out/lastlight-${name}.png` }) }
/** Moves the clock by hand, so that pictures do not depend on how fast this machine draws. */
const advance = (page, seconds, safe = false) => page.evaluate(([s, safe]) => {
  const { scene } = game
  for (let i = 0; i < s * 120; i++) { if (i % 40 === 0) { const n = scene.nearest(); if (n) scene.aim = Math.atan2(n.y, n.x) } if (safe) scene.flames.value = 3; scene.tick() }
}, [seconds, safe])
/** The same, without turning the beam. */
const still = (page, seconds) => page.evaluate((s) => { for (let i = 0; i < s * 120; i++) game.scene.tick() }, seconds)

if (parts.includes('wide')) {
  const page = await open({ viewport: { width: 1280, height: 760 } })
  check(await focused(page) === 'New game', 'the first entry has the focus')
  await advance(page, 9)
  await shot(page, 'menu')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  check(await focused(page) === 'Options', 'arrow keys move through the menu')
  await still(page, 1.5)
  const aimed = await page.evaluate(() => {
    const b = document.activeElement.getBoundingClientRect()
    const to = game.scene.camera.toWorld(b.x + b.width / 2, b.y + b.height / 2)
    const d = Math.atan2(to.y, to.x) - game.scene.angle
    return Math.abs(d - Math.PI * 2 * Math.round(d / Math.PI / 2))
  })
  check(aimed < 0.05, `the beam points at it (${aimed.toFixed(3)} off)`)
  await page.keyboard.press('Enter')
  const slider = (name) => page.getByRole('slider', { name }), box = (name) => page.getByRole('checkbox', { name }), weather = page.getByRole('combobox', { name: 'Weather' })
  await slider('Music').focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft')
  await box('Shaking').click()
  await weather.click(); await page.getByRole('option', { name: 'Calm' }).click()
  await shot(page, 'options')
  await page.keyboard.press('Escape')
  check(await seen(button(page, 'New game')), 'Escape goes back')
  await button(page, 'How to play').click()
  await shot(page, 'help')
  await button(page, 'Back').click()
  await page.reload()
  await button(page, 'New game').waitFor({ timeout: 20000 })
  await button(page, 'Options').click()
  check(await box('Shaking').getAttribute('aria-checked') === 'false' && (await weather.textContent()).includes('Calm') && await slider('Music').inputValue() === '0.4', 'settings are still there after a reload')
  await box('Shaking').click()
  await weather.click(); await page.getByRole('option', { name: 'Fair' }).click()
  await button(page, 'Back').click()

  await button(page, 'New game').click()
  check(await seen(button(page, 'Pause')), 'a new game starts')
  await advance(page, 13)
  await shot(page, 'night')
  await page.keyboard.press('Escape')
  check(await seen(page.getByRole('heading', { name: 'Paused' })), 'Escape pauses')
  const steps = () => page.evaluate(() => game.scene.steps)
  const before = await steps()
  await shot(page, 'pause')
  check(await steps() === before, 'and time stands still')
  await button(page, 'Options').click()
  check(await seen(slider('Music')), 'options open from the pause menu')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  const goesOn = page.waitForFunction((n) => game.scene.steps > n, before, { timeout: 8000 }).then(() => true, () => false)
  check(await goesOn && await page.getByRole('heading', { name: 'Paused' }).count() === 0, 'Escape twice goes back to the game')

  await page.mouse.move(1200, 380)
  await page.waitForFunction(() => Math.cos(game.scene.aim) > 0.99, null, { timeout: 8000 }).catch(() => {})
  await still(page, 2)
  check(await page.evaluate(() => Math.cos(game.scene.angle) > 0.99), 'the beam follows the mouse')
  await page.evaluate(() => { game.scene.charge.value = 1; for (let i = 0; i < 5; i++) game.scene.spawnShade(i % 4, i) })
  await still(page, 4)
  // On a slow computer the shades would otherwise win before the key arrives.
  await page.evaluate(() => { game.scene.flames.value = 3 })
  await page.keyboard.press('Space')
  check(await page.waitForFunction(() => game.scene.charge.peek() < 1, null, { timeout: 8000 }).then(() => true, () => false), 'Space throws the flare')
  await page.evaluate(() => { game.scene.speed = 0; for (let i = 0; i < 40; i++) game.scene.tick() })
  await shot(page, 'flare')
  // Those were not part of the night.
  await page.evaluate(() => { game.scene.speed = 1; game.scene.flames.value = 3; for (let i = 0; i < 900; i++) { const n = game.scene.nearest(); if (n) game.scene.aim = Math.atan2(n.y, n.x); game.scene.flames.value = 3; game.scene.tick() } })
  for (let i = 0; i < 9 && await page.evaluate(() => game.scene.phase.peek() === 'night'); i++) await advance(page, 10, true)
  await shot(page, 'dawn')
  check(await page.evaluate(() => game.scene.phase.peek()) === 'dawn', 'dawn comes')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(300)
  check(await page.evaluate(() => game.scene.state.night === 2 && game.scene.state.upgrades.length === 1), 'an upgrade can be chosen by keyboard')
  await page.reload()
  await button(page, 'Continue, night 2').waitFor({ timeout: 20000 })      // like the first time
  check(await focused(page) === 'Continue, night 2', 'the run can be continued after closing the page')
  await shot(page, 'continue')
  await button(page, 'New game').click()
  check(await focused(page).then(() => seen(button(page, 'Keep it'))), 'a new game asks first')
  await button(page, 'Keep it').click()
  await button(page, 'Continue, night 2').click()
  await seen(button(page, 'Pause'))
  await page.evaluate(() => { for (let i = 0; i < 120 * 60; i++) { game.scene.aim = 0; game.scene.tick() } })
  check(await seen(page.getByRole('heading', { name: 'The light went out' })), 'losing ends the run')
  await shot(page, 'over')
  await button(page, 'Main menu').click()
  check(await seen(page.getByText(/^Best: /)) && await button(page, /Continue/).count() === 0, 'the menu shows the best score, and nothing to continue')
  await page.close()
}

if (parts.includes('phone')) {
  const page = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  await advance(page, 9)
  await shot(page, 'phone-menu')
  await button(page, 'Options').tap()
  await shot(page, 'phone-options')
  await button(page, 'Back').tap()
  await button(page, 'New game').tap()
  await seen(button(page, 'Pause'))
  await page.touchscreen.tap(60, 390)
  await page.waitForTimeout(200)
  await still(page, 2)
  check(await page.evaluate(() => Math.abs(Math.cos(game.scene.angle) + 1) < 0.02), 'the beam follows a touch')
  await advance(page, 12)
  await shot(page, 'phone-night')
  await page.evaluate(() => { game.scene.stopScripts(); game.scene.offers.value = ['lens', 'oil', 'wick']; game.scene.phase.value = 'dawn' })
  await shot(page, 'phone-dawn')
  await button(page, /Hotter oil/).tap()
  check(await page.evaluate(() => game.scene.state.upgrades.join()) === 'oil', 'an upgrade can be chosen by touch')
  await page.close()
}
check(errors.length === 0, `no errors${errors.length ? ': ' + [...new Set(errors)].slice(0, 5).join(' | ') : ''}`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

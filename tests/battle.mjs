// Plays the battle in a real browser, by keyboard and by pointer.
// Usage: node tests/battle.mjs [menu|wide|phone ...]   (CHROME=/path/to/chrome to override)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const parts = process.argv.length > 2 ? process.argv.slice(2) : ['menu', 'wide', 'phone']
const server = await serve('battle')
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
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(server.url)
  // The camera has its zoom from the first picture on.
  await page.waitForFunction(() => window.game?.scene?.menu && game.scene.camera.zoom !== 1, null, { timeout: 20000 })
  return page
}
/** Stop the clock and move it by hand, so pictures do not depend on how fast this machine draws. */
const hold = (page) => page.evaluate(() => { game.scene.paused.value = true })
const advance = (page, seconds) => page.evaluate((s) => { for (let i = 0; i < s * 120; i++) game.scene.tick(); game.wake() }, seconds)
const until = (page, what) => page.evaluate((code) => {
  const done = new Function('scene', 'return ' + code)
  for (let i = 0; i < 120 * 120; i++) { if (done(game.scene)) return true; game.scene.tick() }
  return false
}, what)
const shot = async (page, name) => {
  // Two frames: one for the signals to reach the screen, one to be sure it is shown.
  await page.evaluate(() => new Promise((r) => { game.wake(); requestAnimationFrame(() => { game.wake(); requestAnimationFrame(() => requestAnimationFrame(r)) }) }))
  await page.waitForTimeout(300)
  await page.screenshot({ path: `tests/out/battle-${name}.png` })
}
const focused = (page) => page.evaluate(() => document.activeElement?.textContent ?? '')

if (parts.includes('menu')) {
const page = await open({ viewport: { width: 1000, height: 640 }, deviceScaleFactor: 1 })
await hold(page)
check(await until(page, 'scene.menu.value'), 'the first menu appears')
await shot(page, 'menu')
check((await focused(page)).startsWith('Attack'), 'the first command has focus')
await page.keyboard.press('ArrowDown')
check((await focused(page)).startsWith('Skills'), 'arrow keys move through the menu')
await page.keyboard.press('Enter')
await shot(page, 'skills')
check(await page.getByRole('button', { name: 'Back' }).isVisible(), 'Enter opens the skills')
await page.getByRole('button', { name: 'Back' }).click()
await shot(page, 'back')
await page.keyboard.press('Enter')
await advance(page, 0.1)
await shot(page, 'target')
check((await focused(page)).includes('Slime'), 'attacking asks for a target')
// Pick the second slime by clicking on it in the world.
const spot = await page.evaluate(() => {
  const { scene } = game, a = scene.actor(scene.battle.foes.value[1]).chest, c = scene.camera
  return { x: (a.x - c.x) * c.zoom + c.width / 2, y: (a.y - c.y) * c.zoom + c.height / 2 }
})
await page.mouse.click(spot.x, spot.y)
await advance(page, 0.05)
check(await page.evaluate(() => game.scene.message.value.includes('Slime B')), 'clicking a sprite picks it as the target')


// Centred, padded text: compare where the ink starts and ends, drawn and in the mirror.
await advance(page, 0.5)
await page.evaluate(() => { game.scene.message.value = 'Hidden Height HH' })
await shot(page, 'padded')
const status = page.getByRole('status')
const ink = async (png) => page.evaluate(async (data) => {
  const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
  const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
  ctx.drawImage(bitmap, 0, 0)
  const { data: d, width: w, height: h } = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  const box = [w, h, 0, 0]
  // Stay clear of the border.
  for (let y = 4; y < h - 4; y++) for (let x = 6; x < w - 6; x++) if (d[(y * w + x) * 4] > 150) {
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y)
  }
  return box
}, png.toString('base64'))
const drawn = await ink(await status.screenshot())
const style = await page.addStyleTag({ content: '[role=status] * { color: #fff !important } [role=status] { background: #14204c !important } canvas { visibility: hidden }' })
const mirrored = await ink(await status.screenshot())
await style.evaluate((e) => e.remove())
check(drawn[2] > drawn[0] && drawn.every((v, i) => Math.abs(v - mirrored[i]) <= 1), `padded text lines up with the mirror (${drawn} and ${mirrored})`)
await page.close()
}

for (const [name, viewport, scale] of [['wide', { width: 1000, height: 640 }, 1], ['phone', { width: 390, height: 760 }, 2]]) {
  if (!parts.includes(name)) continue
  const p = await open({ viewport, deviceScaleFactor: scale })
  await hold(p)
  await p.evaluate(() => { game.scene.auto.value = true; for (const h of game.scene.battle.heroes) h.gauge.value = 100 })
  // Watch auto play until each big moment has been seen.
  const wanted = { cutin: 'scene.cinema.value && scene.message.value.match(/Last Oath|Cinderfall|First Light/)', summon: 'scene.cinema.value && scene.message.value.match(/Stag|Whale/)', follow: 'scene.message.value.includes("follows up")', wyrm: 'scene.wave.value === 2 && scene.message.value.includes("uses Inferno")' }
  for (const [moment, after] of [['cutin', [0.6, 1.6]], ['summon', [1.3, 2.35]], ['follow', [0.25]], ['wyrm', [0.75]]]) {
    const seen = await until(p, wanted[moment])
    check(seen, `${name}: ${moment} happens`)
    let last = 0
    for (const at of after) { await advance(p, at - last); last = at; await shot(p, `${name}-${moment}-${at}`) }
  }
  if (name === 'wide') {
    await p.evaluate(() => game.renderer.device.destroy())
    await p.waitForFunction(() => game.renderer.ok, null, { timeout: 10000 })
    await shot(p, 'restored')
  }
  check(await until(p, 'scene.ending.value'), `${name}: the battle ends`)
  await shot(p, `${name}-ending`)
  await p.getByRole('button', { name: 'Fight again' }).click()
  await p.waitForFunction(() => game.scene.wave.value === 0 && !game.scene.ending.value)
  check(true, `${name}: fight again starts over`)
  await p.close()
}
check(errors.length === 0, `no errors${errors.length ? ': ' + [...new Set(errors)].slice(0, 5).join(' | ') : ''}`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

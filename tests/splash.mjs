// The splash in the page, how it hands over to the game, and a hidden tab.
//   CHROME=/path/to/chrome node tests/splash.mjs
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

let failed = false
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); failed ||= !ok }
const server = await serve('platformer')
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] })
const context = await browser.newContext({ viewport: { width: 640, height: 360 } })
const errors = []
const open = async (block = false, options) => {
  const page = options ? await (await browser.newContext(options)).newPage() : await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  if (block) await page.route('**/game.js', () => {})
  await page.goto(server.url, { waitUntil: 'commit' })
  await page.waitForSelector('#glyde-splash')
  return page
}

// The script never arrives: the page has to look right by itself.
const page = await open(true)
const at = async (page, ms) => page.evaluate((ms) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = ms } }, ms)
const boxes = (page) => page.evaluate(() => {
  const box = (q) => { const r = document.querySelector('#glyde-splash ' + q).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, left: r.left, right: r.right } }
  return { mark: box('i'), word: box('em') }
})
await at(page, 0)
const first = await boxes(page)
for (const ms of [0, 500, 650, 750, 900, 1050, 1200, 1450]) { await at(page, ms); await page.screenshot({ path: `tests/out/splash-${String(ms).padStart(4, '0')}.png` }) }
check(Math.abs(first.mark.x - 320) < 1 && Math.abs(first.mark.y - 180) < 8, `the circle starts in the middle (${first.mark.x.toFixed(1)}, ${first.mark.y.toFixed(1)})`)
await at(page, 1450)
const last = await boxes(page)
check(Math.abs((last.mark.left + last.word.right) / 2 - 320) < 2 && last.mark.right < last.word.right, 'mark and word end in the middle, the mark on the left')
await page.close()

const phone = await open(true, { viewport: { width: 320, height: 560 }, reducedMotion: 'reduce' })
check(await phone.evaluate(() => document.getAnimations().length === 0 && document.documentElement.scrollWidth <= 320), 'without motion the logo is there at once, and fits a narrow phone')
await phone.screenshot({ path: 'tests/out/splash-phone.png' })
await phone.close()

const game = await open()
const begun = Date.now()
await game.waitForFunction(() => window.game?.frames > 0, null, { timeout: 20000 })
check(Date.now() - begun > 700, `the game waits for the splash (${Date.now() - begun} ms)`)
await game.waitForFunction(() => !document.getElementById('glyde-splash') && !document.getElementById('glyde-splash-style'), null, { timeout: 5000 })
check(true, 'and then it is gone')
await game.close()

const hurry = await open()
await hurry.waitForFunction(() => window.game || document.querySelector('canvas'))
const t = Date.now()
await hurry.keyboard.press('Enter')
await hurry.waitForFunction(() => window.game?.frames > 0, null, { timeout: 20000 })
console.log(`       skipped after ${Date.now() - t} ms`)

// A hidden tab gets no frames at all.
const hide = (hidden) => hurry.evaluate((hidden) => {
  if (!window.realFrame) { window.realFrame = requestAnimationFrame; Object.defineProperty(document, 'hidden', { get: () => window.isHidden }) }
  window.isHidden = hidden
  window.requestAnimationFrame = hidden ? () => 0 : window.realFrame
  document.dispatchEvent(new Event('visibilitychange'))
}, hidden)
const measure = async (when) => {
  await hurry.evaluate((when) => {
    const { scene } = game
    scene.pauseWhen = when
    scene.away = () => {}
    // What is still owed counts too: a busy computer takes those steps a little later.
    window.count = () => scene.steps + (when === 'never' ? (game.behind + (performance.now() - game.last) / 1000) * 120 : 0)
    scene.back = (missed) => { window.missed = missed }
    if (scene.paused.value) scene.paused.value = false
  }, when)
  await hurry.waitForTimeout(300)
  await hide(true)
  const from = await hurry.evaluate(() => ({ steps: count(), frames: game.frames, at: performance.now() }))
  await hurry.waitForTimeout(3000)
  const to = await hurry.evaluate(() => ({ steps: count(), frames: game.frames, at: performance.now(), sound: game.host.sound.context.state }))
  await hide(false)
  await hurry.waitForTimeout(300)
  return { rate: (to.steps - from.steps) / (to.at - from.at) * 1000, frames: to.frames - from.frames, sound: to.sound, missed: await hurry.evaluate(() => window.missed) }
}
const on = await measure('never')
check(Math.abs(on.rate - 120) < 1 && on.frames === 0 && on.missed < 0.1 && on.sound === 'running', `hidden with 'never': ${on.rate.toFixed(1)} steps a second, ${on.frames} frames drawn, sound ${on.sound}`)
const off = await measure('hidden')
check(off.rate < 2 && Math.abs(off.missed - 3) < 0.4 && off.sound === 'suspended', `hidden with 'hidden': ${off.rate.toFixed(1)} steps a second, ${off.missed.toFixed(1)} s missed, sound ${off.sound}`)
check(errors.length === 0, `no errors ${errors.join('\n')}`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

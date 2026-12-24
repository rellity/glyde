// Lines, light, backdrops and transitions on the GPU, looked at pixel by pixel.
// Usage: node tests/looks.mjs   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const server = await serve('tests/looks')
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan',
    '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
const page = await browser.newPage({ viewport: { width: 700, height: 400 } })
page.on('console', (m) => { if (m.type() === 'error') check(false, m.text()) })
page.on('pageerror', (e) => check(false, e.message))
await page.goto(server.url)
await page.waitForFunction(() => window.game?.frames > 0, null, { timeout: 20000 })
await page.evaluate(() => {
  // Pixels of a picture as [red, green, blue], for places in the world.
  window.look = async (data) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    c.drawImage(bitmap, 0, 0)
    window.pixels = c.getImageData(0, 0, 700, 400).data
  }
  window.at = (x, y) => [...pixels.slice(((Math.round(y) + 200) * 700 + Math.round(x) + 350) * 4).slice(0, 3)]
  window.most = (left, top, right, bottom) => {
    const m = [0, 0, 0]
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) at(x, y).forEach((v, i) => { m[i] = Math.max(m[i], v) })
    return m
  }
})
const picture = async (name) => { const p = await page.screenshot({ path: `tests/out/looks-${name}.png` }); await page.evaluate((d) => look(d), p.toString('base64')) }
const same = (a, b, off = 2) => a.every((v, i) => Math.abs(v - b[i]) <= off)

await page.waitForTimeout(300)
await picture('all')
const seen = await page.evaluate(() => ({
  bent: most(-320, -170, -130, -30), closed: most(-125, -165, -15, -40), curve: most(30, -160, 190, -50),
  // Along the middle of the first line, over the place where its pieces meet.
  gaps: [...Array(56)].map((_, i) => at(-298 + i, -150)[0]).concat([...Array(12)].map((_, i) => at(-240 + i * 2, -150 + i * 2 * 5 / 3)[0])),
  thin: [...Array(110)].map((_, i) => { let n = 0; for (let y = -160; y < -40; y++) n += at(42 + i, y)[1] / 128; return n }),
  white: at(-230, 70), yellow: at(-230, 35), dark: at(-125, 60), lit: at(-100, 60),
  strip: [...Array(700)].map((_, i) => at(i - 350, 172)),
}))
check(same(seen.bent, [128, 128, 128]) && Math.min(...seen.gaps) >= 126, `a clear line is as clear where its pieces meet (${seen.bent[0]}, ${Math.min(...seen.gaps)})`)
check(same(seen.closed, [128, 0, 0]), `also when it is closed and its corners are sharp (${seen.closed})`)
check(same(seen.curve, [32, 128, 32]) && Math.min(...seen.thin) > 8, `and in a curve of many pieces (${seen.curve}, ${Math.min(...seen.thin).toFixed(1)} wide)`)
check(same(seen.white, [255, 255, 255]) && same(seen.yellow, [255, 255, 0]), 'red, green and blue light make white')
check(same(seen.dark, [64, 64, 64]) && same(seen.lit, [128, 128, 128]), `light adds to what is below it (${seen.lit})`)
check(seen.strip.every((p) => same(p, [40, 90, 160], 0)), 'a backdrop has no lines between its copies')

// The clock is moved by hand, so that each picture shows the same moment.
const go = (way) => page.evaluate((way) => {
  const real = performance.now.bind(performance)
  window.clock ??= real()
  performance.now = () => clock
  window.requestAnimationFrame = (f) => { window.next = f; return 1 }
  game.go(game.scene instanceof Second ? Looks : Second, ways[way])
}, way)
const pass = (seconds) => page.evaluate(async (s) => {
  for (let left = s; left > 1e-6; left -= 0.02) {
    clock += 20
    const f = window.next; window.next = null
    f?.(clock)
    await new Promise((r) => setTimeout(r))
  }
}, seconds)
await page.evaluate(() => { game.wake() })
await page.waitForTimeout(100)
const steps = {}
for (const way of ['fade', 'wipe', 'iris', 'own']) {
  await go(way)
  steps[way] = []
  for (const s of [0.5, 0.6, 0.45, 0.7]) {
    await pass(s)
    await page.waitForTimeout(60)
    await picture(`${way}-${steps[way].length}`)
    steps[way].push(await page.evaluate(() => ({ second: game.scene instanceof Second, left: at(-340, -190), right: at(340, 190), middle: at(0, -195), hole: at(-200, -2) })))
  }
}
const green = [32, 128, 64]
const { fade, wipe, iris, own } = steps
check(!fade[0].second && fade[1].second && same(fade[1].left, [0, 0, 0], 16) && fade[2].left[1] > 40 && fade[2].left[1] < 100 && same(fade[3].left, green), 'fade: through black to the next scene')
check(same(wipe[0].left, [255, 0, 0]) && same(wipe[0].right, green) && same(wipe[2].left, [0, 0, 0]) && same(wipe[2].right, [255, 0, 0]) && same(wipe[3].right, [0, 0, 0]), 'wipe: an edge goes from left to right, twice')
check(same(iris[0].right, [0, 0, 0]) && same(iris[2].left, [0, 0, 0]) && same(iris[2].middle, green, 255) && same(iris[3].left, green), 'iris: closes and opens')
check(same(own[0].left, [0, 0, 255]) && same(own[0].right, green) && same(own[3].left, [0, 0, 0]), 'one of your own works too')
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

// Own fonts, slices and drawings: in the page before the game, and in the game.
// Usage: node tests/assets.mjs   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
let failed = false
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); failed ||= !ok }
const server = await serve('tests/assets')
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] })
const open = async (block) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } })
  page.on('pageerror', (e) => check(false, e.message))
  if (block) await page.route('**/game.js', () => {})
  await page.goto(server.url, { waitUntil: block ? 'commit' : 'load' })
  return page
}

const page = await open(true)
await page.waitForSelector('#glyde-splash')
await page.waitForFunction(() => document.fonts.status === 'loaded' && document.fonts.size > 0)
await page.waitForTimeout(500)
const before = await page.screenshot({ path: 'tests/out/assets-page.png' })
const game = await open(false)
await game.waitForFunction(() => window.game?.scene?.constructor.name === 'Assets' && !document.getElementById('glyde-splash'), null, { timeout: 20000 })
await game.waitForTimeout(300)
const after = await game.screenshot({ path: 'tests/out/assets-game.png' })

const compare = await game.evaluate(async (pictures) => {
  const [a, b] = await Promise.all(pictures.map(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const c = new OffscreenCanvas(800, 500).getContext('2d')
    c.drawImage(bitmap, 0, 0)
    return c.getImageData(0, 0, 800, 500).data
  }))
  // Without the face and the label in the world, which only the game has.
  let off = 0, all = 0
  for (let y = 0; y < 500; y++) for (let x = 200; x < 800; x++) {
    const i = (y * 800 + x) * 4
    all++
    if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 60) off++
  }
  return off / all * 100
}, [before, after].map((p) => p.toString('base64')))
check(compare < 1, `the page looks like the game (${compare.toFixed(2)}% differ)`)

const text = await game.evaluate(() => {
  const c = new OffscreenCanvas(1, 1).getContext('2d')
  const el = [...document.querySelectorAll('div')].find((d) => d.textContent === 'Night Shift' && !d.children.length) ?? [...document.querySelectorAll('div, span')].filter((d) => d.textContent === 'Night Shift').at(-1)
  const css = getComputedStyle(el)
  const range = document.createRange()
  range.selectNodeContents(el)
  const own = range.getBoundingClientRect().width
  c.font = `400 64px ${css.fontFamily}`; c.fontKerning = 'normal'
  const mine = c.measureText('Night Shift').width
  c.font = '400 64px system-ui, sans-serif'
  return { own, mine, usual: c.measureText('Night Shift').width, family: css.fontFamily, weight: css.fontWeight }
})
check(Math.abs(text.own - text.mine) < 1 && Math.abs(text.mine - text.usual) > 20 && text.weight === '400', `the mirror uses the font too (${text.own.toFixed(1)} and ${text.mine.toFixed(1)}, usually ${text.usual.toFixed(1)})`)

const frames = await game.evaluate(async () => {
  const seen = {}
  let last = performance.now()
  // How long each frame of the drawing is shown: 1.5 and 0.15 seconds.
  const end = last + 3400
  while (performance.now() < end) {
    await new Promise(requestAnimationFrame)
    const now = performance.now()
    const f = game.scene.frameNow()
    seen[f] = (seen[f] ?? 0) + now - last
    last = now
  }
  return seen
})
check(frames[1] > 150 && frames[1] < 500 && frames[0] > 2700, `frames of a drawing keep their own time (${Math.round(frames[0])} and ${Math.round(frames[1])} ms)`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

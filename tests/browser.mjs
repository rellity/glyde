// Runs the demo in a real browser.
// Usage: node tests/browser.mjs [dpr ...]   (CHROME=/path/to/chrome to override)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const dprs = process.argv.slice(2).map(Number)
if (!dprs.length) dprs.push(1, 1.5, 2, 3)
const server = await serve('demo')
const url = server.url
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  // A software GPU. Without the Vulkan flags headless Chrome composites a blank canvas.
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan',
    '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }

/** Wait until `get` returns `want`, then return what it returned last. Software rendering can take a while per frame. */
async function settle(get, want) {
  let got
  for (let i = 0; i < 40; i++) {
    if ((got = await get()) === want) break
    await new Promise((r) => setTimeout(r, 50))
  }
  return got
}

/** Shift in device pixels that best lines up two screenshots, computed in the page. */
const bestShift = (page, a, b) => page.evaluate(async (shots) => {
  const [p, q] = await Promise.all(shots.map(async (s) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob())
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    ctx.drawImage(bitmap, 0, 0)
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  }))
  let best = { error: Infinity }, ink = 0
  for (let i = 0; i < q.data.length; i += 4) if (q.data[i + 1] < 120) ink++
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    let error = 0
    for (let y = 4; y < p.height - 4; y++) for (let x = 4; x < p.width - 4; x++) {
      const d = p.data[(y * p.width + x) * 4 + 1] - q.data[((y + dy) * p.width + x + dx) * 4 + 1]
      error += d * d
    }
    if (error < best.error) best = { error, dx, dy }
  }
  return { ...best, ink }
}, [a.toString('base64'), b.toString('base64')])

for (const dpr of dprs) {
  console.log(`DPR ${dpr}`)
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: dpr })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(url)
  await page.waitForFunction(() => window.game?.frames > 5, null, { timeout: 20000 })
  const steps = () => page.evaluate(() => game.scene.steps)
  const bodies = () => page.evaluate(() => game.scene.physics.bodies.length)

  // Sandbox
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `tests/out/sandbox-${dpr}.png` })
  check(await page.getByRole('heading', { name: 'Sandbox' }).isVisible(), 'heading has a role')
  const before = await bodies()
  await page.getByRole('button', { name: 'Drop 100' }).click()
  check(await bodies() === before + 100, 'a button press fires once and does not reach the world')
  await page.mouse.click(600, 200)
  check(await bodies() === before + 112, 'a click on the background reaches the world')
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab')
  await page.evaluate(() => document.activeElement.blur())
  await page.keyboard.press('Space')
  await settle(bodies, before + 162)
  await page.waitForTimeout(200)
  const afterKey = await bodies()
  check(afterKey === before + 162, `a key press is seen by exactly one step (${afterKey - before - 112} of 50 added)`)
  await page.getByRole('button', { name: 'Pause' }).click()
  const paused = await steps()
  check(await settle(() => page.getByText('Paused').isVisible(), true), 'pause shows the notice')
  await page.waitForTimeout(200)
  check(await steps() === paused, 'pause stops the simulation at once')
  await page.screenshot({ path: `tests/out/paused-${dpr}.png` })

  // Losing the GPU
  await page.evaluate(() => game.renderer.device.destroy())
  await page.waitForFunction(() => game.renderer.ok, null, { timeout: 10000 })
  await page.waitForTimeout(400)
  const colors = await page.evaluate(async (shot) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + shot)).blob())
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    ctx.drawImage(bitmap, 0, 0)
    const d = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
    let bright = 0
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 380) bright++
    return bright
  }, (await page.screenshot()).toString('base64'))
  check(colors > 5000, 'drawing comes back after the GPU is lost')

  // Reader
  await page.getByRole('button', { name: 'Open the reader' }).click()
  await page.waitForTimeout(500)
  await page.mouse.move(5, 5)
  await page.waitForTimeout(300)
  await page.screenshot({ path: `tests/out/reader-${dpr}.png` })
  const frames = await page.evaluate(() => game.frames)
  await page.waitForTimeout(400)
  check(await page.evaluate(() => game.frames) === frames, 'nothing is drawn while nothing changes')

  const area = page.locator('.glyde .scroll')
  // Text in the mirror against the drawn text, at the top and scrolled to an odd position.
  for (const y of [420, 2733]) {
    await area.evaluate((e, top) => { e.scrollTop = top }, y)
    await page.waitForTimeout(250)
    const drawn = await area.screenshot()
    const style = await page.addStyleTag({ content: '.glyde .scroll * { color: #1b2430 !important } canvas { visibility: hidden } .glyde .scroll { background: #fff !important; scrollbar-width: auto }' })
    await page.waitForTimeout(100)
    const dom = await area.screenshot()
    await style.evaluate((e) => e.remove())
    const s = await bestShift(page, dom, drawn)
    check(s.ink > 1000 && Math.hypot(s.dx, s.dy) / dpr <= 1, `text at ${y}: canvas and mirror differ by ${s.dx},${s.dy} device px, ${s.ink} dark pixels`)
  }
  const found = await page.evaluate(() => {
    let n = 0
    getSelection().removeAllRanges()
    while (n < 500 && window.find('harbor', false, false, false)) n++
    return { n, all: document.querySelector('.glyde').textContent.match(/harbor/gi).length }
  })
  check(found.n === found.all && found.n > 40, `find in page: ${found.n} of ${found.all}`)
  const cross = await page.evaluate(() => {
    const p = [...document.querySelectorAll('.glyde p')].find((p) => p.children.length > 1)
    const phrase = p.children[0].textContent.split(' ').at(-1) + ' ' + p.children[1].textContent.split(' ')[0]
    getSelection().removeAllRanges()
    return window.find(phrase) && phrase
  })
  check(cross, `find across a line break: "${cross}"`)
  await page.waitForTimeout(200)
  await page.screenshot({ path: `tests/out/find-${dpr}.png` })

  await area.evaluate((e) => { e.scrollTop = 0 })
  const add = page.getByRole('button', { name: 'Add', exact: true })
  check(await add.isDisabled(), 'a disabled button is disabled for everyone')
  await page.getByRole('textbox', { name: 'New note' }).click()
  await page.keyboard.type('Wax the hull')
  check(await page.evaluate(() => game.scene.draft.value) === 'Wax the hull', 'typing updates the signal')
  await add.click()
  await page.getByText('3 notes').waitFor({ timeout: 2000 }).catch(() => {})
  check(await page.getByText('3 notes').isVisible() && await page.getByRole('textbox').inputValue() === '', 'adding a note updates the list')
  await page.getByRole('textbox').focus()
  await page.evaluate(() => game.scene.removeNote(1))
  await page.waitForTimeout(100)
  check(await page.evaluate(() => document.activeElement?.localName) === 'input', 'focus survives a list change')
  const removers = await settle(() => page.getByRole('button', { name: /^Remove/ }).count(), 2)
  check(removers === 2, `removing a note removes its elements (${removers} of 2 left)`)
  await page.screenshot({ path: `tests/out/notes-${dpr}.png` })

  // A phone-sized window
  await page.setViewportSize({ width: 390, height: 700 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `tests/out/phone-${dpr}.png` })
  check(await page.evaluate(() => { const s = document.querySelector('.glyde .scroll').getBoundingClientRect(); return s.left >= 0 && s.right <= innerWidth }), 'fits a phone')

  await page.getByRole('button', { name: 'Back to the sandbox' }).click()
  // Not a fixed time, which was too short on a busy machine.
  check(await page.waitForFunction(() => document.querySelectorAll('.glyde .scroll').length === 0 && game.scene.steps > 0, null, { timeout: 5000 }).then(() => true, () => false), 'switching back leaves nothing behind')
  check(!errors.length, errors.length ? 'errors: ' + errors.join(' | ') : 'no console errors')
  await page.close()
}
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

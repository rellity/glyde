// Plays Last Stop in a real browser: a trade, the monocle, the workbench, a guild, the surface, a night, and going on later.
// Usage: node tests/laststop.mjs [wide|phone ...]   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const parts = process.argv.length > 2 ? process.argv.slice(2) : ['wide', 'phone']
const server = await serve('laststop')
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan',
    '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
const errors = []
const button = (page, name) => page.getByRole('button', { name }).first()
const seen = (locator) => locator.waitFor({ timeout: 8000 }).then(() => true, () => false)
const scene = (page, name) => page.waitForFunction((n) => game.scene?.constructor.name.replace(/^_/, '') === n, name, { timeout: 8000 }).then(() => true, () => false)

for (const part of parts) {
  const phone = part === 'phone', options = phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 760 } }
  const page = await browser.newPage(options)
  const press = (name) => (phone ? button(page, name).tap({ timeout: 8000 }) : button(page, name).click({ timeout: 8000 }))
  const shot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: `tests/out/laststop-${part}-${name}.png` }) }
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && /glyde|rror/.test(m.text()) && errors.push(m.text()))
  await page.goto(server.url)
  check(await seen(button(page, 'Begin')), 'the menu comes after the intro')
  // The same life in each run.
  await page.evaluate(() => { Math.random = () => 0.4242 })
  await shot('menu')
  await press('Begin')
  await press('Go on')
  check(await seen(button(page, 'Open the shop')), 'the first day begins')
  await shot('day')

  // A trade, until somebody agrees.
  await press('Open the shop')
  let deals = 0, guests = 0
  for (; guests < 12 && !deals; guests++) {
    for (let i = 0; i < 20 && !(await page.evaluate(() => game.scene.guest.peek() || game.scene.encounter.peek() || game.scene.page.peek() !== 'shop')); i++) await page.waitForTimeout(100)
    if (await page.evaluate(() => !!game.scene.encounter.peek())) { await page.evaluate(() => game.scene.next()); await page.waitForTimeout(600); continue }
    if (await page.evaluate(() => game.scene.page.peek() !== 'shop')) break
    await page.evaluate(() => { const g = game.scene; g.guest.peek().wares.forEach((w, i) => { if (!i) g.get(i, 1) }) })
    for (let i = 0; i < 12 && !(await page.getByText('They would').count()); i++) { await press('Make it fair'); await page.waitForTimeout(60) }
    if (!guests) await shot('trade')
    if (await page.getByText('They would').count()) { await press('Offer it'); await page.waitForTimeout(100); deals = await page.evaluate(() => +(game.scene.pleased > 0)) }
    if (!deals) { await press('Goodbye'); await page.waitForTimeout(600) }
  }
  check(deals === 1, `guest ${guests} agrees to a trade`)
  check(await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Offer it').getBoundingClientRect(); return b.bottom <= innerHeight && b.top > 0 }), 'the scales stay in view')

  // The monocle: dragged over a mark, which cannot be seen without it.
  const box = async (seed) => page.evaluate((seed) => { const g = game.scene; g.said.value = ''; g.examining({ id: 'ring', fake: true, seed, skill: 1, done: (real) => { globalThis.answer = real } }); const c = g.camera, a = c.toWorld(0, 0), b = c.toWorld(100, 100); return { x: (8 - a.x) / (b.x - a.x) * 100, y: (66 - 150 - a.y) / (b.y - a.y) * 100 } }, seed)
  const at = await box(7)
  if (phone) await page.touchscreen.tap(at.x, at.y); else { await page.mouse.move(at.x - 60, at.y); await page.mouse.down(); await page.mouse.move(at.x, at.y, { steps: 4 }); await page.mouse.up() }
  await shot('monocle')
  const glass = await page.evaluate(() => game.scene.glass)
  check(Math.hypot(glass.x - 8, glass.y - 66) < 3, 'the glass follows the pointer')
  await press('It is an imitation')
  check(await page.evaluate(() => globalThis.answer === false), 'the answer counts')
  await page.evaluate(() => { const g = game.scene; g.queue = []; g.endShift() })

  // The workbench: a radio, taken apart by hand.
  await press('Workbench')
  await shot('bench')
  await press('Dead radio')
  check(await scene(page, 'Bench'), 'the workbench opens')
  const parts = await page.evaluate(() => {
    const { work: w } = game.scene
    for (const s of w.screws) { w.down(s.x + 20, s.y); for (let i = 1; s.state === 'in' && i < 4000; i++) { const a = i * 0.012; w.move(s.x + Math.cos(a) * 20, s.y + Math.sin(a) * 20); w.step(1 / 120) } w.up() }
    for (let i = 0; i < 120; i++) w.step(1 / 120)
    for (const p of w.parts) { for (const c of [...p.cables]) w.down(c.x, c.y); w.down(p.x, p.y); w.move(180, 0); w.up() }
    for (let i = 0; i < 240; i++) w.step(1 / 120)
    return w.score
  }).catch((e) => e.message)
  check(parts > 0.8, `the radio comes apart (${parts})`)
  await shot('apart')
  await page.waitForTimeout(400)
  await page.evaluate(() => game.scene.home?.())
  check(await scene(page, 'Station'), 'and back to the booth')
  await page.evaluate(() => game.scene.open('guilds'))
  await press('Junkers Guild')
  await shot('guild')
  check(await seen(button(page, /Join for/)), 'a guild can be joined')

  // The surface
  await page.evaluate(() => { game.scene.place = 'kettle'; game.scene.toUp('kettle') })
  check(await scene(page, 'Up'), 'the gate opens')
  await page.waitForTimeout(1800)
  const found = await page.evaluate(() => { const g = game.scene; for (const r of g.rooms) r.danger = null; const room = g.rooms.find((r) => r.floor === 0 && r.chests.some((c) => !c.locked)), chest = room.chests.find((c) => !c.locked); g.goal = { x: g.mid(room) + chest.x, floor: 0, chest }; for (let i = 0; i < 120 * 25 && chest.done < 1; i++) g.tick(); return { done: chest.done, inside: !!g.room(), air: g.air.peek() } })
  check(found.done >= 1 && found.inside && found.air < 1, `a chest is searched, which takes air (${JSON.stringify(found)})`)
  await shot('surface')
  await page.evaluate(() => game.scene.home(['You are back.']))
  check(await seen(button(page, 'Go on')), 'home again')
  await press('Go on')
  await press('Sleep until morning')
  check(await seen(button(page, 'Get up')), 'the night is told')
  await shot('night')
  await press('Get up')

  // Later
  await page.reload()
  check(await seen(button(page, 'Go on, day 2')), 'the life is kept')
  await page.close()
}
check(errors.length === 0, `no errors${errors.length ? `: ${[...new Set(errors)].join(' | ')}` : ''}`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

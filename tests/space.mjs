// A world with depth on the GPU, looked at pixel by pixel, and then Lanterns with keys, mouse and touch.
// Usage: node tests/space.mjs [depth|wide|phone ...]   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const parts = process.argv.length > 2 ? process.argv.slice(2) : ['depth', 'wide', 'phone']
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan',
    '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
const servers = []
async function open(folder, options) {
  const server = await serve(folder)
  servers.push(server)
  const page = await browser.newPage(options)
  page.on('pageerror', (e) => check(false, e.message))
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && /glyde|rror/.test(m.text())) check(false, m.text().slice(0, 300)) })
  await page.goto(server.url)
  await page.waitForFunction(() => globalThis.game?.frames > 0, null, { timeout: 30000 })
  return page
}
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 30000 }).then(() => true, () => false)
const shot = async (page, name) => { await page.waitForTimeout(300); return page.screenshot({ path: `tests/out/space-${name}.png` }) }

async function depth() {
  const page = await open('tests/space', { viewport: { width: 800, height: 500 } })
  const see = async (name) => {
    const data = (await shot(page, name)).toString('base64')
    return page.evaluate(async (data) => {
      const b = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob()), c = new OffscreenCanvas(b.width, b.height).getContext('2d')
      c.drawImage(b, 0, 0)
      const at = (x, y, up = 0) => { const p = game.scene.camera.toScreen(x, y, 0, up); return [...c.getImageData(Math.round(p.x), Math.round(p.y), 1, 1).data].slice(0, 3) }
      const dots = (x, y) => [...c.getImageData(x, y, 1, 1).data].slice(0, 3)
      return {
        first: at(-80, 5, 40), second: at(80, 5, 40), behind: [at(-80, -55, 55), at(80, -55, 55)],
        edges: [at(-93, 5.5, 30), at(-97, 5.5, 30), at(-80, 5.5, 2), at(-80, 5.5, -2)],
        sign: [[-115, 75], [-85, 75], [-115, 45], [-85, 45], [-100, 20], [-70.7, 45]].map(([x, up]) => at(x, 90, up)), shade: at(-24, 60), lit: at(24, 60), lamp: at(0, -215), plain: at(-150, 100), overlay: dots(700, 70),
        word: Math.max(...c.getImageData(400 - 15, Math.round(game.scene.camera.toScreen(0, 0, 0, 60).y) - 6, 30, 12).data.filter((_, i) => i % 4 === 0)),
      }
    }, data)
  }
  const seen = await see('depth')
  const green = ([r, g, b]) => g > 200 && r < 90 && b < 90, red = ([r, g]) => r > 200 && g < 90
  check(green(seen.first) && green(seen.second), `what is near hides what is far, in any order (${seen.first}, ${seen.second})`)
  check(seen.behind.every(red), `and the rest of it can be seen (${seen.behind.join(' and ')})`)
  check(green(seen.edges[0]) && !green(seen.edges[1]) && green(seen.edges[2]) && !green(seen.edges[3]), 'edges are where the game thinks they are')
  check(seen.lit[0] > seen.shade[0] * 1.4 && Math.abs(seen.lit[0] - seen.plain[0]) < 12, `the box throws a shadow away from the sun (${seen.shade[0]} and ${seen.lit[0]})`)
  check(seen.lamp[0] > seen.plain[0] + 15 && seen.lamp[0] > seen.lamp[2] + 15, `a red lamp shines on the ground (${seen.lamp})`)
  check(seen.overlay.join() === '255,255,0', `the overlay is flat, and on top (${seen.overlay})`)
  check(seen.word > 240, 'words stand where their entity is')
  const [a, b, c, d, e, rim] = seen.sign
  check(red(a) && green(b) && c[2] > 200 && c[0] < 90, `a model from a file wears its picture, the right way around (${a}, ${b}, ${c})`)
  check(Math.abs(d[0] - d[1]) < 60 && d[2] < 200 && Math.abs(e[0] - e[1]) < 60 && Math.abs(rim[0] - rim[1]) < 30, `one can see through its hole, and it is where its animation puts it (${d} and ${e})`)
  await page.evaluate(() => { game.scene.camera.zoom = 1.6; Object.assign(game.scene.view, { looks: -1.2, down: 0.4 }); game.wake() })
  const turned = await see('turned')
  check(green(turned.first) && green(turned.second) && red(turned.behind[1]), 'the same from another side, with zoom')
  await page.close()
}

async function wide() {
  const page = await open('lanterns', { viewport: { width: 960, height: 540 } })
  await shot(page, 'start')
  const start = await page.evaluate(() => ({ x: game.scene.at.x, y: game.scene.at.y, looks: game.scene.view.looks }))
  await page.keyboard.down('KeyD')
  check(await until(page, (f) => Math.hypot(game.scene.at.x - f.x, game.scene.at.y - f.y) > 25, start), 'D walks')
  await page.keyboard.up('KeyD')
  const looks = await page.evaluate(() => game.scene.view.looks)
  await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(600, 300, { steps: 4 }); await page.mouse.up()
  check(await until(page, (l) => game.scene.view.looks > l + 0.4, looks), 'dragging looks around')
  await page.keyboard.press('Space')
  check(await until(page, () => game.scene.at.up > 5), 'Space jumps')
  await page.keyboard.press('KeyV')
  check(await until(page, () => game.scene.view.away === 0), 'V looks through their eyes')
  await shot(page, 'eyes')
  await page.keyboard.press('KeyV')
  check(await until(page, () => game.scene.view.away > 100), 'and back')
  await page.evaluate(() => { Object.assign(game.scene.at, { x: 330, y: 335 }) })
  await page.getByText('E Light the lantern').waitFor({ timeout: 15000 })
  await page.keyboard.press('KeyE')
  check(await page.getByText('Lanterns 1 of 5').waitFor({ timeout: 15000 }).then(() => true, () => false), 'E lights a lantern')
  await shot(page, 'lit')
  await page.evaluate(() => { const s = game.scene; for (const p of s.posts) if (!p.lit) s.kindle(p); for (let i = 0; i < 1500; i++) s.tick() })
  check(await page.getByRole('button', { name: 'Walk again' }).waitFor({ timeout: 15000 }).then(() => true, () => false), 'with all five, the morning comes')
  await shot(page, 'morning')
  await page.getByRole('button', { name: 'Walk again' }).click()
  check(await until(page, () => game.scene.lit.value === 0 && game.scene.steps > 5), 'and it starts again')
  await page.close()
}

async function phone() {
  const page = await open('lanterns', { viewport: { width: 390, height: 700 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const start = await page.evaluate(() => ({ x: game.scene.at.x, y: game.scene.at.y, looks: game.scene.view.looks }))
  await touch('touchStart', { x: 90, y: 520, id: 1 })
  await touch('touchMove', { x: 145, y: 520, id: 1 })
  check(await until(page, (f) => Math.hypot(game.scene.at.x - f.x, game.scene.at.y - f.y) > 25, start), 'the left thumb walks')
  await touch('touchStart', { x: 145, y: 520, id: 1 }, { x: 250, y: 300, id: 2 })
  const looks = await page.evaluate(() => game.scene.view.looks)
  await touch('touchMove', { x: 145, y: 520, id: 1 }, { x: 350, y: 300, id: 2 })
  check(await until(page, (l) => game.scene.view.looks > l + 0.3, looks), 'and the right one looks around')
  await touch('touchEnd')
  await shot(page, 'phone')
  await page.evaluate(() => { Object.assign(game.scene.at, { x: 330, y: 335 }) })
  await page.getByRole('button', { name: 'Light it' }).tap({ timeout: 15000 })
  check(await page.getByText('Lanterns 1 of 5').waitFor({ timeout: 15000 }).then(() => true, () => false), 'a button lights the lantern')
  await page.close()
}

const all = { depth, wide, phone }
for (const part of parts) { console.log(part); await all[part]() }
await browser.close()
for (const s of servers) s.close()
process.exit(failed ? 1 : 0)

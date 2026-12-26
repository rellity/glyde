// A page without the HTML of the interface: clicks, typing, scrolling and fingers. And that nothing gets selected by accident, with it and without.
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

const servers = { '?mirror': await serve('tests/bare', { MIRROR: '1' }), '': await serve('tests/bare') }
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
const open = async (query, options = {}) => {
  const page = await (await browser.newContext({ viewport: { width: 600, height: 400 }, ...options })).newPage()
  page.on('pageerror', (e) => check(false, e.message))
  await page.goto(servers[query].url)
  await page.waitForFunction(() => globalThis.game?.frames > 1, null, { timeout: 20000 })
  // Where things are, from the interface itself.
  page.middle = (kind) => page.evaluate((kind) => {
    const find = (n, x, y) => { x += n.pos[0]; y += n.pos[1]; if (n.constructor.name === kind || (kind === 'Input' && n.hint !== undefined) || (kind === 'list' && n.style.scroll)) return [x + n.size[0] / 2, y + n.size[1] / 2]; for (const c of n.items()) { const f = find(c, x, y); if (f) return f } return null }
    return find(game.root, 0, 0)
  }, kind)
  page.tell = (f) => page.evaluate(f)
  return page
}
const sweep = async (page) => {
  await page.mouse.move(400, 350); await page.mouse.down(); await page.mouse.move(30, 25, { steps: 8 }); await page.mouse.up()
  await page.mouse.dblclick(80, 30)
  const got = [await page.evaluate(() => getSelection().toString().trim())]
  // From a panel with words on it, which is where browsers begin to select.
  await page.mouse.move(200, 235); await page.mouse.down(); await page.mouse.move(30, 30, { steps: 8 }); await page.mouse.up()
  got.push(await page.evaluate(() => getSelection().toString().trim()))
  await page.keyboard.press('Control+a')
  got.push(await page.evaluate(() => getSelection().toString().trim()))
  return got.join('')
}

for (const query of ['?mirror', '']) {
  const page = await open(query), at = query ? 'with HTML' : 'without'
  const words = await page.tell(() => document.querySelector('.glyde')?.textContent.length ?? 0)
  check(query ? words > 100 : words === 0, `${at}: ${words} letters of it in the page`)
  check(await sweep(page) === '', `${at}: dragging, tapping twice and Ctrl+A select nothing`)
  if (query) check(await page.tell(() => { const found = window.find('nobody'); getSelection().removeAllRanges(); return found }), 'with HTML: words can still be found')
  await page.tell(() => { game.scene.log.length = 0 })
  await page.mouse.move(...await page.middle('Button'))
  if (!query) check(await page.tell(() => getComputedStyle(game.host.element).cursor) === 'pointer', 'without: a hand over a button')
  await page.mouse.down(); await page.mouse.up()
  await page.mouse.click(500, 300)
  check(await page.tell(() => `${game.scene.presses.value} ${game.scene.log}`) === '1 down 500', `${at}: a click presses, or reaches the world`)
  await page.mouse.click(...await page.middle('Input'))
  await page.keyboard.press('End'); await page.keyboard.type(' Lovelace')
  for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowLeft')
  await page.keyboard.type('!'); await page.keyboard.press('Backspace'); await page.keyboard.type(',')
  const typed = await page.tell(() => `${game.scene.name.value}|${game.scene.log}`)
  check(typed === 'Ada, Lovelace|down 500', `${at}: typing (${typed})`)
  await page.mouse.move(...await page.middle('list')); await page.mouse.wheel(0, 60)
  await page.waitForTimeout(400)
  check(await page.tell(() => { const find = (n) => n.style.scroll ? n : n.items().map(find).find(Boolean); return find(game.root).scrollY }) === 60, `${at}: the wheel scrolls`)
  if (!query) {
    await page.keyboard.press('Escape'); await page.keyboard.press('KeyG')
    check(await page.tell(() => `${game.scene.name.value}|${game.scene.log.at(-1)}`) === 'Ada, Lovelace|KeyG', 'without: Escape gives the keys back to the game')
    await page.mouse.click(500, 300); await page.keyboard.press('Tab'); await page.keyboard.press('Enter')
    check(await page.tell(() => game.scene.presses.value) === 2, 'without: Tab and Enter')
    await page.screenshot({ path: 'tests/out/bare.png' })
  }
  await page.context().close()
}
const phone = await open('', { hasTouch: true, isMobile: true })
await phone.touchscreen.tap(...await phone.middle('Button'))
await phone.touchscreen.tap(...await phone.middle('Input'))
await phone.keyboard.type('?')
check(await phone.tell(() => `${game.scene.presses.value} ${game.scene.name.value} ${document.activeElement === game.host.drawn.keyboard}`) === '1 Ada? true', 'a finger presses, and calls the keyboard')
await phone.touchscreen.tap(500, 300)
check(await phone.tell(() => document.activeElement !== game.host.drawn.keyboard), 'which goes away again')
await browser.close(); for (const s of Object.values(servers)) s.close()
process.exit(failed ? 1 : 0)

// Plays First Snow in a real browser: the menu, both kinds of weapons, butchering, tracks, night, the loft, the deep forest, going on, and touch.
// Usage: node tests/firstsnow.mjs [wide|forest|phone ...]   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const parts = process.argv.length > 2 ? process.argv.slice(2) : ['wide', 'forest', 'phone']
const server = await serve('firstsnow')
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
  check(await page.getByText('First Snow').count() > 0, 'the name is in the page before the game')
  await page.waitForFunction(() => globalThis.game?.scene?.constructor.name === 'Menu' && game.frames > 2 && !game.curtain, null, { timeout: 30000 })
  return page
}
// Long, because a phone's screen is a lot to draw without a real GPU.
const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 30000 }).then(() => true, () => false)
const button = (page, name) => page.getByRole('button', { name })
const seen = (page, text) => page.getByText(text).first().waitFor({ timeout: 15000 }).then(() => true, () => false)
const shot = async (page, name) => { await page.waitForTimeout(350); await page.screenshot({ path: `tests/out/firstsnow-${name}.png` }) }
const hunting = (page, forest) => until(page, (f) => game.scene.constructor.name === 'Hunt' && Boolean(game.scene.forest) === f && game.scene.steps > 5 && !game.curtain, forest)
/** Puts them on a tile, and moves the clock by hand so that pictures do not depend on this machine. */
const put = (page, column, row, seconds = 0.5) => page.evaluate(([c, r, s]) => {
  const { scene } = game
  Object.assign(scene.hero.at, { x: c * 32, y: r * 32 })
  Object.assign(scene.camera, { x: scene.hero.at.x, y: scene.hero.at.y })
  for (let i = 0; i < s * 120; i++) scene.tick()
}, [column, row, seconds])
const pass = (page, seconds) => page.evaluate((s) => { for (let i = 0; i < s * 120; i++) game.scene.tick() }, seconds)
/** One animal in a meadow, and no others. */
const only = (page, kind) => page.evaluate((kind) => {
  const { scene } = game
  scene.message.value = ''
  for (const b of scene.beasts) b.entity.destroy()
  scene.land.add('animal', { x: 77 * 32, y: 91 * 32, kind })
  const [b] = scene.beasts
  Object.assign(b, { looks: -2.4, left: 99 })
  for (let i = 0; i < 2; i++) scene.tick()
  return scene.camera.toScreen(b.at.x, b.at.y)
}, kind)

async function wide() {
  const page = await open({ viewport: { width: 960, height: 600 } })
  await shot(page, 'menu')
  await button(page, 'How to hunt').click()
  await shot(page, 'keys')
  await button(page, 'Back').click()
  await button(page, 'Go hunting').click()
  check(await hunting(page, false), 'the game starts')
  await shot(page, 'start')
  const x = await page.evaluate(() => game.scene.hero.at.x)
  await page.keyboard.down('KeyD')
  check(await until(page, (v) => game.scene.hero.at.x > v + 20, x), 'D walks to the right of the screen')
  await page.keyboard.up('KeyD')

  await put(page, 81, 94)
  let at = await only(page, 'deer')
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  check(await until(page, () => game.scene.hero.draw >= 1), 'holding the mouse draws the bow')
  await shot(page, 'bow')
  await page.mouse.up()
  check(await until(page, () => game.scene.arrows.value === 7), 'letting go shoots')
  await page.keyboard.press('KeyQ')
  check(await seen(page, 'Rifle, 6 cartridges'), 'Q takes the rifle')
  at = await only(page, 'stag')
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  check(await until(page, () => game.scene.hero.draw >= 1 && game.scene.lens.blur > 3), 'aiming with it blurs what is far from the middle')
  await shot(page, 'rifle')
  await page.mouse.up()
  check(await until(page, () => game.scene.cartridges.value === 5 && game.scene.beasts.every((b) => b.mood === 'fall')), 'and it brings down a stag')
  await pass(page, 1)
  await put(page, 77.8, 91.2, 0.2)
  check(await seen(page, 'E Butcher the stag'), 'it can be butchered')
  await page.keyboard.press('KeyE')
  check(await until(page, () => game.scene.hero.kneels && game.scene.work.value > 0.3), 'the hunter kneels')
  await shot(page, 'butcher')
  check(await until(page, () => game.scene.meat.value === 10), 'and has the meat')

  await only(page, 'bear')
  await page.evaluate(() => { const { scene } = game, [b] = scene.beasts, mine = scene.tracks.marks.filter((m) => m.by === b.id).sort((a, c) => a.born - c.born); Object.assign(scene.hero.at, { x: mine[0].x, y: mine[0].y }); Object.assign(scene.camera, { x: scene.hero.at.x, y: scene.hero.at.y }); for (let i = 0; i < 30; i++) scene.tick() })
  check(await seen(page, 'E Read the tracks'), 'tracks can be read')
  await page.keyboard.press('KeyE')
  check(await seen(page, /of a bear, .* old/), 'and tell what it was, and when')
  check(await seen(page, /^Bear, /), 'and are followed')
  await shot(page, 'tracks')

  // At home, in the evening.
  await page.evaluate(() => { game.scene.tracks.forget(); game.scene.time = 0.86; game.scene.message.value = '' })
  await put(page, 100.6, 86.8)
  check(await seen(page, 'E Hang up the meat'), 'the smokehouse is there')
  await page.keyboard.press('KeyE')
  check(await seen(page, 'Smokehouse 10 of 70'), 'and takes it')
  await shot(page, 'night')
  await page.evaluate(() => { game.scene.land.setOpen(96, 85, 'south', true) })
  await put(page, 96.5, 83)
  await shot(page, 'inside')
  await page.evaluate(() => { game.scene.hero.at.level = 1 })
  await put(page, 95.6, 81.2)
  check(await seen(page, 'E Sleep until morning'), 'the bed is in the loft')
  await shot(page, 'loft')
  await page.keyboard.press('KeyE')
  check(await until(page, () => game.scene.day.value === 2 && !game.scene.asleep.value), 'sleeping leads to the next day')

  await page.close()
}

async function forest() {
  const page = await open({ viewport: { width: 960, height: 600 } })
  await button(page, 'Go hunting').click()
  check(await hunting(page, false), 'the game starts')
  await put(page, 92.5, 45)
  check(await seen(page, 'E Go into the deep forest'), 'the path to the forest')
  await page.keyboard.press('KeyE')
  check(await hunting(page, true), 'leads there')
  await shot(page, 'forest')
  const seed = await page.evaluate(() => game.scene.forest.seed)
  await page.keyboard.press('Escape')
  check(await button(page, 'Go on').waitFor({ timeout: 5000 }).then(() => true, () => false), 'Escape pauses')
  await shot(page, 'pause')
  await page.reload()
  await page.waitForFunction(() => globalThis.game?.scene?.constructor.name === 'Menu' && !game.curtain, null, { timeout: 30000 })
  await button(page, 'Go on, day 1').click()
  check(await hunting(page, true) && await page.evaluate(() => game.scene.forest.seed) === seed, 'after a reload it goes on in the same forest')
  await page.evaluate(() => { game.scene.finds.value = ['shotgun']; game.scene.shells.value = 6; game.scene.swap('shotgun') })
  const pond = await page.evaluate(() => { const c = game.scene.forest.clearings.find((c) => c.role === 'pond'); return [c.column + 4, c.row + 6] })
  await put(page, ...pond)
  await page.evaluate(() => { for (const b of game.scene.beasts) if (b.kind === 'duck') b.flee(); for (let i = 0; i < 90; i++) game.scene.tick() })
  await shot(page, 'ducks')
  await page.evaluate(() => { game.scene.hung.value = 69; game.scene.meat.value = 3; game.scene.travel() })
  check(await hunting(page, false), 'and home again')
  await put(page, 100.6, 86.8)
  await page.keyboard.press('KeyE')
  check(await seen(page, 'Let it snow'), 'a full smokehouse wins')
  await shot(page, 'won')
  await button(page, 'To the menu').click()
  check(await until(page, () => game.scene.constructor.name === 'Menu' && !game.curtain), 'and the menu')
  await page.waitForTimeout(1500)
  await shot(page, 'winter')
  await page.close()
}

async function phone() {
  const page = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  await shot(page, 'phone-menu')
  await button(page, 'Go hunting').tap()
  check(await hunting(page, false), 'the game starts')
  await shot(page, 'phone')
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const y = await page.evaluate(() => game.scene.hero.at.y)
  await touch('touchStart', { x: 90, y: 620, id: 1 })
  await touch('touchMove', { x: 90, y: 670, id: 1 })
  check(await until(page, (v) => game.scene.hero.at.y > v + 15, y), 'sliding a finger walks')
  await touch('touchEnd')
  check(await until(page, () => !game.scene.input.down('StickDown')), 'letting go stops')
  await button(page, 'Swap').tap()
  check(await until(page, () => game.scene.weapon.value === 'rifle'), 'Swap takes the rifle')
  await put(page, 80, 93)
  await only(page, 'deer')
  await page.evaluate(() => { game.scene.hero.looks = Math.atan2(-2, -3); game.scene.hero.loading = 0 })
  await page.waitForTimeout(400)
  const b = await button(page, 'Rifle').boundingBox()
  await touch('touchStart', { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 2 })
  check(await until(page, () => game.scene.hero.draw >= 1), 'holding the button aims')
  await shot(page, 'phone-aim')
  await touch('touchEnd')
  check(await until(page, () => game.scene.cartridges.value === 5), 'and letting go shoots')
  check(await until(page, () => game.scene.beasts.every((b) => b.kind !== 'deer' || b.mood === 'fall' || b.hurt)), 'without a mouse it finds the animal by itself')
  await button(page, 'Pause').tap()
  await shot(page, 'phone-pause')
  await page.close()
}

const all = { wide, forest, phone }
for (const part of parts) { console.log(part); await all[part]() }
check(errors.length === 0, `no errors ${errors.join(' | ')}`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

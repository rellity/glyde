// Edits a game while it runs, and checks what stays and what changes.
// Usage: node tests/hot.mjs   (CHROME=/path/to/chrome to override)
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
mkdirSync('tests/out', { recursive: true })
const copy = mkdtempSync('tests/out/hot-')
cpSync('tests/hot/src', `${copy}/src`, { recursive: true })
cpSync('tests/hot/glyde.config.ts', `${copy}/glyde.config.ts`)
const server = await serve(copy)
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan',
    '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 500, height: 400 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(server.url)
  await page.waitForFunction(() => globalThis.game?.scene?.steps > 10, null, { timeout: 20000 })
  await page.getByRole('button', { name: 'Add' }).click()
  // Marks that are lost when the page, or only the scene, starts again.
  const mark = () => page.evaluate(() => { globalThis.stays ??= true; game.scene.mark = true })
  await mark()
  const state = () => page.evaluate(() => (globalThis.stays ? (game.scene.mark ? 'kept' : 'scene') : 'page'))
  // The page follows with the next frame.
  const words = async () => { await page.waitForTimeout(80); return page.evaluate(() => document.body.innerText) }
  /** Changes a file, and waits until the game has it. */
  const edit = async (file, from, to) => {
    const path = `${copy}/src/${file}`, before = readFileSync(path, 'utf8')
    if (!before.includes(from)) throw new Error(`${file} has no ${from}`)
    await page.evaluate(() => { const n = document.getElementById('glyde-note'); if (n) n.textContent = '' })
    writeFileSync(path, before.replace(from, to))
    await page.waitForFunction(() => !globalThis.stays || document.getElementById('glyde-problem') || document.getElementById('glyde-note')?.textContent, null, { timeout: 10000 })
    return () => { writeFileSync(path, before) }
  }
  const speed = () => page.evaluate(async () => {
    const at = () => game.scene.placeOf(game.scene.walker).x
    const x = at(), s = game.scene.steps
    await new Promise((r) => setTimeout(r, 400))
    return (at() - x) / ((game.scene.steps - s) / game.scene.stepRate)
  })

  check(Math.abs(await speed() - 60) < 1, 'it walks')
  const x = await page.evaluate(() => game.scene.placeOf(game.scene.walker).x)
  await edit('things.ts', 'SPEED = 60', 'SPEED = 240')
  check(Math.abs(await speed() - 240) < 4 && await state() === 'kept', 'a number at the top of a file')
  check(await page.evaluate((x) => game.scene.placeOf(game.scene.walker).x > x, x), 'and it goes on from where it was')
  await edit('things.ts', 'w.x += w.way', 'w.x -= w.way')
  check(Math.abs(await speed() + 240) < 4 && await state() === 'kept', 'a function')
  await edit('things.ts', "'Points'", "'Score'")
  check((await words()).includes('Score: 5') && await state() === 'kept', 'a function of the interface. The signal keeps its value')
  await page.evaluate(() => { document.querySelector('.scroll').scrollTop = 40 })
  await page.waitForTimeout(100)
  await edit('room.ts', "'Add'", "'More'")
  await page.waitForTimeout(100)
  check(await page.evaluate(() => document.querySelector('.scroll').scrollTop === 40), 'the interface stays scrolled')
  await page.getByRole('button', { name: 'More' }).click()
  check((await words()).includes('Score: 10') && await state() === 'kept', 'a button')
  await edit('room.ts', 'jump = 5', 'jump = 100')
  await page.getByRole('button', { name: 'More' }).click()
  check((await words()).includes('Score: 110') && await state() === 'kept', 'a field of the scene')
  await edit('things.ts', 'says hello', 'barks')
  await page.waitForTimeout(300)
  check(await page.evaluate(() => game.scene.told.at(-1) === 'Rex barks' && game.scene.told[0] === 'Rex says hello') && await state() === 'kept', 'a method, called by a script that still runs')
  await edit('things.ts', "name = 'Rex'", "name = 'Rex'\n  age = 7")
  check(await page.evaluate(() => game.scene.pet.age === 7 && game.scene.pet.steps > 50) && await state() === 'kept', 'a new field of an object that lives')
  await edit('things.ts', 'way = 1', 'way = 1; tired = 3')
  await edit('things.ts', 'w.way * SPEED', 'w.way * SPEED / w.tired')
  check(Math.abs(await speed() + 80) < 3 && await state() === 'kept', 'a new field of a thing')
  await edit('room.ts', 'this.pet.steps++', 'this.pet.steps = -1')
  await page.waitForTimeout(100)
  check(await page.evaluate(() => game.scene.pet.steps === -1) && await state() === 'kept', 'a method of the scene')
  await edit('things.ts', "size: 20, color: '#ffd60a'", "size: 90, color: '#ff0000'")
  await page.waitForTimeout(200)
  await page.evaluate(() => { game.scene.walker.x = 0 })
  await page.screenshot({ path: 'tests/out/hot.png' })
  const color = await page.evaluate(async () => {
    const at = game.scene.camera.toScreen(game.scene.placeOf(game.scene.walker).x - 10, 0), p = (await game.picture()).get(at.x, at.y) >>> 0
    return p.toString(16)
  })
  check(color === 'ff0000ff' && await state() === 'kept', `what is drawn (${color})`)

  // A file that was not there when the server started.
  writeFileSync(`${copy}/src/extra.ts`, "export const word = 'Total'\n")
  await edit('things.ts', "'Score'", 'word')
  await edit('things.ts', 'import {', "import { word } from './extra'\nimport {")
  await page.waitForFunction(() => !document.getElementById('glyde-problem'), null, { timeout: 5000 }).catch(() => {})
  check((await words()).includes('Total: 110') && await state() === 'kept', 'a new file')
  errors.length = 0

  // What is made once.
  await edit('level.json', '3', '6')
  check(await page.evaluate(() => game.scene.walls.length === 6) && await state() === 'scene', 'a level: the scene starts again')
  await mark()
  check((await words()).includes('Total: 110'), 'and what is outside of it stays')
  await edit('room.ts', 'i * 40', 'i * 50')
  check(await page.evaluate(() => game.scene.placeOf(game.scene.walls[2]).x === 100) && await state() === 'scene', 'something that is placed at the start')
  await mark()

  // Mistakes.
  let undo = await edit('room.ts', 'step(dt: number) {', 'step(dt: number) { ((')
  const steps = await page.evaluate(() => game.scene.steps)
  await page.waitForTimeout(200)
  check(/room.ts:\d+:[^]*Fix it/.test(await words()) && await page.evaluate((s) => game.scene.steps > s, steps), 'code that is none is shown, and the game goes on')
  undo()
  await page.waitForFunction(() => !document.getElementById('glyde-problem'), null, { timeout: 5000 }).then(() => check(true, 'and it leaves'), () => check(false, 'and it leaves'))
  check(await state() === 'kept', 'with everything still there')
  errors.length = 0
  undo = await edit('room.ts', 'step(dt: number) {', 'step(dt: number) { null.x;')
  await page.waitForFunction(() => document.body.innerText.includes('The game stopped'), null, { timeout: 5000 })
  check(errors.length === 1, 'a mistake in a step stops it')
  errors.length = 0
  undo()
  await page.waitForFunction(() => game.scene.walls && document.body.innerText.includes('Total'), null, { timeout: 5000 }).catch(() => {})
  const was = await page.evaluate(() => game.scene.steps)
  await page.waitForTimeout(200)
  check(await state() === 'kept' && await page.evaluate((s) => game.scene.steps > s, was), 'and after mending it the same scene goes on')

  await edit('../glyde.config.ts', "'Hot'", "'Cold'")
  await page.waitForFunction(() => document.title === 'Cold' && globalThis.game?.scene, null, { timeout: 10000 })
  check(await state() === 'page', 'a setting starts everything again')

  // A scene that is a function.
  await edit('main.ts', "import { Room } from './room'", "import { plain } from './plain'\nimport { Room } from './room'")
  await edit('main.ts', 'game.go(Room)', 'game.go(plain)')
  await page.waitForFunction(() => globalThis.game?.scene?.state?.x > 1, null, { timeout: 10000 })
  await mark()
  const pace = () => page.evaluate(async () => { const { state } = game.scene, x = state.x, s = game.scene.steps; await new Promise((r) => setTimeout(r, 300)); return (state.x - x) / (game.scene.steps - s) * 120 })
  await edit('plain.ts', '60 * dt', '300 * dt')
  check(Math.abs(await pace() - 300) < 8 && await state() === 'kept', 'what a scene without a class calls')
  await edit('plain.ts', 'left: 5', 'left: 9')
  check(await page.evaluate(() => game.scene.state.left === 9) && await state() === 'scene', 'and where it is made, it starts again')
  check(errors.length === 0, `no errors ${errors.slice(0, 3).join(' | ')}`)
} catch (error) { check(false, error.stack) } finally {
  await browser.close()
  server.close()
  rmSync(copy, { recursive: true })
}
process.exit(failed ? 1 : 0)

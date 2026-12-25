// Opens the panel with the tools next to a game, and uses all of it.
// Usage: node tests/tools.mjs   (CHROME=/path/to/chrome to override)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
mkdirSync('tests/out', { recursive: true })
const server = await serve('tests/hot')
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan',
    '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(server.url)
  await page.waitForFunction(() => globalThis.game?.scene?.steps > 10, null, { timeout: 20000 })
  await page.keyboard.press('F1')
  const panel = page.frameLocator('iframe[title=Tools]')
  const press = (name) => panel.getByRole('button', { name, exact: true }).click()
  const tab = (name) => panel.getByRole('tab', { name }).click()
  const soon = (fn, message, arg) => page.waitForFunction(fn, arg, { timeout: 4000 }).then(() => check(true, message), () => check(false, message))

  await soon(() => Math.abs(game.scene.camera.width - 620) < 2, 'the game makes room for it')
  await panel.locator('.row', { hasText: 'walker' }).click()
  check(await panel.locator('.row').count() === 4 && await panel.locator('.row', { hasText: 'walls[2]' }).count() === 1, 'entities have the names of fields')
  await press('Pause')
  await soon(() => game.rate === 0, 'pause')
  const steps = await page.evaluate(() => game.scene.steps)
  await press('Step')
  await soon((s) => game.scene.steps === s + 1, 'one step', steps)
  await panel.getByLabel('y', { exact: true }).fill('-50')
  await soon(() => game.scene.walker.get(glyde.Transform).y === -50, 'a number of an entity')
  await panel.getByLabel('x', { exact: true }).fill('0')
  await soon(() => game.scene.walker.get(glyde.Transform).x === 0, 'and where it is')
  await page.waitForTimeout(400)
  // The mark around what is chosen.
  await page.screenshot({ path: 'tests/out/tools-entities.png' })
  const mark = await page.evaluate(async () => { const p = await game.picture(), at = game.scene.camera.toScreen(0, -50); let n = 0; for (let y = -30; y < 30; y++) for (let x = -30; x < 30; x++) { const c = p.get(at.x + x, at.y + y); if ((c & 255) > 200 && ((c >> 8) & 255) < 130 && ((c >> 16) & 255) > 180) n++ } return n })
  check(mark > 40, `a frame around it (${mark})`)

  await press('Pick')
  await page.waitForTimeout(300)
  const at = await page.evaluate(() => game.scene.camera.toScreen(40, 80))
  await page.mouse.click(at.x, at.y)
  await panel.locator('.row[aria-pressed=true]', { hasText: 'walls[1]' }).waitFor().then(() => check(true, 'a click in the game chooses'), () => check(false, 'a click in the game chooses'))
  await panel.getByLabel('fill', { exact: true }).fill('#00ff00')
  await panel.getByLabel('fill', { exact: true }).press('Enter')
  await soon(() => game.scene.walls[1].get(glyde.Shape).fill === 0xff00ff00, 'a color')
  await panel.getByPlaceholder('Find by name').fill('walker')
  await page.waitForTimeout(400)
  check(await panel.locator('.row').count() === 1, 'find')

  await press('Go on')
  await tab('Values')
  await panel.getByLabel('SPEED').fill('300')
  const speed = await page.evaluate(async () => { const x = () => game.scene.placeOf(game.scene.walker).x, a = x(), s = game.scene.steps; await new Promise((r) => setTimeout(r, 300)); return (x() - a) / (game.scene.steps - s) * 120 })
  check(Math.abs(speed - 300) < 8, `a number at the top of a file (${speed.toFixed(0)})`)
  await panel.getByLabel('score').fill('42')
  await soon(() => document.body.innerText.includes('Points: 42'), 'a signal')
  await page.screenshot({ path: 'tests/out/tools-values.png' })

  await tab('Room')
  await panel.getByLabel('jump').fill('7')
  await soon(() => game.scene.jump === 7, 'a field of the scene')
  await tab('Speed')
  await panel.getByText('walk', { exact: true }).waitFor().then(() => check(true, 'the time of each system'), () => check(false, 'the time of each system'))
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'tests/out/tools-speed.png' })
  await page.evaluate(() => console.warn('watch out', { a: 1 }))
  await tab('Log')
  await panel.getByText('watch out {"a":1}').waitFor().then(() => check(true, 'the log'), () => check(false, 'the log'))
  await press('Restart')
  await soon(() => game.scene.steps < 60 && game.scene.jump === 5, 'restart')

  // In a window of its own, and from another place.
  const other = await browser.newPage()
  await other.goto(`${server.url}glyde-tools`)
  await other.locator('.row').first().waitFor().then(() => check(true, 'a page of its own'), () => check(false, 'a page of its own'))
  await other.close()
  const refused = await fetch(`${server.url}glyde-link?as=tools`, { headers: { Origin: 'http://elsewhere.example' } })
  check(refused.status === 403, 'other pages may not connect')

  await page.keyboard.press('F1')
  await soon(() => game.scene.camera.width === 1000 && game.tools === null && !Object.hasOwn(game.scene, 'step'), 'closed, nothing of it is left')
  check(errors.length === 0, `no errors ${errors.slice(0, 3).join(' | ')}`)
} catch (error) { check(false, error.stack) } finally {
  await browser.close()
  server.close()
}
process.exit(failed ? 1 : 0)

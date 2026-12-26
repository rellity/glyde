// Checks sound in the browser, and that the page reloads when a file changes.
// Usage: node tests/web.mjs   (CHROME=/path/to/chrome to override)
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
// A copy, so that nobody's files are touched. Inside the project, so that it finds `glyde`.
// Not inside of battle, or a check that plays that would reload.
mkdirSync('tests/out', { recursive: true })
const copy = mkdtempSync('tests/out/web-')
cpSync('battle/src', `${copy}/src`, { recursive: true })
cpSync('battle/glyde.config.ts', `${copy}/glyde.config.ts`)
cpSync('battle/art', `${copy}/art`, { recursive: true })
const server = await serve(copy)
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan',
    '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 760 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // Listen to what reaches the speakers.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode && !(this instanceof AnalyserNode)) {
        window.ear ??= new AnalyserNode(to.context)
        connect.call(this, window.ear)
      }
      return connect.call(this, to, ...rest)
    }
    window.loudest = async (ms) => {
      let max = 0
      const data = new Float32Array(2048)
      for (const end = performance.now() + ms; performance.now() < end; await new Promise((r) => setTimeout(r, 20))) {
        if (window.ear) { ear.getFloatTimeDomainData(data); for (const v of data) max = Math.max(max, Math.abs(v)) }
      }
      return max
    }
  })
  await page.goto(server.url)
  await page.waitForFunction(() => window.game?.scene?.menu.value, null, { timeout: 20000 })
  await page.mouse.click(200, 300)
  const loud = await page.evaluate(() => loudest(1500))
  check(loud > 0.02 && loud <= 1, `the music plays after the first click (peak ${loud.toFixed(2)})`)
  await page.getByRole('button', { name: 'Sound on' }).click()
  await page.waitForTimeout(500)
  const quiet = await page.evaluate(() => loudest(700))
  check(quiet < 0.001, `the Sound button mutes it (peak ${quiet.toFixed(4)})`)
  check(await page.getByRole('button', { name: 'Sound off' }).isVisible(), 'its label follows')

  const settings = `${copy}/glyde.config.ts`, file = `${copy}/src/main.ts`
  const before = readFileSync(file, 'utf8')
  const at = Date.now()
  writeFileSync(settings, readFileSync(settings, 'utf8').replace(/title: .*/, "title: 'Changed',"))
  await page.waitForFunction(() => document.title === 'Changed' && window.game, null, { timeout: 10000 })
  check(true, `a change reaches the page (${Date.now() - at} ms)`)
  writeFileSync(file, 'this is not a program')
  await page.waitForFunction(() => document.body.innerText.includes('Fix it'), null, { timeout: 10000 }).then(() => check(true, 'a mistake is shown on the page'), () => check(false, 'a mistake is shown on the page'))
  writeFileSync(file, before)
  await page.waitForFunction(() => window.game?.scene, null, { timeout: 10000 }).then(() => check(true, 'and fixing it brings the game back'), () => check(false, 'and fixing it brings the game back'))
  check(errors.length === 0, `no errors ${errors.slice(0, 3).join(' | ')}`)
} finally {
  await browser.close()
  server.close()
  rmSync(copy, { recursive: true })
}
process.exit(failed ? 1 : 0)

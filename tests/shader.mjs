// Compares shaders on the GPU, pixel by pixel, with the same functions run as TypeScript.
// Usage: node tests/shader.mjs   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const server = await serve('tests/shaders')
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan',
    '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
let failed = false
try {
  const page = await browser.newPage({ viewport: { width: 740, height: 80 } })
  page.on('console', (m) => { if (m.type() === 'error') { failed = true; console.log('  FAIL', m.text()) } })
  page.on('pageerror', (e) => { failed = true; console.log('  FAIL', e.message) })
  await page.goto(server.url)
  await page.waitForFunction(() => window.game?.scene, null, { timeout: 20000 })
  await page.waitForTimeout(800)
  const picture = await page.screenshot({ path: 'tests/out/shaders.png' })
  const results = await page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    ctx.drawImage(bitmap, 0, 0)
    return Array.from({ length: shaderCount }, (_, i) => {
      const got = ctx.getImageData(i * 64, 0, 64, 64).data
      let wrong = 0, first = ''
      // The outermost pixels are blended with the background.
      for (let y = 1; y < 63; y++) for (let x = 1; x < 63; x++) {
        const want = expected(i, x, y)
        const at = (y * 64 + x) * 4
        if ([0, 1, 2].some((c) => Math.abs(got[at + c] - want[c] * want[3]) > 3)) {
          wrong++
          first ||= `at ${x}, ${y}: ${[...got.slice(at, at + 3)]} instead of ${want.slice(0, 3).map((v) => Math.round(v * want[3]))}`
        }
      }
      return { wrong, first }
    })
  }, picture.toString('base64'))
  results.forEach(({ wrong, first }, i) => {
    // A few pixels lie exactly on an edge, where rounding decides.
    const ok = wrong <= 20
    if (!ok) failed = true
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} shader ${i + 1}: ${wrong} of 3844 pixels differ ${first}`)
  })

  // The same picture through a filter: turned around, with red and green swapped. Then without it again.
  const compare = (other, turned) => page.evaluate(async ([a, b, turned]) => {
    const pixels = async (data) => {
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
      const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
      ctx.drawImage(bitmap, 0, 0)
      return new Uint32Array(ctx.getImageData(0, 0, bitmap.width, bitmap.height).data.buffer)
    }
    const from = await pixels(a), to = await pixels(b)
    return to.reduce((n, c, i) => {
      const old = turned ? from[from.length - 1 - i] : from[i]
      const want = turned ? ((old & 0xffff0000) | ((old & 255) << 8) | ((old >>> 8) & 255)) >>> 0 : old
      return n + (c !== want ? 1 : 0)
    }, 0)
  }, [picture.toString('base64'), other.toString('base64'), turned])
  const report = (name, wrong) => { if (wrong) failed = true; console.log(`  ${wrong ? 'FAIL' : 'ok  '} ${name}: ${wrong} pixels differ`) }
  await page.evaluate(() => { game.scene.filter = turned; game.wake() })
  await page.waitForTimeout(500)
  report('a filter turns the whole picture around', await compare(await page.screenshot(), true))
  await page.evaluate(() => { game.scene.filter = null; game.wake() })
  await page.waitForTimeout(500)
  report('and it can be taken away', await compare(await page.screenshot(), false))
} finally {
  await browser.close()
  server.close()
}
process.exit(failed ? 1 : 0)

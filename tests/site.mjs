// Opens every page of the documentation in a real browser, wide and on a phone.
// Usage: node tests/site.mjs [wide|phone ...]   (CHROME=/path/to/chrome, SITE=address of a running site)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
const parts = process.argv.length > 2 ? process.argv.slice(2) : ['wide', 'phone']
const server = process.env.SITE ? { url: process.env.SITE, close() {} } : await serve('site')
const args = ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan',
  '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist']
const executablePath = process.env.CHROME ?? '/usr/bin/google-chrome'
const browser = await chromium.launch({ executablePath, args })
const errors = []
const open = async (options, from = browser) => {
  const page = await from.newPage(options)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(server.url)
  return page
}
const h1 = (page) => page.getByRole('heading', { level: 1 })

if (parts.includes('wide')) {
  const page = await open({ viewport: { width: 1280, height: 800 } })
  await h1(page).waitFor({ timeout: 20000 })
  const nav = page.getByRole('navigation')
  const names = await nav.getByRole('link').allTextContents()
  for (const name of names) {
    await nav.getByRole('link', { name, exact: true }).click()
    await page.waitForFunction((n) => document.querySelector('[aria-current=page]')?.textContent === n && document.querySelector('[role=main]').scrollTop === 0, name, { timeout: 8000 })
      .catch(() => check(false, `${name} opens`))
    await page.waitForTimeout(700)
    await page.screenshot({ path: `tests/out/site-${new URL(page.url()).hash.slice(1)}.png` })
  }
  check(names.length > 12, `all ${names.length} pages open`)
  check(await nav.locator('[aria-current=page]').count() === 1, 'the current page is marked')
  await page.goBack()
  await page.waitForFunction((n) => document.querySelector('h1')?.textContent.includes(n), names.at(-2))
  check(true, 'going back works')
  await nav.getByRole('textbox').fill('substeps')
  await page.waitForTimeout(400)
  check((await nav.getByRole('link').allTextContents()).includes('Physics') && await nav.getByRole('link').count() < 6, 'search finds the page about substeps')

  // Mixed fonts have to line up as well: compare the drawn paragraph with the copy.
  await page.goto(server.url.replace(/#.*/, '') + '#scenes')
  await page.waitForFunction(() => document.querySelector('h1')?.textContent.startsWith('Scenes'))
  await page.waitForTimeout(500)
  const widths = await page.evaluate(() => [...document.querySelectorAll('[role=main] p > span')].filter((s) => s.childElementCount > 1)
    .map((s) => Math.abs([...s.children].reduce((w, c) => w + c.getBoundingClientRect().width, 0) - s.getBoundingClientRect().width)))
  check(widths.length > 5 && Math.max(...widths) < 1, `${widths.length} lines with mixed fonts`)
  const p = page.getByText('The world moves in steps').first()
  const box = async () => page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    ctx.drawImage(bitmap, 0, 0)
    const { data: d, width: w, height: h } = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    const rows = [], cols = []
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 1] < 140) { rows.push(y); cols.push(x) }
    return [Math.min(...cols), Math.min(...rows), cols.reduce((a, b) => Math.max(a, b), 0), rows.reduce((a, b) => Math.max(a, b), 0)]
  }, (await p.screenshot()).toString('base64'))
  const drawn = await box()
  const css = await page.addStyleTag({ content: '[role=main] * { color: #15171c !important } canvas { visibility: hidden } body { background: #fff }' })
  const copied = await box()
  await css.evaluate((e) => e.remove())
  check(drawn.every((v, i) => Math.abs(v - copied[i]) <= 1), `the paragraph lines up with its copy (${drawn} and ${copied})`)
  await page.close()
}

if (parts.includes('phone')) {
  const page = await open({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })
  await h1(page).waitFor({ timeout: 20000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'tests/out/site-phone.png' })
  await page.getByRole('button', { name: 'Contents' }).tap()
  await page.waitForTimeout(300)
  await page.screenshot({ path: 'tests/out/site-phone-menu.png' })
  await page.getByRole('link', { name: 'Building an interface', exact: true }).tap()
  await page.waitForFunction(() => document.querySelector('h1')?.textContent.startsWith('Building'))
  await page.getByRole('button', { name: 'More' }).tap()
  const even = page.getByText('An even number', { exact: true })
  check(await even.waitFor({ timeout: 5000 }).then(() => true, (e) => { console.log(e.message); return false }), 'the demo works by touch')
  await page.screenshot({ path: 'tests/out/site-phone-ui.png' })
  await page.locator('[role=main]').evaluate((e) => e.scrollTo(0, 700))
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'tests/out/site-phone-code.png' })
  for (const id of ['layout', 'styles', 'sound']) {
    await page.evaluate((id) => { location.hash = id }, id)
    await page.waitForTimeout(900)
    await page.screenshot({ path: `tests/out/site-phone-${id}.png` })
  }
  await page.close()

  const bare = await chromium.launch({ executablePath, args: ['--disable-features=WebGPU', '--disable-gpu'] })
  const before = errors.length
  const old = await bare.newPage({ viewport: { width: 390, height: 780 } })
  await old.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }))
  await old.goto(server.url)
  await old.waitForTimeout(1000)
  check(await old.getByText('This browser has no WebGPU').isVisible() && await old.locator('h1').count() > 12, 'without WebGPU all pages are plain text')
  await old.screenshot({ path: 'tests/out/site-plain.png' })
  errors.length = before
  await bare.close()
}
check(errors.length === 0, `no errors${errors.length ? ': ' + [...new Set(errors)].slice(0, 5).join(' | ') : ''}`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

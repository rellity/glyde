// Sliders, checkboxes, tabs, dropdowns and dialogs, with the mouse, a finger, keys and a gamepad. As HTML, and without.
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

const servers = { html: await serve('tests/widgets', { MIRROR: '1' }), drawn: await serve('tests/widgets') }
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }

async function run(kind) {
  const page = await (await browser.newContext({ viewport: { width: 700, height: 520 }, hasTouch: true })).newPage()
  page.on('pageerror', (e) => check(false, `${kind}: ${e.message}`))
  page.on('console', (m) => { if (m.type() === 'error') check(false, `${kind}: ${m.text()}`) })
  await page.goto(servers[kind].url)
  await page.waitForFunction(() => globalThis.game?.frames > 1, null, { timeout: 20000 })
  await page.evaluate(() => {
    const all = (n) => [n, ...n.items().flatMap(all)]
    const words = (n) => (n.text ?? '') + n.items().map(words).join(' ')
    window.find = (role, name = '') => all(game.root).find((n) => (role ? n.ariaRole === role || (role === 'slider' && n.range) : n.onPress && !n.ariaRole) && (n.ariaLabel + words(n)).includes(name))
    window.box = (...a) => { const n = find(...a), [x, y] = n.onScreen(); return { x, y, w: n.size[0], h: n.size[1] } }
    window.values = () => { const { volume, music, page, size, asks } = game.scene; return [volume, music, page, size, asks].map((s) => s.value).join(' ') }
  })
  const rest = () => page.evaluate(async () => { const f = game.frames; game.wake(); for (let i = 0; i < 60 && game.frames < f + 2; i++) await new Promise((r) => setTimeout(r, 20)) })
  const box = (...a) => page.evaluate((a) => box(...a), a)
  const click = async (...a) => { const b = await box(...a); await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2); await rest() }
  const key = async (k) => { await page.keyboard.press(k); await rest() }
  const pad = async (k) => { const took = await page.evaluate((k) => (game.host.mirror ?? game.host.drawn).navigate(k), k); await rest(); return took }
  const is = async (wanted, message) => { const got = await page.evaluate(() => values()); check(got === wanted, `${kind}: ${message} (${got}${got === wanted ? '' : `, not ${wanted}`})`) }

  const s = await box('slider')
  await page.mouse.move(s.x + s.w / 2, s.y + 12); await page.mouse.down(); await page.mouse.move(s.x + s.w * 0.8, s.y + 90, { steps: 4 })
  await is('0.85 true sound 1080 false', 'the slider follows the mouse, also when it is not over it')
  await page.mouse.up()
  await key('ArrowLeft'); await key('ArrowLeft'); await is('0.75 true sound 1080 false', 'and the left key, by its steps')
  await page.touchscreen.tap(s.x + 10, s.y + 12); await rest(); await is('0 true sound 1080 false', 'a finger puts it to its start')
  await click('checkbox', 'Music'); await is('0 false sound 1080 false', 'a click turns the checkbox off')
  await key('Space'); await is('0 true sound 1080 false', 'and Space on')
  await click('tab', 'Picture'); await is('0 true picture 1080 false', 'a click picks a tab')
  await key('ArrowRight'); await is('0 true keys 1080 false', 'an arrow picks the next one')
  await key('ArrowDown'); await key('ArrowUp'); await is('0 true keys 1080 false', 'going away and back picks no other')
  await page.evaluate(() => { game.scene.log.length = 0 })
  await click('combobox'); await rest()
  if (kind === 'html') await page.screenshot({ path: 'tests/out/widgets-open.png' })
  await key('ArrowDown'); await key('Enter'); await is('0 true keys 1440 false', 'a dropdown opens, and keys pick from it')
  await key('Enter'); await click('option', '3840'); await is('0 true keys 2160 false', 'so does a click')
  await key('Enter'); await page.mouse.click(600, 60); await rest()
  check(await page.evaluate(() => !find('listbox') && !game.scene.log.some((l) => l.startsWith('down') || l === 'ArrowDown')), `${kind}: a press next to it closes it, and the game hears nothing of all that`)
  await pad('ArrowDown'); check(await pad('Enter') && await page.evaluate(() => values().endsWith('true') && !!find('dialog')), `${kind}: a gamepad comes back out of it, and opens the dialog`)
  await page.screenshot({ path: `tests/out/widgets-${kind}.png` })
  const back = await box('checkbox', 'Music'); await page.mouse.click(back.x + 5, back.y + 5); await rest()
  await is('0 true keys 2160 false', 'a press next to the dialog closes it, and not more')
  await key('Enter'); await pad('ArrowRight'); await pad('Enter')
  check((await page.evaluate(() => game.scene.log)).includes('left'), `${kind}: arrows move between its buttons`)
  await page.evaluate(() => { game.scene.log.length = 0 })
  await key('Escape'); await is('0 true keys 2160 false', 'Escape closes it')
  await key('Escape'); check((await page.evaluate(() => game.scene.log.join())) === 'Escape', `${kind}: and only the next one is for the game`)
  await key('Enter'); check(await pad('Escape') && !(await page.evaluate(() => find('dialog'))), `${kind}: B of a gamepad closes it too`)
  if (kind === 'html') {
    await key('Enter')
    const said = await page.evaluate(() => {
      const el = (s) => document.querySelector(`.glyde ${s}`), a = (s, n) => el(s)?.getAttribute(n), slider = el('[type=range]')
      return [a('[role=dialog]', 'aria-label'), a('[role=dialog]', 'aria-modal'), slider.closest('[inert]') !== null, slider.min, slider.max, a('[type=range]', 'aria-valuetext'), a('[type=range]', 'aria-label'),
        a('[role=checkbox]', 'aria-checked'), a('[role=combobox]', 'aria-expanded'), document.querySelectorAll('[role=tab][aria-selected=true]').length, document.querySelectorAll('[role=tab][tabindex="0"]').length].join('|')
    })
    check(said === 'Leave the game?|true|true|0|1|0 percent|Volume|true|false|1|1', `html: screen readers learn all of it (${said})`)
    await key('Escape')
    await page.evaluate(() => { const el = document.querySelector('[type=range]'); el.value = '0.6'; el.dispatchEvent(new Event('input')) }); await rest()
    await is('0.6 true keys 2160 false', 'and can move the slider themselves')
  }
  await page.close()
}
await Promise.all(['html', 'drawn'].map(run))
await browser.close()
for (const s of Object.values(servers)) s.close()
if (failed) process.exit(1)

// A film with a sound, in a real browser: its pictures, its time, jumping, repeating and standing still.
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

const server = await serve('tests/video')
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
const page = await browser.newPage({ viewport: { width: 500, height: 300 } })
page.on('pageerror', (e) => check(false, e.message))
await page.goto(server.url)
await page.waitForFunction(() => globalThis.game?.scene?.film?.seconds > 0 && game.frames > 1, null, { timeout: 20000 })
await page.evaluate(() => {
  window.look = async () => {
    await new Promise((r) => setTimeout(r, 120))
    const { width, height, pixels } = (await game.picture()).data ?? await game.picture()
    const at = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4, [r, g, b] = pixels.subarray(at, at + 3)
    return r > 180 && g < 90 && b < 90 ? 'red' : g > 180 && r < 90 && b < 90 ? 'green' : b > 180 && r < 90 && g < 90 ? 'blue' : `${r},${g},${b}`
  }
  window.until = async (what, ms = 5000) => { for (const end = performance.now() + ms; performance.now() < end;) { if (what()) return true; await new Promise((r) => setTimeout(r, 15)) } return false }
})
const shape = await page.evaluate(() => { const { film: f } = game.scene; return `${f.width}x${f.height} ${Math.round(f.seconds)}` })
check(shape === '320x180 3', `it has a size and a length (${shape})`)
check(await page.evaluate(() => look()) === 'red', 'its first picture is there before it plays')

// Nobody has touched the page, so most browsers have no sound yet.
const early = await page.evaluate(async () => { const { film } = game.scene; film.play(game.audio); const ok = await until(() => film.time > 1.3); film.pause(); return [ok, await look()].join() })
check(early === 'true,green', `it plays before a click (${early})`)
await page.mouse.click(250, 150)
const joined = await page.evaluate(async () => {
  const { film } = game.scene, { context, main } = game.host.sound, ear = context.createAnalyser(), wave = new Float32Array(1024)
  main.connect(ear)
  await until(() => context.state === 'running')
  film.play(game.audio, { loop: true })
  let loud = 0
  // A computer without a sound device needs a while to notice.
  await until(() => { ear.getFloatTimeDomainData(wave); loud = Math.max(...wave); return loud > 0.02 && film.time > 1 && film.time < 2.5 }, 20000)
  film.play(game.audio)
  await until(() => film.time > 1.8), off = Math.abs(film.source.currentTime - film.time)
  return { loud, off }
})
check(joined.loud > 0.02, `then with sound (${joined.loud.toFixed(3)})`)
check(joined.off < 0.25, `and the pictures follow it (${joined.off.toFixed(3)} s)`)
const end = await page.evaluate(async () => { const { film } = game.scene; const ok = await until(() => film.done); return [ok, film.playing, await look()].join() })
const alone = await page.evaluate(async () => {
  const { film } = game.scene
  film.seek(0); film.play(game.audio); await until(() => film.time > 0.2)
  game.audio.pause(); const from = film.time
  const on = await until(() => film.time > from + 0.6, 3000)
  game.audio.resume(); await until(() => film.time > from + 1)
  const { voice } = film, off = Math.abs(voice.time - film.time)
  return [on, off < 0.2].join()
})
check(alone === 'true,true', `it goes on when the sound does not, and they meet again (${alone})`)
check(end === 'true,false,blue', `it ends (${end})`)
const jump = await page.evaluate(async () => { const { film } = game.scene; film.seek(1.5); await until(() => !film.source.seeking); const a = await look(); film.seek(0.2); await until(() => !film.source.seeking); return [a, await look()].join() })
check(jump === 'green,red', `it can jump while it stands still (${jump})`)
const again = await page.evaluate(async () => { const { film } = game.scene; film.seek(2.6); film.play(game.audio, { loop: true }); const back = await until(() => film.time < 1); await until(() => film.time > 0.3); return [back, film.playing].join() })
check(again === 'true,true', 'it repeats')
const left = await page.evaluate(async () => { const { film } = game.scene; await game.go(game.scene.constructor); await new Promise((r) => setTimeout(r, 400)); return [film.playing, film.source.paused].join() })
check(left === 'false,true', 'it ends with its scene')
await browser.close(); server.close()
process.exit(failed ? 1 : 0)

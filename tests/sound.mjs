// The effects on sound: does Windows, which computes them itself, sound like a browser? And pause, seek, endless sounds, microphone.
// Usage: node tests/sound.mjs   (CHROME=/path/to/chrome)
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

let failed = false
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); failed ||= !ok }
const server = await serve('tests/sound')
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
const page = await browser.newPage({ viewport: { width: 300, height: 200 } })
page.on('pageerror', (e) => check(false, e.message))
await page.goto(server.url)
await page.waitForFunction(() => window.game?.scene, null, { timeout: 20000 })
await page.mouse.click(100, 100)

for (const [name, { off, loud }] of Object.entries(await page.evaluate(() => effects()))) {
  check(off < (['echo again and again', 'together'].includes(name) ? 0.08 : 0.02) && loud > 0.01, `${name}: ${(off * 100).toFixed(2)} % apart`)
}
const ogg = await page.evaluate(() => oggs())
check(ogg.off < 1e-4 && ogg.late === 0 && ogg.more >= 0 && ogg.more <= 128, `the OGG reader gives what the browser gives (${ogg.off.toExponential(1)}, ${ogg.more} samples more)`)

const live = await page.evaluate(async () => {
  const { context, main } = game.host.sound, ear = context.createAnalyser()
  ear.fftSize = 2048
  main.connect(ear)
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const hear = async (ms = 200) => { await wait(ms); const f = new Float32Array(2048); ear.getFloatTimeDomainData(f); let up = 0; for (let i = 1; i < 2048; i++) if (f[i - 1] <= 0 && f[i] > 0) up++; return { loud: Math.sqrt(f.reduce((s, v) => s + v * v, 0) / 2048), hz: up * context.sampleRate / 2048 } }
  const { audio } = game.scene, out = {}
  const long = synth(3, (t) => Math.sin(t * (t < 1.5 ? 400 : 1200) * 6.2832) * 0.5)
  await long.load()
  const v = audio.play(long)
  out.first = await hear()
  v.pause()
  out.paused = await hear()
  const at = v.time
  await wait(150)
  out.stands = Math.abs(v.time - at) < 1e-6 && at > 0.1 && at < 0.5
  v.seek(1.7); v.resume()
  out.second = await hear()
  out.time = v.time
  v.stop()
  
  await wait(60)
  let phase = 0, hz = 500
  const siren = audio.play(synth(Infinity, (t, dt) => Math.sin((phase += dt * hz * 6.2832)) * 0.5))
  out.siren = await hear()
  hz = 1000
  out.higher = await hear(300)
  siren.pause()
  out.quiet = await hear(250)
  siren.resume()
  out.again = await hear()
  audio.main.effects = [muffle(200)]
  out.muffled = await hear(250)
  audio.main.effects = []
  siren.stop()
  out.ended = await hear(250)
  out.done = siren.done
  return out
})
const near = (a, b) => Math.abs(a - b) < b * 0.1
check(near(live.first.hz, 400) && live.paused.loud < 0.002 && live.stands, `a pause is silent, and time stands still (${live.first.hz.toFixed()} Hz, ${live.paused.loud.toFixed(4)})`)
check(near(live.second.hz, 1200) && live.time > 1.8 && live.time < 2.2, `it goes on from another place (${live.second.hz.toFixed()} Hz at ${live.time.toFixed(2)} s)`)
check(near(live.siren.hz, 500) && near(live.higher.hz, 1000) && live.quiet.loud < 0.002 && live.again.loud > 0.2, `an endless sound changes while it plays (${live.siren.hz.toFixed()}, ${live.higher.hz.toFixed()} Hz)`)
check(live.muffled.loud < live.again.loud * 0.15 && live.ended.loud < 0.002 && live.done, `effects on everything (${live.again.loud.toFixed(2)} to ${live.muffled.loud.toFixed(3)}), and an end`)

const taken = await page.evaluate(async () => { const s = await window.take(0.7); return s && [s.seconds, Math.max(...s.channels[0])] })
check(taken && taken[0] > 0.4 && taken[0] < 1.2 && taken[1] > 0.01, `the microphone (${taken})`)
await browser.close()
server.close()
process.exit(failed ? 1 : 0)

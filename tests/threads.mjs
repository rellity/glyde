// Files that stay, work on other threads, and requests that end with their scene, in a real browser.
import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

const server = await serve('tests/threads')
const api = createServer((q, a) => {
  a.setHeader('Access-Control-Allow-Origin', '*')
  if (q.url === '/slow') return
  a.end(JSON.stringify({ best: 7 }))
}).listen(0)
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
const errors = []
const page = await browser.newPage({ viewport: { width: 500, height: 300 } })
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && /glyde|rror/.test(m.text()) && errors.push(m.text()))
const open = async () => { await page.goto(server.url); await page.waitForFunction(() => globalThis.game?.scene?.steps > 2, null, { timeout: 20000 }) }
try {
  await open()
  const kept = await page.evaluate(async () => {
    const { files } = game.scene.tools
    await files.write('t/slots/1.json', { level: 3 })
    await files.write('t/big', new Uint8Array(12_000_000).fill(9))
    return (await files.list('t')).map((f) => `${f.name} ${f.size}`).join()
  })
  check(kept === 't/big 12000000,t/slots/1.json 11', 'files are written, also large ones')
  const work = await page.evaluate(async () => {
    const { slow } = game.scene.tools, from = game.frames, t = performance.now()
    const all = await Promise.all([1, 2].map((n) => slow(700, new Float32Array([n]))))
    return { frames: game.frames - from, ms: performance.now() - t, out: all.map((a) => [...a.twice, a.page]).join() }
  })
  check(work.out === '2,false,4,false', 'other threads get and give lists')
  check(work.frames > 4, `the game goes on meanwhile (${work.frames} frames)`)
  const more = await page.evaluate(async () => {
    const { wrong, later } = game.scene.tools
    const told = await wrong('luck').catch((e) => `${e.name}: ${e.message}`)
    const odd = await later(() => 1).then(() => 'copied', (e) => e.name)
    return [told, odd, ...await Promise.all([1, 2, 3, 4, 5, 6, 7, 8].map((n) => later(n)))].join()
  })
  check(more === 'RangeError: no luck,DataCloneError,2,3,4,5,6,7,8,9', `mistakes arrive, and more work than threads waits (${more})`)
  check(await page.evaluate(() => game.scene.tools.starts.peek()) === 1, 'threads do not start the game again')
  const net = await page.evaluate(async (url) => {
    const { best } = await (await fetch(url)).json()
    const never = fetch(`${url}/slow`, { signal: game.scene.untilExit }).then(() => 'came', (e) => e.name)
    await game.go(game.scene.constructor)
    return `${best} ${await never}`
  }, `http://localhost:${api.address().port}`)
  check(net === '7 AbortError', 'a request ends with its scene')
  await open()
  check(await page.evaluate(async () => (await game.scene.tools.files.json('t/slots/1.json')).level) === 3, 'files are there after a reload')
  await page.evaluate(async () => { const { files } = game.scene.tools; for (const f of await files.list('t')) await files.remove(f.name) })
  check(await page.evaluate(async () => (await game.scene.tools.files.list('t')).length) === 0, 'and can be removed')
} catch (e) { check(false, e.message) }
check(errors.length === 0, errors.length ? errors.join('\n') : 'no errors')
await browser.close(); server.close(); api.close(); api.closeAllConnections()
process.exit(failed ? 1 : 0)

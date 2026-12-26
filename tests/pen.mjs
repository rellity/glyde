// Pens, masks, blending, canvases and bent pictures on the GPU, looked at pixel by pixel.
// Usage: node tests/pen.mjs   (CHROME=/path/to/chrome)
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { serve } from './server.mjs'

mkdirSync('tests/out', { recursive: true })
const server = await serve('tests/pen')
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan',
    '--use-vulkan=swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
})
let failed = false
const check = (ok, message) => { if (!ok) failed = true; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`) }
const page = await browser.newPage({ viewport: { width: 700, height: 400 } })
page.on('console', (m) => { if (m.type() === 'error') check(false, m.text()) })
page.on('pageerror', (e) => check(false, e.message))
await page.goto(server.url)
await page.waitForFunction(() => window.game?.frames > 1, null, { timeout: 20000 })
const shot = await page.screenshot({ path: 'tests/out/pen.png' })

const seen = await page.evaluate(async (data) => {
  const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
  const c = new OffscreenCanvas(700, 400).getContext('2d')
  c.drawImage(bitmap, 0, 0)
  const screen = c.getImageData(0, 0, 700, 400).data
  const at = (x, y) => [...screen.slice(((y + 200) * 700 + x + 350) * 4).slice(0, 3)]
  const names = {
    multiply: [-300, -150], screen: [-230, -150], add: [-160, -150], shade: [-90, -150], beside: [-110, -170],
    inside: [0, -150], cut: [22, -172], hole: [70, -150], around: [96, -176], both: [140, -130], one: [140, -160], other: [165, -130],
    piece: [230, -170], bent: [220, -155], gone: [210, -170], half: [310, -150],
    turned: [-280, -50], turnedPicture: [-286, -14], turnedCorner: [-274, -6], line: [-190, -60], stripe: [-86, -30], border: [-118, -30], clear: [-29, -59],
    curve: [330, -45], curveBorder: [334, -49], curveOut: [340, -55], tall: [320, 36], narrow: [330, 20],
    live: [-300, 130], paint: [-225, 105], ground: [-245, 85], through: [-200, 130], empty: [-200, 113],
    drawn: [45, 130], front: [60, 130], back: [60, 105], a: [150, 100], b: [190, 100], c: [175, 160], d: [205, 160], corner: [261, 91], far: [338, 168],
  }
  const out = Object.fromEntries(Object.entries(names).map(([k, [x, y]]) => [k, at(x, y)]))
  // The same through the engine, which draws everything again.
  const mine = await game.picture()
  let off = 0
  for (let y = 0; y < 400; y += 3) for (let x = 0; x < 700; x += 3) {
    const color = mine.get(x, y), i = (y * 700 + x) * 4
    off = Math.max(off, ...[0, 8, 16].map((s, k) => Math.abs(((color >>> s) & 255) - screen[i + k])))
  }
  out.off = off
  const file = await createImageBitmap(new Blob([await mine.png()]))
  out.file = [file.width, file.height]
  const canvas = await game.picture(game.scene.floor)
  out.canvas = [canvas.width, canvas.height, canvas.get(5, 5), canvas.get(50, 50), canvas.get(25, 25)]
  game.scene.floor.draw((g) => g.rect(5, 5, 10, 10, '#ffffff'))
  out.later = (await game.picture(game.scene.floor)).get(5, 5)
  game.scene.live.setPixel(0, 0, '#123456')
  game.wake()
  await new Promise((r) => setTimeout(r, 300))
  const next = await game.picture()
  out.changed = next.get(50, 330)
  out.stays = next.get(105, 285)
  return out
}, shot.toString('base64'))
const same = (a, b, off = 2) => a.every((v, i) => Math.abs(v - b[i]) <= off)
const all = (message, list) => check(list.every(([name, to]) => same(seen[name], to)), `${message} (${list.filter(([n, to]) => !same(seen[n], to)).map(([n]) => `${n}: ${seen[n]}`).join('; ') || 'exact'})`)
const back = [32, 32, 32], yellow = [255, 255, 0]
all('colors multiply, screen, add and shade', [['multiply', [128, 64, 0]], ['screen', [255, 192, 128]], ['add', [192, 160, 128]], ['shade', [64, 64, 64]], ['beside', [128, 128, 128]]])
all('masks show what is inside, or outside', [['inside', yellow], ['cut', back], ['hole', back], ['around', yellow], ['half', [144, 144, 144]]])
all('one mask in another shows what both do', [['both', yellow], ['one', back], ['other', back]])
all('polygons and bent pictures are masked too', [['piece', [0, 255, 255]], ['bent', [255, 0, 0]], ['gone', back]])
all('places count from places', [['turned', [255, 0, 0]], ['turnedPicture', [0, 0, 255]], ['turnedCorner', [0, 255, 0]]])
all('lines and shaders', [['line', [128, 255, 128]], ['border', [255, 0, 0]], ['clear', back]])
all('curves are round, and have a border around them', [['curve', [0, 255, 0]], ['curveBorder', [255, 0, 0]], ['curveOut', back], ['tall', yellow], ['narrow', back]])
all('a canvas keeps paint, and can lose it', [['paint', [255, 128, 0]], ['ground', [0, 64, 128]], ['through', [0, 255, 0]], ['empty', back]])
all('a Drawing is between the others', [['drawn', [0, 255, 0]], ['front', [0, 0, 255]], ['back', [255, 0, 0]]])
all('a bent picture has all four of its pixels', [['a', [255, 0, 0]], ['b', [0, 255, 0]], ['c', [0, 0, 255]], ['d', [255, 255, 255]]])
check(seen.corner[0] < 8 && seen.far[0] > 240 && seen.far[1] > 240, `colors go over from corner to corner (${seen.corner} to ${seen.far})`)
check(same(seen.live, [255, 0, 255]), 'a picture can be made of pixels')
check(seen.off <= 1 && seen.file.join() === '700,400', `a screenshot is what is on screen, also as a file (${seen.off} off)`)
check(seen.canvas.join() === [100, 100, 0xff804000, 0, 0xff0080ff].join(), `a canvas can be read (${seen.canvas.map((n) => n.toString(16))})`)
check(seen.later === 0xffffffff && seen.stays === 0xffffffff, 'what is drawn later goes on top, and stays')
check(seen.changed === 0xff563412, 'a pixel that changes later is on screen')
await browser.close()
server.close?.()
process.exit(failed ? 1 : 0)

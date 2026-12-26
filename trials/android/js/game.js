const say = (...a) => console.log(...a)
say('Bun', Bun.version, process.platform, process.arch, 'main', Bun.main)
const t0 = performance.now(); let s = 0; for (let i = 0; i < 1e7; i++) s = (s + i * 7) | 0
say('10 million additions in', Math.round(performance.now() - t0), 'ms', s)
say('eval', new Function('a', 'return a * 2')(21), 'file', await Bun.file(Bun.main).text().then((t) => t.length))
const w = new Worker(URL.createObjectURL(new Blob(['postMessage("a thread of its own")'])))
w.onmessage = (e) => { say('worker:', e.data); w.terminate() }
try {
  const wasm = await WebAssembly.instantiate(new Uint8Array([0,97,115,109,1,0,0,0,1,7,1,96,2,127,127,1,127,3,2,1,0,7,7,1,3,97,100,100,0,0,10,9,1,7,0,32,0,32,1,106,11]))
  say('wasm', wasm.instance.exports.add(2, 3))
} catch (e) { say('wasm', e.message) }
const m = { exports: {} }
process.dlopen(m, process.env.TINY)
say('window:', m.exports.open())
let n = 0, last = performance.now(), x = 200, y = 300, vx = 7, vy = 9, skipped = 0, trash = []
function frame() {
  x += vx; y += vy
  // Something for the garbage collector.
  trash = Array.from({ length: 2000 }, (_, i) => ({ i, s: 'x' + i }))
  const t = performance.now() / 1000, size = 160
  const boxes = [0.05, 0.08, 0.2 + Math.sin(t) * 0.1]
  for (let i = 0; i < 8; i++) boxes.push(80 + i * 120, 900 + Math.sin(t * 2 + i) * 200, 90, 90, 1, 0.3 + i * 0.08, 0.2)
  boxes.push(x, y, size, size, 1, 0.84, 0.04)
  if (globalThis.at) boxes.push(at[0] - 60, at[1] - 60, 120, 120, 0.3, 1, 0.6)
  const [w, h, tx, ty, touches, shown] = m.exports.draw(new Float32Array(boxes))
  if (touches > 0) globalThis.at = [tx, ty]
  if (touches < 0) process.exit(0)
  if (!shown) skipped++
  if (x < 0 || x + size > w) vx = -vx; if (y < 0 || y + size > h) vy = -vy
  if (++n % 60 === 0) { const now = performance.now(); say(`frame ${n}: ${(60000 / (now - last)).toFixed(1)} per second, ${w}x${h}, touches ${touches}, skipped ${skipped}, ${Math.round(process.memoryUsage().rss / 1048576)} MB`); last = now }
  setTimeout(frame, shown ? 0 : 50)
}
frame()

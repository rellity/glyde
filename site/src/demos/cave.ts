import { background, column, files, noise, type Pen, Scene, signal, text } from 'glyde'

const W = 76, H = 44
/** On another thread. It gets a number, and gives a list back. */
const dig = background((seed: number) => {
  let rock = Uint8Array.from({ length: W * H }, (_, i) => (noise((i % W) / 5 + seed * 40, Math.floor(i / W) / 5) > 0.5 ? 1 : 0))
  // Smooths it far more often than it needs, to take a while.
  for (let turn = 0; turn < 600; turn++) rock = rock.map((_, i) => {
    const x = i % W, y = Math.floor(i / W)
    let near = 0
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const c = x + dx, r = y + dy
      near += c < 0 || r < 0 || c >= W || r >= H ? 1 : rock[r * W + c]
    }
    return near > 4 ? 1 : 0
  })
  return rock
})

export class Cave extends Scene {
  private rock: Uint8Array | null = null
  private words = signal('Looking for your cave …')
  private busy = true
  private time = 0

  enter() { void this.start() }
  private async start() {
    this.rock = await files.bytes('docs/cave.bin')
    this.busy = false
    if (this.rock?.length === W * H) this.words.value = 'Your cave from last time. Click for another.'
    else await this.next()
  }
  private async next() {
    if (this.busy) return
    this.busy = true
    this.words.value = 'Digging …'
    this.rock = await dig(Math.floor(Math.random() * 1000))
    await files.write('docs/cave.bin', this.rock)
    this.busy = false
    this.words.value = 'Kept. It is still here after a reload.'
  }
  pointerDown() { void this.next() }

  step(dt: number) { this.time += dt }
  draw(g: Pen) {
    const rock = this.rock
    if (rock) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (rock[y * W + x]) g.rect((x - W / 2) * 5, (y - H / 2) * 5, 5, 5, '#7d90ff')
    // It never stops, whatever the other thread does.
    if (this.busy) g.circle(Math.cos(this.time * 5) * 24, Math.sin(this.time * 5) * 24, 6, '#ffd60a')
  }
  ui() { return column({ place: 'bottom', padding: 12, color: '#fff' }, [text(this.words)]) }
}

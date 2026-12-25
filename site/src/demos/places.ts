import { Channel, crush, echo, muffle, room, Scene, synth, thin, type Pen, type Pointer, type Voice } from 'glyde'

/** The same sounds in four places. */
const places = [
  { name: 'Outside', color: '#7d90ff', through: new Channel() },
  { name: 'Cave', color: '#ffd60a', through: new Channel({ effects: [echo({ seconds: 0.28 }), room({ seconds: 2.5, mix: 0.5 })] }) },
  { name: 'Under water', color: '#5ad17a', through: new Channel({ effects: [muffle(350), room({ mix: 0.2 })] }) },
  { name: 'Telephone', color: '#ff7a59', through: new Channel({ effects: [thin(900), crush(4)] }) },
] as const

const drip = synth(0.25, (t) => Math.sin(t * 5000 * Math.exp(-t * 9)) * Math.exp(-t * 18) * 0.5)

export class Places extends Scene {
  background = '#1428b8' as const
  assets = [drip]
  hum = { x: 0, on: false, phase: 0, loud: 0 }
  at = 0
  time = 0

  voice: Voice | null = null
  // Made while it plays, so it follows the pointer.
  motor = synth(Infinity, (_, dt) => {
    const { hum } = this
    hum.phase = (hum.phase + dt * (170 + hum.x)) % 1
    hum.loud += ((hum.on ? 0.2 : 0) - hum.loud) * dt * 30
    return (hum.phase * 2 - 1) * hum.loud
  })

  override pointerDown(p: Pointer) { this.hum.on = true; this.pointerMove(p) }
  override pointerUp() { this.hum.on = false }
  override pointerMove(p: Pointer) {
    const at = Math.max(0, Math.min(3, Math.floor((p.y + 140) / 70)))
    if (this.hum.on && (at !== this.at || !this.voice || this.voice.done)) {
      this.voice?.stop(0.05)
      this.voice = this.audio.play(this.motor, { through: places[at].through })
    }
    this.at = at
    this.hum.x = Math.max(-150, Math.min(150, p.x))
  }
  override step(dt: number) {
    if (Math.floor(this.time) !== Math.floor((this.time += dt))) this.audio.play(drip, { through: places[this.at].through })
  }
  override draw(g: Pen) {
    places.forEach(({ name, color }, i) => {
      const on = i === this.at, y = i * 70 - 105
      g.rect(0, y, 340, 60, on ? color : '#ffffff20', { radius: 10 })
      g.text(name, 0, y, { size: 18, color: on ? '#1d2737' : '#ffffff' })
    })
    if (this.hum.on) g.circle(this.hum.x, this.at * 70 - 105, 12, '#ffffff')
  }
}

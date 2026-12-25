import { Circle, hash, Polygon, type Scene } from 'glyde'

export type Hex = `#${string}`
export const INK: Hex = '#2b2338', PAPER: Hex = '#fdf3e0', RED: Hex = '#dc4b3e', GOLD: Hex = '#ffc648', DIM: Hex = '#7b6f86'

/** The colors of a road: sky, sun, three rows of mountains, ground and what grows on it. */
export interface Mood { sky: [Hex, Hex]; sun: Hex; ridges: [Hex, Hex, Hex]; ground: [Hex, Hex]; top: Hex; leaf: [Hex, Hex]; trunk: Hex; stone: Hex }
export const MOODS = {
  morning: { sky: ['#7cc4d8', '#ffe9c2'], sun: '#fff6dc', ridges: ['#a9cfd0', '#84b8ad', '#5f9d86'], ground: ['#8a5a3c', '#4d3130'], top: '#7fb651', leaf: ['#4f9a55', '#3c8050'], trunk: '#6b4632', stone: '#a07050' },
  noon: { sky: ['#4fa8c9', '#d8f0e2'], sun: '#ffffff', ridges: ['#9ed0d4', '#6fb3b4', '#4a938f'], ground: ['#77604a', '#3b3540'], top: '#a3bf4f', leaf: ['#2f8a6b', '#26735f'], trunk: '#5a4136', stone: '#93806a' },
  dust: { sky: ['#e8a15a', '#ffe3ae'], sun: '#fff3cf', ridges: ['#eeb877', '#d9935a', '#b9704a'], ground: ['#a85f3c', '#5a2f34'], top: '#d98c4f', leaf: ['#8c8a45', '#74743c'], trunk: '#6b4030', stone: '#c47a4f' },
  ice: { sky: ['#6f8fd0', '#e8e4f6'], sun: '#ffffff', ridges: ['#b9c5e8', '#93a5d6', '#7187c0'], ground: ['#7a8bb8', '#3a4170'], top: '#f4f8ff', leaf: ['#4f7a9c', '#41668c'], trunk: '#4a4060', stone: '#94a5cf' },
  sunset: { sky: ['#4a3a78', '#ff9a6b'], sun: '#ffd98a', ridges: ['#b8628a', '#8a4a80', '#5f3a70'], ground: ['#5a3a5c', '#2a1f3a'], top: '#c9705f', leaf: ['#4a3a68', '#3d305a'], trunk: '#33264a', stone: '#6f4a6c' },
} satisfies Record<string, Mood>

/** After what way a row of mountains repeats. */
const LONG = 2400

/** Sky, sun and mountains, on the overlay of a scene. */
export class Far {
  /** `follow` is how far they move with the camera. */
  private rows: { ridge: Polygon; follow: number; low: number }[]
  private sky: Polygon
  private sun: Circle
  private size = ''
  constructor(private scene: Scene, private mood: Mood) {
    const { overlay } = scene
    this.sky = overlay.add(new Polygon([-10, -10, 10, -10], mood.sky[0], { to: mood.sky[1], deep: 20, z: -100 }))
    this.sun = overlay.add(new Circle(46, mood.sun, { z: -99 }))
    this.sun.add(new Circle(90, `${mood.sun}30`))
    this.sun.add(new Circle(150, `${mood.sun}20`))
    this.rows = mood.ridges.map((fill, i) => {
      const points: number[] = []
      const high = [150, 90, 50][i], sharp = [0.75, 0.5, 0.25][i]
      for (let x = 0; x <= LONG * 3; x += 20) {
        // Only waves that fit into its length, so that it can start again anywhere.
        const wave = (n: number, k: number) => Math.sin((x / LONG * n + hash(i, k)) * Math.PI * 2)
        const peak = (n: number, k: number) => 1 - Math.abs(wave(n, k)) * 2
        points.push(x, -high * (wave(3, 1) * 0.35 + wave(7, 2) * 0.25 * (1 - sharp) + peak(4 + i, 3) * 0.4 * sharp + peak(11 + i, 4) * 0.2 * sharp + wave(17, 5) * 0.06))
      }
      const ridge = overlay.add(new Polygon(points, fill, { to: i < 2 ? mood.ridges[i + 1] : mood.ridges[2], deep: 420, z: -98 + i }))
      return { ridge, follow: [0.05, 0.12, 0.24][i], low: [-50, 0, 60][i] }
    })
  }
  /** In every step, before it is drawn. */
  step() {
    const { camera } = this.scene
    const w = camera.width / camera.zoom / 2 + 4, h = camera.height / camera.zoom / 2 + 4
    const size = `${w},${h}`
    if (size !== this.size) {
      this.size = size
      this.sky.points = [-w, -h, w, -h]
      this.sky.deep = h * 2
      Object.assign(this.sun, { x: w * 0.45, y: -h * 0.42 })
    }
    for (const { ridge, follow, low } of this.rows) {
      ridge.x = -w - (((camera.x * follow) % LONG) + LONG) % LONG
      ridge.y = h * 0.05 + low - Math.max(-120, Math.min(120, camera.y * follow * 0.5))
    }
  }
}

/** A fir, or a round tree. Its foot is at x and y. */
export function tree(scene: Scene, x: number, y: number, seed: number, mood: Mood, z = -5): void {
  const scale = 0.8 + hash(seed, 1) * 0.7, dark = mood.leaf[seed % 2]
  const trunk = scene.add(new Polygon([-5, 0, -3, -40, 3, -40, 5, 0], mood.trunk, { x, y: y + 4, scale, z }))
  if (hash(seed, 2) < 0.65) for (const [w, low, high] of [[34, -22, -70], [27, -52, -98], [19, -82, -124]]) trunk.add(new Polygon([-w, low, 0, high, w, low, 0, low + 5], dark))
  else for (const [dx, dy, r] of [[-14, -52, 20], [15, -56, 19], [0, -74, 25]]) trunk.add(new Circle(r, dark, { x: dx, y: dy }))
}

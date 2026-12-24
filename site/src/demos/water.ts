import { mix, rect, Scene, shader, smoothstep, Transform } from 'glyde'

// This runs on the GPU, once for every pixel of the shape.
const waves = shader(({ x, y, time, color }) => {
  const far = Math.hypot(x - 0.5, y - 0.5) * 2
  const ripple = Math.sin(far * 22 - time * 4) * Math.exp(-far * 1.6)
  return mix('#1429b8', color, smoothstep(-0.2, 0.9, ripple))
})

export class Water extends Scene {
  enter() {
    const look = { shader: waves, radius: 40, border: '#fff', borderWidth: 3 } as const
    this.world.spawn(Transform, rect(250, 250, '#ffd60a', look))
  }
  // A scene with a step is drawn all the time, so the water moves.
  step() {}
}

import { circle, rect, Scene, Transform, type Pointer } from 'glyde'

export class Move extends Scene {
  // Names for keys, sticks and buttons.
  actions = {
    left: ['ArrowLeft', 'KeyA', 'StickLeft', 'PadLeft'], right: ['ArrowRight', 'KeyD', 'StickRight', 'PadRight'],
    up: ['ArrowUp', 'KeyW', 'StickUp', 'PadUp'], down: ['ArrowDown', 'KeyS', 'StickDown', 'PadDown'],
  }
  private player = this.world.spawn(Transform, rect(34, 34, '#ffd60a', { radius: 8, z: 1 }))
  private target = this.world.spawn(Transform, circle(7, '#ffffff00', { border: '#fff', borderWidth: 2 }))
  private walking = false

  step(dt: number) {
    const me = this.player.get(Transform)
    const goal = this.target.get(Transform)
    let x = this.input.axis('left', 'right')
    let y = this.input.axis('up', 'down')
    if (x || y) this.walking = false
    else if (this.walking) {
      const far = Math.hypot(goal.x - me.x, goal.y - me.y)
      if (far < 3) this.walking = false
      else { x = (goal.x - me.x) / far; y = (goal.y - me.y) / far }
    }
    me.x = Math.max(-180, Math.min(180, me.x + x * 220 * dt))
    me.y = Math.max(-130, Math.min(130, me.y + y * 220 * dt))
    me.rotation += (x * 0.25 - me.rotation) * 10 * dt
  }

  // Pointers arrive in world coordinates.
  pointerDown(p: Pointer) {
    Object.assign(this.target.get(Transform), { x: p.x, y: p.y })
    this.walking = true
  }
}

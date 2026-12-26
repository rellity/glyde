import { Circle, Rect, Scene, type Pointer } from 'glyde'

export class Move extends Scene {
  // Names for keys, sticks and buttons.
  actions = {
    left: ['ArrowLeft', 'KeyA', 'StickLeft', 'PadLeft'], right: ['ArrowRight', 'KeyD', 'StickRight', 'PadRight'],
    up: ['ArrowUp', 'KeyW', 'StickUp', 'PadUp'], down: ['ArrowDown', 'KeyS', 'StickDown', 'PadDown'],
  }
  private target = this.add(new Circle(7, '#ffffff00', { border: '#fff', borderWidth: 2 }))
  private player = this.add(new Rect(34, 34, '#ffd60a', { radius: 8 }))
  private walking = false

  step(dt: number) {
    const { player, target } = this
    let x = this.input.axis('left', 'right')
    let y = this.input.axis('up', 'down')
    if (x || y) this.walking = false
    else if (this.walking) {
      const far = Math.hypot(target.x - player.x, target.y - player.y)
      if (far < 3) this.walking = false
      else { x = (target.x - player.x) / far; y = (target.y - player.y) / far }
    }
    player.x = Math.max(-180, Math.min(180, player.x + x * 220 * dt))
    player.y = Math.max(-130, Math.min(130, player.y + y * 220 * dt))
    player.rotation += (x * 0.25 - player.rotation) * 10 * dt
  }

  // Pointers arrive in world coordinates.
  pointerDown(p: Pointer) {
    this.target.x = p.x
    this.target.y = p.y
    this.walking = true
  }
}

import { Circle, column, type Guest, join, Label, live, type Pointer, type Room, Scene, text } from 'glyde'

type Spot = { x: number; y: number }

export class Meet extends Scene {
  background = '#1428b8' as const
  private rooms: Room<string, Spot>[] = []
  private dots = new Map<Guest<Spot>, Circle>()
  private me = this.add(new Circle(12, '#ffd60a', { z: 1 }))
  private target: Spot = { x: 0, y: 0 }
  private time = 0

  enter() { void this.meet() }
  private async meet() {
    // `local:` is only in this browser. A real game has the address of its server here.
    const options = { signal: this.untilExit }
    const mine = await join<string, Spot>('local:glyde-docs', { ...options, name: 'Another tab' })
    this.rooms = [mine, await join<string, Spot>('local:glyde-docs', { ...options, name: 'Robot' })]
  }
  pointerMove(p: Pointer) { this.target = p }
  pointerDown(p: Pointer) { this.target = p }

  step(dt: number) {
    this.time += dt
    const { me, target } = this, [mine, robot] = this.rooms
    me.x += (target.x - me.x) * dt * 6
    me.y += (target.y - me.y) * dt * 6
    mine?.share({ x: me.x, y: me.y })
    robot?.share({ x: Math.cos(this.time) * 110, y: Math.sin(this.time * 2) * 60 })

    for (const guest of mine?.others ?? []) {
      const { shared } = guest
      if (!shared) continue
      let dot = this.dots.get(guest)
      if (!dot) {
        this.dots.set(guest, (dot = this.add(new Circle(12, '#7d90ff'))))
        dot.add(new Label(guest.name, { y: -26, size: 13 }))
      }
      dot.x = shared.x
      dot.y = shared.y
    }
    for (const [guest, dot] of this.dots) if (!mine?.others.includes(guest)) { dot.remove(); this.dots.delete(guest) }
  }
  ui() {
    const others = live(() => this.rooms[0]?.others.length ?? 0)
    return column({ place: 'bottom', padding: 12, color: '#fff' }, [text(() => `You and ${others.value} more`)])
  }
}

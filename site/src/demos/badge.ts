import { animate, Animated, button, column, Font, Scene, Sheet, signal, slice, Sprite, text, Transform } from 'glyde'
import face from '../../../tests/assets/src/face.aseprite'
import jerseyTtf from '../../../tests/assets/src/jersey.ttf'
import panelPng from '../../../tests/assets/src/panel.png'

const jersey = new Font(jerseyTtf)
const panel = new Sheet(panelPng)

export class Badge extends Scene {
  assets = [jersey, panel, face.sheet]
  systems = [animate]
  private wide = signal(false)

  enter() {
    this.world.spawn(
      Transform.with({ y: -90, scale: 8 }),
      Sprite.with({ sheet: face.sheet }),
      // A tag of the drawing. Its frames keep the times they have there.
      Animated.with({ clip: face.clips.blink }),
    )
  }

  ui() {
    const { wide } = this
    return column({ width: '100%', height: '100%', align: 'center', justify: 'center', padding: [160, 16, 0, 16] },
      button(
        () => ({ fill: slice(panel, 4, { scale: 3 }), font: jersey, color: '#fff', padding: wide.value ? [30, 50] : [14, 22], hover: { color: '#ffd60a' } }),
        () => { wide.value = !wide.value },
        text(() => (wide.value ? 'The corners stay' : 'Make me larger'), { size: 28 }),
      ))
  }
}

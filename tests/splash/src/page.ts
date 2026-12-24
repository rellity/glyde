import { box, column, gradient, image, row, text } from 'glyde'
import { type Intro, sheet } from './intro'

/** The interface of the splash in browsers. */
export function page(scene: Intro) {
  return box({ width: '100%', height: '100%', direction: 'stack', padding: 16 }, [
    column({ place: 'top-left', fill: '#ffffff', radius: 10, padding: [8, 14], gap: 4, border: { width: 2, color: '#ff7a45' } }, [
      text('A splash', { size: 18, weight: 700 }), text(scene.said, { size: 13, color: '#556' }),
    ]),
    row({ place: 'bottom', width: 'grow', maxWidth: 420, gap: 10, align: 'center', justify: 'between', fill: gradient(0, '#2a3a5c', '#4a7dff'), radius: 8, padding: 10, color: '#fff' }, [
      image(sheet, { width: 32, height: 32 }), text('This one is longer than the space there is for it on a phone, so it wraps', { width: 'grow', size: 13 }), text('v1', { size: 13 }),
    ]),
  ])
}

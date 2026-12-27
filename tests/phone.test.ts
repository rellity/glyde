import { expect, test } from 'bun:test'
import { Meter } from '../packages/glyde/src/meter'
import { layout } from '../packages/glyde/src/ui/layout'
import { Box, box, column, Layer } from '../packages/glyde/src/ui/node'

test('the interface and its dialogs stay out of the hole for the camera', () => {
  const page = box({ width: 'grow', height: 'grow' }), inner = box({ width: 'grow', height: 'grow' }), dialog = new Layer(null, inner)
  const root = new Box(null, [column({ width: 'grow', height: 'grow', padding: 10 }, page), dialog])
  layout(root, 400, 800, [40, 0, 20, 5])
  expect([root.size, dialog.size]).toEqual([[400, 800], [400, 800]])
  expect([page.pos, page.size]).toEqual([[5 + 10, 40 + 10], [400 - 5 - 20, 800 - 60 - 20]])
  expect([inner.pos, inner.size]).toEqual([[5, 40], [395, 740]])
  // And has everything where there is none.
  layout(root, 400, 800)
  expect(inner.size).toEqual([400, 800])
})

test('the meter counts frames, and tells the slowest', () => {
  const m = new Meter()
  let now = 100
  for (let i = 0; i < 80; i++) { m.frame(now); m.worked(4); now += i === 40 ? 50 : 10 }
  expect(m.lines).toEqual(['92 fps', 'slowest 50 ms', 'game 4.0 ms'])
})

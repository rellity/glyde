/** What a font says about itself: its family, how heavy it is, and if it leans. A file can hold several of them. */
export interface Face { family: string; /** The larger family, if this is only its bold or its light one. */ group: string; weight: number; italic: boolean }

/** `read` gives a part of the file, so that not all of it has to be loaded. */
export function facesOf(read: (at: number, length: number) => Uint8Array): Face[] {
  const view = (at: number, length: number) => { const b = read(at, length); return new DataView(b.buffer, b.byteOffset, b.byteLength) }
  const head = view(0, 12)
  if (head.byteLength < 12) return []
  if (head.getUint32(0) !== 0x74746366 /* ttcf: several fonts */) return [faceAt(view, 0)].filter((f) => f !== null)
  const count = Math.min(head.getUint32(8), 64), places = view(12, count * 4)
  return Array.from({ length: count }, (_, i) => faceAt(view, places.getUint32(i * 4))).filter((f) => f !== null)
}

function faceAt(view: (at: number, length: number) => DataView, start: number): Face | null {
  const head = view(start, 12), kind = head.getUint32(0)
  if (kind !== 0x00010000 && kind !== 0x4f54544f /* OTTO */ && kind !== 0x74727565 /* true */) return null
  const count = head.getUint16(4), list = view(start + 12, count * 16), tables = new Map<number, [at: number, length: number]>()
  for (let i = 0; i < count; i++) tables.set(list.getUint32(i * 16), [list.getUint32(i * 16 + 8), list.getUint32(i * 16 + 12)])
  const names = tables.get(0x6e616d65 /* name */), os2 = tables.get(0x4f532f32 /* OS/2 */)
  if (!names) return null
  const v = view(...names), texts = v.getUint16(4)
  const found = new Map<number, string>()
  for (let i = 0; i < v.getUint16(2); i++) {
    const at = 6 + i * 12, id = v.getUint16(at + 6)
    // 1 is the family and 16 the larger one, both written for Windows. English if there are several.
    if (v.getUint16(at) !== 3 || (id !== 1 && id !== 16) || (found.has(id) && v.getUint16(at + 4) !== 0x409)) continue
    const from = texts + v.getUint16(at + 10), length = v.getUint16(at + 8)
    let text = ''
    for (let j = 0; j < length; j += 2) text += String.fromCharCode(v.getUint16(from + j))
    found.set(id, text)
  }
  const family = found.get(1)
  if (!family) return null
  const o = os2 && view(os2[0], 64)
  return { family, group: found.get(16) ?? family, weight: o ? o.getUint16(4) : 400, italic: o !== undefined && (o.getUint16(62) & 1) === 1 }
}

export function fontInfo(bytes: Uint8Array): Face {
  let face: Face | undefined
  try { [face] = facesOf((at, length) => bytes.subarray(at, at + length)) } catch { /* It ends too early. */ }
  if (!face) throw new Error('Not a font. Use a .ttf or .otf file.')
  return face
}

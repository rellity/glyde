/** What Windows calls a font, from its file: the family, how heavy it is, and if it leans. */
export function fontInfo(bytes: Uint8Array): { family: string; weight: number; italic: boolean } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const kind = bytes.length > 12 ? v.getUint32(0) : 0
  if (kind !== 0x00010000 && kind !== 0x4f54544f /* OTTO */ && kind !== 0x74727565 /* true */) throw new Error('Not a font. Use a .ttf or .otf file.')
  const tables = new Map<string, number>()
  for (let i = 0; i < v.getUint16(4); i++) tables.set(String.fromCharCode(...bytes.subarray(12 + i * 16, 16 + i * 16)), v.getUint32(12 + i * 16 + 8))
  const names = tables.get('name'), os2 = tables.get('OS/2')
  let family = ''
  if (names !== undefined) {
    const texts = names + v.getUint16(names + 4)
    for (let i = 0; i < v.getUint16(names + 2); i++) {
      const at = names + 6 + i * 12
      // Name 1 is the family, written for Windows. English if there are several.
      if (v.getUint16(at) !== 3 || v.getUint16(at + 6) !== 1 || (family && v.getUint16(at + 4) !== 0x409)) continue
      const from = texts + v.getUint16(at + 10), length = v.getUint16(at + 8)
      family = ''
      for (let j = 0; j < length; j += 2) family += String.fromCharCode(v.getUint16(from + j))
    }
  }
  if (!family) throw new Error('This font has no name for Windows.')
  return { family, weight: os2 === undefined ? 400 : v.getUint16(os2 + 4), italic: os2 !== undefined && (v.getUint16(os2 + 62) & 1) === 1 }
}

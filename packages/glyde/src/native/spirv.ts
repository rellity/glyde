// Cuts one program out of a file of SPIR-V. naga puts all programs of a shader into one file, and drivers of phones refuse that: those of
// Qualcomm want a single one. It also leaves less for the driver to read.

const MAGIC = 0x07230203, HEADER = 5
/** Numbers from the specification of SPIR-V. */
const Op = {
  entry: 15, mode: 16, capability: 17, typeImage: 25, typeSampledImage: 27, typePointer: 32, function: 54, functionEnd: 56, call: 57,
  variable: 59, load: 61, store: 62, copyMemory: 63, accessChain: 65, inBoundsAccessChain: 66, decorate: 71, memberDecorate: 72, image: 100,
} as const
/** The number of a storage class: things that a program is given from outside, such as textures. */
const UNIFORM_CONSTANT = 0
const IMAGE_QUERY = 50

/** The name starts at a word, four letters in each, and ends with a zero. */
function nameAt(words: Uint32Array, at: number): { name: string; next: number } {
  let name = ''
  for (;; at++) for (let shift = 0; shift < 32; shift += 8) {
    const letter = (words[at] >>> shift) & 0xff
    if (!letter) return { name, next: at + 1 }
    name += String.fromCharCode(letter)
  }
}

/** Where a word of an instruction names a variable. Anywhere else the same number is only a number. */
function variablesOf(op: number, words: Uint32Array, at: number, end: number): Uint32Array | number[] {
  if (op === Op.load || op === Op.accessChain || op === Op.inBoundsAccessChain) return [words[at + 3]]
  if (op === Op.store) return [words[at + 1]]
  if (op === Op.copyMemory) return [words[at + 1], words[at + 2]]
  return op === Op.call ? words.subarray(at + 4, end) : []
}

/** `entry` alone, with all it needs. SDL binds every texture together with a sampler, so the textures are declared like that, too. */
export function oneProgram(file: Uint8Array, entry: string): Uint8Array {
  const words = new Uint32Array(file.slice().buffer)
  if (words[0] !== MAGIC) throw new Error('This is not SPIR-V')
  let bound = words[3]
  const definitions = new Map<number, number>(), variables = new Set<number>(), functions = new Map<number, [number, number]>()
  let main = 0, given: number[] = [], body = words.length, inside = 0
  for (let at = HEADER; at < words.length; at += words[at] >>> 16) {
    const op = words[at] & 0xffff
    if (op === Op.entry) {
      const { name, next } = nameAt(words, at + 3)
      if (name === entry) { main = words[at + 2]; given = [...words.subarray(next, at + (words[at] >>> 16))] }
    } else if (op === Op.function) {
      body = Math.min(body, at)
      inside = words[at + 2]
      functions.set(inside, [at, at])
    } else if (op === Op.functionEnd) functions.get(inside)![1] = at + 1
    else if (body === words.length) {
      if (op === Op.variable) variables.add(words[at + 2])
      // Types have their own number first, constants have their type before it.
      if (op >= 19 && op <= 39) definitions.set(words[at + 1], at)
      else if ((op >= 41 && op <= 52) || op === Op.variable) definitions.set(words[at + 2], at)
    }
  }
  if (!main) throw new Error(`The shader has no program ${entry}`)

  const live = new Set<number>(), needed = new Set<number>()
  const keep = (id: number) => {
    if (live.has(id)) return
    live.add(id)
    const at = definitions.get(id)
    if (at !== undefined) for (let i = at + 1; i < at + (words[at] >>> 16); i++) if (!variables.has(words[i])) keep(words[i])
  }
  const visit = (id: number) => {
    if (needed.has(id)) return
    needed.add(id)
    const [from, to] = functions.get(id)!
    for (let at = from; at < to; at += words[at] >>> 16) {
      const op = words[at] & 0xffff, end = at + (words[at] >>> 16)
      for (let i = at + 1; i < end; i++) if (!variables.has(words[i])) keep(words[i])
      for (const v of variablesOf(op, words, at, end)) if (variables.has(v)) keep(v)
      if (op === Op.call) visit(words[at + 3])
    }
  }
  given.forEach(keep)
  visit(main)

  const out: number[] = [...words.subarray(0, HEADER)]
  const put = (op: number, ...rest: number[]) => { out.push(((rest.length + 1) << 16) | op, ...rest) }
  const copy = (from: number, to: number) => { for (let i = from; i < to; i++) out.push(words[i]) }
  const asks = [...needed].some((id) => {
    const [from, to] = functions.get(id)!
    for (let at = from; at < to; at += words[at] >>> 16) if ((words[at] & 0xffff) >= 103 && (words[at] & 0xffff) <= 107) return true
    return false
  })
  /** By image type: the same with a sampler, and a pointer to it. */
  const withSampler = new Map<number, { type: number; pointer: number }>(), textures = new Map<number, number>()
  for (let at = HEADER; at < body; at += words[at] >>> 16) {
    const op = words[at] & 0xffff, end = at + (words[at] >>> 16)
    if (op === Op.capability) { if (words[at + 1] !== IMAGE_QUERY || asks) copy(at, end) }
    else if (op === Op.entry || op === Op.mode) { if (words[at + (op === Op.entry ? 2 : 1)] === main) copy(at, end) }
    else if (op === 5 || op === 6) continue // names, only for people
    else if (op === Op.decorate || op === Op.memberDecorate) { if (live.has(words[at + 1])) copy(at, end) }
    else if (op === Op.variable) {
      if (!live.has(words[at + 2])) continue
      const pointer = definitions.get(words[at + 1])!, both = withSampler.get(words[pointer + 3])
      if (words[at + 3] === UNIFORM_CONSTANT && both) { textures.set(words[at + 2], both.type); put(Op.variable, both.pointer, words[at + 2], UNIFORM_CONSTANT) }
      else copy(at, end)
    } else if (op >= 19 && op <= 52) {
      const id = words[at + (op <= 39 ? 1 : 2)]
      if (!live.has(id)) continue
      copy(at, end)
      if (op === Op.typeImage) {
        const both = { type: bound++, pointer: bound++ }
        withSampler.set(id, both)
        put(Op.typeSampledImage, both.type, id)
        put(Op.typePointer, both.pointer, UNIFORM_CONSTANT, both.type)
      }
    } else copy(at, end)
  }
  for (const [id, [from, to]] of functions) {
    if (!needed.has(id)) continue
    for (let at = from; at < to; at += words[at] >>> 16) {
      const type = (words[at] & 0xffff) === Op.load ? textures.get(words[at + 3]) : undefined
      if (type === undefined) { copy(at, at + (words[at] >>> 16)); continue }
      const both = bound++
      put(Op.load, type, both, words[at + 3])
      put(Op.image, words[at + 1], words[at + 2], both)
    }
  }
  out[3] = bound
  return new Uint8Array(new Uint32Array(out).buffer)
}

// The one thing that Direct3D 12 needs and SDL does not do: Microsoft's compiler for shaders, which is part of Windows.

import { ascii, Com, fromSlot, i32, library, P, ptr, toArrayBuffer, u32, u64, type Pointer } from './ffi'

let compiler: { D3DCompile(...args: any[]): number } | null = null

export function compileDxbc(code: string, entry: string, target: string): Uint8Array {
  compiler ??= library('d3dcompiler_47.dll', { D3DCompile: [[P, u64, P, P, P, P, P, u32, u32, P, P], i32] })
  const out = new BigUint64Array(2), source = ascii(code)
  const result = compiler.D3DCompile(source, source.length - 1, null, null, null, ascii(entry), ascii(target), 1 << 15 /* best */, 0, ptr(out), ptr(out, 8))
  if (result < 0) throw new Error(`[glyde] Shader error: ${out[1] ? new TextDecoder().decode(bytesOf(fromSlot(out, 1))) : `0x${(result >>> 0).toString(16)}`}`)
  const made = fromSlot(out), bytes = bytesOf(made)
  made.release()
  return bytes
}
const bytesOf = (blob: Com): Uint8Array => new Uint8Array(toArrayBuffer(blob.call(3, [], P) as Pointer, 0, Number(blob.call(4, [], u64)))).slice()

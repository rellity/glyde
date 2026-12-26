// Calling Windows: plain functions from DLLs, and COM objects such as Direct3D.

import { CFunction, dlopen, FFIType, ptr, read, toArrayBuffer, type Pointer } from 'bun:ffi'

export type { Pointer }
export { ptr, read, toArrayBuffer }
export const { i32, u32, i64_fast: i64, u64_fast: u64, ptr: P, void: VOID } = FFIType
type Type = FFIType
type Arg = number | bigint | boolean | Pointer | NodeJS.TypedArray | DataView | null

/** Functions of a DLL: `{ name: [arguments, result] }`. */
export function library<const T extends Record<string, readonly [readonly Type[], Type]>>(file: string, functions: T) {
  const table = Object.fromEntries(Object.entries(functions).map(([k, [args, returns]]) => [k, { args: [...args], returns }]))
  return dlopen(file, table).symbols as unknown as { [K in keyof T]: (...args: Arg[]) => any }
}

/** UTF-16 with a zero at the end, as Windows wants its text. */
export const wide = (text: string): Uint16Array => {
  const out = new Uint16Array(text.length + 1)
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i)
  return out
}
export const ascii = (text: string): Uint8Array => new TextEncoder().encode(text + '\0')

const calls = new Map<string, (...args: any[]) => any>()

/** A COM object: a pointer to a table of functions, which are called by their place in it. */
export class Com {
  constructor(readonly ptr: Pointer) {}

  call(slot: number, types: readonly Type[], returns: Type, ...args: Arg[]): any {
    const address = read.ptr(read.ptr(this.ptr, 0) as Pointer, slot * 8)
    const key = `${address}|${types.join()}|${returns}`
    let fn = calls.get(key)
    if (!fn) calls.set(key, (fn = CFunction({ ptr: address as Pointer, args: [P, ...types], returns }) as any))
    return fn!(this.ptr, ...args)
  }
  /** For functions that return an error code. */
  do(what: string, slot: number, types: readonly Type[], ...args: Arg[]): void {
    check(what, this.call(slot, types, i32, ...args))
  }
  /** For functions whose last argument receives a new object. */
  make(what: string, slot: number, types: readonly Type[], ...args: Arg[]): Com {
    const out = new BigUint64Array(1)
    this.do(what, slot, [...types, P], ...args, out)
    return fromSlot(out)
  }
  release(): void { this.call(2, [], u32) }
}

export const fromSlot = (slot: BigUint64Array, at = 0): Com => new Com(Number(slot[at]) as Pointer)

export class WindowsError extends Error {
  constructor(what: string, readonly code: number) { super(`${what} failed (0x${(code >>> 0).toString(16)})`) }
}
export function check(what: string, code: number): void { if (code < 0) throw new WindowsError(what, code) }

/** A C struct, written field by field. */
export class Struct {
  readonly bytes: Uint8Array
  private view: DataView
  constructor(size: number) {
    this.bytes = new Uint8Array(size)
    this.view = new DataView(this.bytes.buffer)
  }
  u32(at: number, ...values: number[]): this { values.forEach((v, i) => this.view.setUint32(at + i * 4, v, true)); return this }
  ptr(at: number, value: Pointer | NodeJS.TypedArray | null): this {
    this.view.setBigUint64(at, BigInt(value === null ? 0 : typeof value === 'number' ? value : ptr(value as Uint8Array)), true)
    return this
  }
  f32(at: number, ...values: number[]): this { values.forEach((v, i) => this.view.setFloat32(at + i * 4, v, true)); return this }
  getI32(at: number): number { return this.view.getInt32(at, true) }
  getU32(at: number): number { return this.view.getUint32(at, true) }
}

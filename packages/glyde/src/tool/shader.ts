// Compiles the function in `shader(…)` to WGSL. It covers the part of TypeScript
// that makes sense for a pixel: numbers, booleans, colors, and functions of them.
// Anything else is an error that points at the line.

import { parse } from '@babel/parser'
import { readFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { channels, color, type ColorInput } from '../core/color'

type Kind = 'number' | 'boolean' | 'color'
interface Value { code: string; kind: Kind }
/** Nodes of the syntax tree. Babel's own types would need a cast at every step. */
type Node = any
interface Variable { name: string; kind: Kind; fixed: boolean; owner: Body }
type Named = Variable | { fn: Node; scope: Scope; file: Source } | { paint: true } | { inside: string }

class Scope {
  private names = new Map<string, Named>()
  constructor(readonly parent: Scope | null = null) {}
  set(name: string, value: Named) { this.names.set(name, value) }
  get(name: string): Named | undefined { return this.names.get(name) ?? this.parent?.get(name) }
}

const TYPE = { number: 'f32', boolean: 'bool', color: 'vec4f' }

/** A file, and what its top level declares. */
class Source {
  readonly tops = new Map<string, Node>()
  readonly imports = new Map<string, { from: string; name: string }>()
  readonly exports = new Map<string, string>()
  readonly tree: Node
  constructor(readonly path: string, readonly text: string) {
    this.tree = parse(text, { sourceType: 'module', plugins: ['typescript', 'decorators'], errorRecovery: true }).program
    for (const s of this.tree.body) this.top(s)
  }

  private top(s: Node): void {
    if (s.type === 'ImportDeclaration') {
      for (const i of s.specifiers) {
        const name = i.type === 'ImportSpecifier' ? i.imported.name ?? i.imported.value : i.type === 'ImportDefaultSpecifier' ? 'default' : '*'
        this.imports.set(i.local.name, { from: s.source.value, name })
      }
    } else if (s.type === 'VariableDeclaration') {
      for (const d of s.declarations) if (d.id.type === 'Identifier') this.tops.set(d.id.name, s.kind === 'const' ? d.init : s)
    } else if (s.type === 'FunctionDeclaration') this.tops.set(s.id.name, s)
    else if (s.type === 'ExportNamedDeclaration') {
      if (s.declaration) {
        const before = new Set(this.tops.keys())
        this.top(s.declaration)
        for (const k of this.tops.keys()) if (!before.has(k)) this.exports.set(k, k)
      }
      for (const e of s.specifiers) {
        const as = e.exported.name ?? e.exported.value
        if (s.source) this.imports.set(`export ${as}`, { from: s.source.value, name: e.local.name })
        this.exports.set(as, s.source ? `export ${as}` : e.local.name)
      }
    } else if (s.type === 'ExportDefaultDeclaration') {
      this.tops.set('export default', s.declaration)
      this.exports.set('default', 'export default')
    }
  }

  fail(at: Node, message: string): never {
    const { line, column } = at.loc.start
    const code = this.text.split('\n')[line - 1]
    throw new ShaderError(`${this.path}:${line}: ${message}\n\n  ${code}\n  ${' '.repeat(column)}^`)
  }
}

export class ShaderError extends Error {}

/** One function while it is written. */
class Body {
  lines: string[] = []
  returns: Kind | null = null
  /** Variables of the functions around it. They become parameters, since the GPU has no closures. */
  captured = new Map<Variable, string>()
  constructor(readonly file: Source) {}
}

const numbers = (code: (...a: string[]) => string, min: number, max = min) => ({ code, min, max })
const plain = (name: string, n = 1) => numbers((...a) => `${name}(${a.join(', ')})`, n)
const many = (name: string) => numbers((...a) => a.reduce((x, y) => `${name}(${x}, ${y})`), 1, 99)
const MATH: Record<string, ReturnType<typeof numbers>> = {
  ...Object.fromEntries(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'exp', 'log', 'log2', 'sqrt', 'abs', 'floor', 'ceil', 'trunc', 'sign'].map((n) => [n, plain(n)])),
  atan2: plain('atan2', 2),
  pow: plain('gl_pow', 2),
  min: many('min'),
  max: many('max'),
  log10: numbers((x) => `(log(${x}) / 2.302585093)`, 1),
  // The GPU rounds halves to even.
  round: numbers((x) => `floor(${x} + 0.5)`, 1),
  hypot: numbers((...a) => (a.length === 1 ? `abs(${a[0]})` : `length(vec${a.length}f(${a.join(', ')}))`), 1, 4),
}
const HELPERS: Record<string, ReturnType<typeof numbers>> = {
  clamp: numbers((x, low = '0.0', high = '1.0') => `min(max(${x}, ${low}), ${high})`, 1, 3),
  lerp: plain('gl_lerp', 3),
  fract: plain('fract'),
  smoothstep: plain('gl_smooth', 3),
  hash: numbers((x, y = '0.0') => `gl_hash(${x}, ${y})`, 1, 2),
  noise: numbers((x, y = '0.0') => `gl_noise(${x}, ${y})`, 1, 2),
}
/** What the functions above need. They are the ones of `core/math.ts` and `core/color.ts`. */
const LIBRARY = `var<private> gl_p: Paint;
fn gl_pow(x: f32, y: f32) -> f32 {
  let r = pow(abs(x), y);
  return select(r, -r, x < 0 && abs(y % 2) == 1);
}
fn gl_lerp(a: f32, b: f32, t: f32) -> f32 { return a + (b - a) * t; }
fn gl_smooth(a: f32, b: f32, x: f32) -> f32 {
  let t = min(max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
}
fn gl_hash(x: f32, y: f32) -> f32 {
  var h = (bitcast<u32>(i32(floor(x))) * 0x27d4eb2du) ^ (bitcast<u32>(i32(floor(y))) * 0x165667b1u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  h = h ^ (h >> 15u);
  return f32(h >> 8u) / 16777216.0;
}
fn gl_noise(x: f32, y: f32) -> f32 {
  let u = gl_smooth(0, 1, fract(x));
  return gl_lerp(gl_lerp(gl_hash(x, y), gl_hash(x + 1, y), u), gl_lerp(gl_hash(x, y + 1), gl_hash(x + 1, y + 1), u), gl_smooth(0, 1, fract(y)));
}
fn gl_mix(a: vec4f, b: vec4f, t: f32) -> vec4f { return clamp(a + (b - a) * t, vec4f(0), vec4f(1)); }
fn gl_rgb(r: f32, g: f32, b: f32, a: f32) -> vec4f { return clamp(vec4f(r / 255, g / 255, b / 255, a), vec4f(0), vec4f(1)); }
fn gl_hsl(h: f32, s: f32, l: f32, a: f32) -> vec4f {
  let k = (((vec3f(0, 8, 4) + h / 30) % vec3f(12)) + 12) % vec3f(12);
  let c = l - s * min(l, 1 - l) * max(vec3f(-1), min(min(k - 3, 9 - k), vec3f(1)));
  return clamp(vec4f(c, a), vec4f(0), vec4f(1));
}
`
const PAINT: Record<string, Value> = {
  x: { code: 'gl_p.uv.x', kind: 'number' }, y: { code: 'gl_p.uv.y', kind: 'number' },
  px: { code: 'gl_p.pos.x', kind: 'number' }, py: { code: 'gl_p.pos.y', kind: 'number' },
  width: { code: 'gl_p.size.x', kind: 'number' }, height: { code: 'gl_p.size.y', kind: 'number' },
  time: { code: 'gl_p.time', kind: 'number' }, color: { code: 'gl_p.color', kind: 'color' }, opacity: { code: 'gl_p.color.a', kind: 'number' },
  value: { code: 'gl_p.value', kind: 'number' },
}
/** The one thing in `Paint` that is called. */
const SCREEN = 'screen'
const KNOWN = [...Object.keys(PAINT), SCREEN]
const isFunction = (n: Node) => n?.type === 'ArrowFunctionExpression' || n?.type === 'FunctionExpression' || n?.type === 'FunctionDeclaration'
/** Types are for the editor. */
const bare = (n: Node): Node =>
  ['TSAsExpression', 'TSNonNullExpression', 'TSSatisfiesExpression', 'TSTypeAssertion', 'ParenthesizedExpression'].includes(n?.type) ? bare(n.expression) : n

const GLYDE = resolve(import.meta.dir, '..')

export class ShaderCompiler {
  private files = new Map<string, Source>()

  /** Adds the compiled form to each `shader(…)` in a file. Null if there are none. */
  async transform(path: string, text: string, finish: (wgsl: string) => Promise<string>): Promise<string | null> {
    if (!/\bshader\b/.test(text)) return null
    const file = new Source(path, text)
    this.files.set(path, file)
    const local = [...file.imports].filter(([, i]) => i.name === 'shader' && this.isEngine(file, i.from)).map(([name]) => name)
    if (!local.length) return null
    const inserts: { at: number; text: string }[] = []
    const visit = async (n: Node): Promise<void> => {
      if (!n || typeof n !== 'object') return
      if (Array.isArray(n)) { for (const x of n) await visit(x); return }
      if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && local.includes(n.callee.name)) {
        if (n.arguments.length !== 1) file.fail(n, '`shader` takes one function.')
        const wgsl = new Writer(this, file).shader(n.arguments[0])
        inserts.push({ at: n.arguments[0].end, text: `, ${await finish(wgsl)}` })
      }
      for (const [key, value] of Object.entries(n)) if (key !== 'loc' && value && typeof value === 'object') await visit(value)
    }
    await visit(file.tree.body)
    // From the back, so that the places before it stay right.
    return inserts.sort((a, b) => b.at - a.at).reduce((s, i) => s.slice(0, i.at) + i.text + s.slice(i.at), text)
  }

  isEngine(file: Source, from: string): boolean {
    return from === 'glyde' || (from[0] === '.' && file.path.startsWith(GLYDE + sep))
  }

  /** A file of the game that another one imports. */
  open(file: Source, at: Node, from: string): Source {
    let path = ''
    // The way Bun does it, so that short names from `paths` in a tsconfig.json work too.
    try { path = Bun.resolveSync(from, dirname(file.path)) } catch {}
    if (!path.endsWith('.ts') || path.split(sep).includes('node_modules')) file.fail(at, `Shaders can use code from the game's own .ts files and from glyde, but not from '${from}'.`)
    const text = readFileSync(path, 'utf8')
    let source = this.files.get(path)
    if (source?.text !== text) this.files.set(path, (source = new Source(path, text)))
    return source!
  }
}

class Writer {
  private functions: string[] = []
  private made = new Map<Node, Map<string, { name: string; returns: Kind; captured: Variable[] }>>()
  private busy = new Set<Node>()
  private count = 0
  private body!: Body
  constructor(private compiler: ShaderCompiler, private first: Source) {}

  shader(argument: Node): string {
    let fn = bare(argument)
    let file = this.first
    if (fn.type === 'Identifier') {
      const found = this.top(file, fn, fn.name)
      if (!('fn' in found)) return file.fail(fn, 'This is not a function.')
      fn = found.fn
      file = found.file
    }
    if (!isFunction(fn)) file.fail(fn, 'Write a function here, or the name of one from the top of a file.')
    this.simple(file, fn)
    if (fn.params.length > 1) file.fail(fn.params[1], 'A shader gets one thing, which holds all it can know: `x`, `y`, `time`, `color` and so on.')
    const scope = new Scope()
    const p = fn.params[0]
    if (p?.type === 'Identifier') scope.set(p.name, { paint: true })
    else if (p?.type === 'ObjectPattern') this.unpack(file, p, scope)
    else if (p) file.fail(p, 'Write the parameter as `p` or `{ x, y }`.')
    const body = this.write(file, fn, scope)
    if (body.returns !== 'color') file.fail(fn, `A shader has to return a color, and this returns a ${body.returns}. Try \`mix('#000', '#fff', value)\`.`)
    return `${LIBRARY}${this.functions.join('')}fn paint(gl_input: Paint) -> vec4f {\n  gl_p = gl_input;\n${body.lines.join('\n')}\n}\n`
  }

  private simple(file: Source, fn: Node): void {
    if (fn.async || fn.generator) file.fail(fn, 'Shaders cannot wait, so functions in them are not `async` or scripts.')
  }

  private unpack(file: Source, pattern: Node, scope: Scope): void {
    for (const f of pattern.properties) {
      if (f.type !== 'ObjectProperty' || f.computed || f.value.type !== 'Identifier') file.fail(f, 'Only plain names work here, as in `{ x, y }`.')
      if (!KNOWN.includes(f.key.name)) file.fail(f, `There is no \`${f.key.name}\`. There is ${KNOWN.join(', ')}.`)
      scope.set(f.value.name, { inside: f.key.name })
    }
  }

  /** The lines of a function, whose parameters are already in the scope. */
  private write(file: Source, fn: Node, scope: Scope, before: string[] = [], variables: Variable[] = []): Body {
    if (this.busy.has(fn)) file.fail(fn, 'Functions in a shader cannot call themselves. Use a loop.')
    this.busy.add(fn)
    const outer = this.body
    const body = (this.body = new Body(file))
    for (const v of variables) v.owner = body
    body.lines.push(...before)
    if (fn.body.type === 'BlockStatement') {
      this.block(fn.body, new Scope(scope))
      if (!this.ends(fn.body)) file.fail(fn, 'This function can end without returning something. Add a `return` at the end.')
    } else this.giveBack(fn.body, this.value(fn.body, scope))
    this.body = outer
    this.busy.delete(fn)
    return body
  }

  /** Whether nothing can come after a statement. */
  private ends(s: Node): boolean {
    if (!s) return false
    if (s.type === 'ReturnStatement') return true
    if (s.type === 'BlockStatement') return s.body.some((x: Node) => this.ends(x))
    return s.type === 'IfStatement' && this.ends(s.consequent) && this.ends(s.alternate)
  }

  private giveBack(at: Node, v: Value): void {
    const { body } = this
    if (body.returns && body.returns !== v.kind) body.file.fail(at, `This returns a ${v.kind}, and another \`return\` of this function a ${body.returns}.`)
    body.returns = v.kind
    this.line(`return ${v.code};`)
  }

  private line(code: string): void { this.body.lines.push(`  ${code}`) }
  private fail(at: Node, message: string): never { return this.body.file.fail(at, message) }
  private name(from: string): string { return `${from.replace(/\W/g, '')}_${++this.count}` }

  private block(b: Node, scope: Scope): void {
    // Functions can be used above the place where they are written.
    for (const s of b.body) if (s.type === 'FunctionDeclaration') scope.set(s.id.name, { fn: s, scope, file: this.body.file })
    for (const s of b.body) this.statement(s, scope)
  }

  private nested(s: Node, scope: Scope): void {
    this.line('{')
    if (s.type === 'BlockStatement') this.block(s, new Scope(scope))
    else this.statement(s, new Scope(scope))
    this.line('}')
  }

  private statement(s: Node, scope: Scope): void {
    switch (s.type) {
      case 'EmptyStatement': case 'FunctionDeclaration': case 'TSTypeAliasDeclaration': case 'TSInterfaceDeclaration': return
      case 'BlockStatement': return this.nested(s, scope)
      case 'VariableDeclaration': return this.declare(s, scope)
      case 'ExpressionStatement': return this.line(`${this.change(s.expression, scope)};`)
      case 'ReturnStatement':
        if (!s.argument) this.fail(s, 'This has to return a value.')
        return this.giveBack(s, this.value(s.argument, scope))
      case 'IfStatement':
        this.line(`if (${this.truth(s.test, scope)})`)
        this.nested(s.consequent, scope)
        if (s.alternate) { this.line('else'); this.nested(s.alternate, scope) }
        return
      case 'ForStatement': {
        const inner = new Scope(scope)
        this.line('{')
        if (s.init?.type === 'VariableDeclaration') this.declare(s.init, inner)
        else if (s.init) this.line(`${this.change(s.init, inner)};`)
        const update = s.update ? (s.update.type === 'SequenceExpression' ? s.update.expressions : [s.update]) : []
        this.loop(s, inner, update)
        return this.line('}')
      }
      case 'WhileStatement': return this.loop(s, scope, [])
      case 'BreakStatement': case 'ContinueStatement':
        if (s.label) this.fail(s, 'Labels do not work in shaders.')
        return this.line(s.type === 'BreakStatement' ? 'break;' : 'continue;')
      case 'ForOfStatement': case 'ForInStatement': return this.fail(s, 'Lists do not work in shaders. Count with `for (let i = 0; i < 4; i++)`.')
    }
    this.fail(s, 'This does not work in shaders. They have variables, `if`, `for`, `while` and `return`.')
  }

  private loop(s: Node, scope: Scope, update: Node[]): void {
    this.line('loop {')
    if (s.test) this.line(`if (!${this.truth(s.test, scope)}) { break; }`)
    this.nested(s.body, scope)
    if (update.length) this.line(`continuing { ${update.map((u) => `${this.change(u, scope)};`).join(' ')} }`)
    this.line('}')
  }

  private declare(s: Node, scope: Scope): void {
    for (const d of s.declarations) {
      const init = bare(d.init)
      if (d.id.type === 'ObjectPattern' && init?.type === 'Identifier') {
        const from = scope.get(init.name)
        if (from && 'paint' in from) { this.unpack(this.body.file, d.id, scope); continue }
      }
      if (d.id.type !== 'Identifier') this.fail(d.id, 'Shaders have no lists or objects. Give each value a name of its own.')
      if (!init) this.fail(d, `Give \`${d.id.name}\` a value here, so that its type is known.`)
      if (isFunction(init)) { scope.set(d.id.name, { fn: init, scope, file: this.body.file }); continue }
      const v = this.value(init, scope)
      const name = this.name(d.id.name)
      const fixed = s.kind === 'const'
      this.line(`${fixed ? 'let' : 'var'} ${name}: ${TYPE[v.kind]} = ${v.code};`)
      scope.set(d.id.name, { name, kind: v.kind, fixed, owner: this.body })
    }
  }

  /** An expression that is there for what it does. */
  private change(n: Node, scope: Scope): string {
    if (n.type !== 'AssignmentExpression' && n.type !== 'UpdateExpression') this.fail(n, 'This does nothing in a shader. Only assignments such as `a = 1` can stand alone.')
    const to = bare(n.type === 'UpdateExpression' ? n.argument : n.left)
    const v = to.type === 'Identifier' ? scope.get(to.name) : undefined
    if (!v || !('kind' in v) || v.fixed) this.fail(to, 'Shaders can only change variables that they made with `let`.')
    if (v.owner !== this.body) this.fail(to, `A function in a shader cannot change \`${to.name}\` outside of it. Return the new value instead.`)
    if (n.type === 'UpdateExpression') {
      this.want(to, v.kind, 'number')
      return `${v.name} = ${v.name} ${n.operator[0]} 1.0`
    }
    const value = n.operator === '=' ? this.value(n.right, scope) : this.binary(n, n.operator.slice(0, -1), { code: v.name, kind: v.kind }, this.value(n.right, scope))
    if (value.kind !== v.kind) this.fail(n, `\`${to.name}\` is a ${v.kind}, and this is a ${value.kind}.`)
    return `${v.name} = ${value.code}`
  }

  private want(at: Node, kind: Kind, wanted: Kind): void {
    if (kind !== wanted) this.fail(at, `This is a ${kind}, and a ${wanted} is needed here.${kind === 'color' ? ' Colors are combined with `mix` and `alpha`.' : ''}`)
  }

  private number(n: Node, scope: Scope): string {
    const v = this.value(n, scope)
    this.want(n, v.kind, 'number')
    return v.code
  }

  /** Like JavaScript, any number except 0 counts as true. */
  private truth(n: Node, scope: Scope): string {
    const v = this.value(n, scope)
    if (v.kind === 'color') this.want(n, v.kind, 'boolean')
    return v.kind === 'number' ? `(${v.code} != 0.0)` : `(${v.code})`
  }

  private literal(at: Node, n: number): Value {
    if (!(Math.abs(n) < 3.4e38)) this.fail(at, 'This number is too large for the GPU.')
    const s = String(n)
    return { code: /[.e]/.test(s) ? s : `${s}.0`, kind: 'number' }
  }

  private binary(at: Node, op: string, a: Value, b: Value): Value {
    if (op === '===' || op === '==' || op === '!==' || op === '!=') {
      if (a.kind !== b.kind || a.kind === 'color') this.fail(at, a.kind === b.kind ? 'Colors cannot be compared.' : `This compares a ${a.kind} with a ${b.kind}.`)
      return { code: `(${a.code} ${op.slice(0, 2)} ${b.code})`, kind: 'boolean' }
    }
    const math = ['+', '-', '*', '/', '%', '**'].includes(op)
    if (!math && !['<', '>', '<=', '>='].includes(op)) this.fail(at, `\`${op}\` does not work in shaders.`)
    this.want(at.left, a.kind, 'number')
    this.want(at.right, b.kind, 'number')
    if (op === '**') return { code: `gl_pow(${a.code}, ${b.code})`, kind: 'number' }
    return { code: `(${a.code} ${op} ${b.code})`, kind: math ? 'number' : 'boolean' }
  }

  private value(node: Node, scope: Scope): Value {
    const n = bare(node)
    switch (n.type) {
      case 'NumericLiteral': return this.literal(n, n.value)
      case 'BooleanLiteral': return { code: String(n.value), kind: 'boolean' }
      case 'StringLiteral': return this.colorText(n, n.value)
      case 'TemplateLiteral': if (!n.expressions.length) return this.colorText(n, n.quasis[0].value.cooked); break
      case 'Identifier': return this.read(n, scope)
      case 'UnaryExpression':
        if (n.operator === '-') return { code: `(-${this.number(n.argument, scope)})`, kind: 'number' }
        if (n.operator === '+') return { code: this.number(n.argument, scope), kind: 'number' }
        if (n.operator === '!') return { code: `(!${this.truth(n.argument, scope)})`, kind: 'boolean' }
        break
      case 'BinaryExpression': return this.binary(n, n.operator, this.value(n.left, scope), this.value(n.right, scope))
      case 'LogicalExpression': {
        if (n.operator === '??') this.fail(n, 'Everything in a shader has a value, so `??` is not needed.')
        const a = this.value(n.left, scope), b = this.value(n.right, scope)
        this.want(n.left, a.kind, 'boolean')
        this.want(n.right, b.kind, 'boolean')
        return { code: `(${a.code} ${n.operator} ${b.code})`, kind: 'boolean' }
      }
      case 'ConditionalExpression': {
        const yes = this.value(n.consequent, scope), no = this.value(n.alternate, scope)
        if (yes.kind !== no.kind) this.fail(n, `One side is a ${yes.kind}, and the other a ${no.kind}.`)
        return { code: `select(${no.code}, ${yes.code}, ${this.truth(n.test, scope)})`, kind: yes.kind }
      }
      case 'MemberExpression': return this.member(n, scope)
      case 'CallExpression': return this.call(n, scope)
      case 'AssignmentExpression': case 'UpdateExpression': return this.fail(n, 'Change a variable on a line of its own.')
      case 'ArrayExpression': case 'ObjectExpression': return this.fail(n, 'Shaders have no lists or objects. Give each value a name of its own.')
    }
    return this.fail(n, 'This does not work in shaders. They compute with numbers, booleans and colors.')
  }

  private colorText(at: Node, text: string): Value {
    let c: number[]
    try { c = channels(color(text as ColorInput)) } catch { return this.fail(at, 'Text in a shader has to be a color, such as `#ffd60a`.') }
    return { code: `vec4f(${c.map((v, i) => this.literal(at, i < 3 ? v / 255 : v).code).join(', ')})`, kind: 'color' }
  }

  private read(n: Node, scope: Scope): Value {
    const v = scope.get(n.name) ?? (n.name === 'Infinity' || n.name === 'NaN' || n.name === 'undefined' ? this.fail(n, `The GPU has no \`${n.name}\`.`) : this.top(this.body.file, n, n.name))
    if ('value' in v) return v.value
    if ('inside' in v) return PAINT[v.inside] ?? this.fail(n, `\`${n.name}\` is a function. Call it, as in \`${n.name}(x, y)\`.`)
    if ('paint' in v) return this.fail(n, `Use one of its values, such as \`${n.name}.x\`.`)
    if ('fn' in v) return this.fail(n, `\`${n.name}\` is a function. Call it.`)
    return { code: this.reach(v), kind: v.kind }
  }

  /** The name of a variable, from a function that may be inside the one that made it. */
  private reach(v: Variable): string {
    const { body } = this
    if (v.owner === body) return v.name
    let name = body.captured.get(v)
    if (!name) body.captured.set(v, (name = this.name('from')))
    return name
  }

  /** Something from the top of a file, or from a file it imports. */
  private top(file: Source, at: Node, name: string, from = file): { value: Value } | { fn: Node; scope: Scope; file: Source } {
    const link = from.imports.get(name)
    if (link) {
      if (this.compiler.isEngine(from, link.from)) file.fail(at, `\`${link.name}\` of glyde does not work ${link.name in HELPERS ? 'here' : 'in shaders'}.`)
      const next = this.compiler.open(file, at, link.from)
      const inner = next.exports.get(link.name)
      if (!inner) file.fail(at, `Shaders cannot find \`${link.name}\` in '${link.from}'.`)
      return this.top(file, at, inner!, next)
    }
    const found = bare(from.tops.get(name))
    if (!found) file.fail(at, `Shaders cannot see \`${name}\`. They can use their own variables, and constants and functions from the top of a file.`)
    if (found.type === 'VariableDeclaration') file.fail(at, `\`${name}\` can change, and a shader would not notice. Make it a \`const\`.`)
    if (isFunction(found)) return { fn: found, scope: new Scope(), file: from }
    if (found.type === 'Identifier') return this.top(file, at, found.name, from)
    if (this.busy.has(found)) file.fail(at, 'This constant depends on itself.')
    this.busy.add(found)
    // Constants are computed where they are used, but belong to their file.
    const outer = this.body
    this.body = new Body(from)
    const value = this.value(found, new Scope())
    this.body = outer
    this.busy.delete(found)
    return { value }
  }

  private member(n: Node, scope: Scope): Value {
    const { object, property } = n
    if (!n.computed && object.type === 'Identifier') {
      const v = scope.get(object.name)
      if (v && 'paint' in v) return PAINT[property.name] ?? this.fail(property, property.name === SCREEN ? 'This is a function. Call it, as in `screen(x, y)`.' : `There is no \`${property.name}\`. There is ${KNOWN.join(', ')}.`)
      if (!v && object.name === 'Math') {
        const c = (Math as any)[property.name]
        if (typeof c === 'number') return this.literal(n, c)
      }
    }
    return this.fail(n, 'Shaders have no lists or objects. Give each value a name of its own.')
  }

  private call(n: Node, scope: Scope): Value {
    const callee = bare(n.callee)
    for (const a of n.arguments) if (a.type === 'SpreadElement') this.fail(a, 'Lists do not work in shaders.')
    if (callee.type === 'MemberExpression' && !callee.computed && callee.object.type === 'Identifier' && callee.object.name === 'Math' && !scope.get('Math')) {
      const name = callee.property.name
      if (name === 'random') this.fail(n, 'Every pixel has to give the same result each time. Use `hash(x, y)` or `noise(x, y)`.')
      return this.known(n, `Math.${name}`, Object.hasOwn(MATH, name) ? MATH[name] : this.fail(n, `\`Math.${name}\` does not work in shaders.`), scope)
    }
    if (this.isScreen(callee, scope)) return { code: this.known(n, SCREEN, plain('gl_screen', 2), scope).code, kind: 'color' }
    if (callee.type !== 'Identifier') this.fail(callee, 'Shaders can call functions of `Math`, of glyde, and your own.')
    let target = scope.get(callee.name)
    if (!target) {
      const link = this.body.file.imports.get(callee.name)
      if (link && this.compiler.isEngine(this.body.file, link.from)) return this.engine(n, link.name, scope)
      const found = this.top(this.body.file, callee, callee.name)
      if ('fn' in found) target = found
    }
    if (!target || !('fn' in target)) this.fail(callee, `\`${callee.name}\` is not a function.`)
    return this.own(n, callee.name, target, scope)
  }

  private isScreen(callee: Node, scope: Scope): boolean {
    const named = callee.type === 'Identifier' ? scope.get(callee.name) : undefined
    if (named) return 'inside' in named && named.inside === SCREEN
    if (callee.type !== 'MemberExpression' || callee.computed || callee.object.type !== 'Identifier' || callee.property.name !== SCREEN) return false
    const from = scope.get(callee.object.name)
    return from !== undefined && 'paint' in from
  }

  private known(n: Node, name: string, f: ReturnType<typeof numbers>, scope: Scope): Value {
    const count = n.arguments.length
    if (count < f.min || count > f.max) this.fail(n, `\`${name}\` takes ${f.min === f.max ? f.min : `${f.min} to ${f.max}`} numbers here.`)
    return { code: f.code(...n.arguments.map((a: Node) => this.number(a, scope))), kind: 'number' }
  }

  private engine(n: Node, name: string, scope: Scope): Value {
    if (Object.hasOwn(HELPERS, name)) return this.known(n, name, HELPERS[name], scope)
    const a = n.arguments
    const tint = (i: number) => {
      if (!a[i]) this.fail(n, `\`${name}\` needs more than that.`)
      const v = this.value(a[i], scope)
      if (v.kind === 'number' && name === 'mix') this.fail(a[i], '`mix` is for colors. For numbers there is `lerp`.')
      this.want(a[i], v.kind, 'color')
      return v.code
    }
    const num = (i: number, or?: string) => (a[i] ? this.number(a[i], scope) : or ?? this.fail(n, `\`${name}\` needs more than that.`))
    switch (name) {
      case 'color': return { code: tint(0), kind: 'color' }
      case 'red': case 'green': case 'blue': return { code: `(${tint(0)}.${name[0]} * 255.0)`, kind: 'number' }
      case 'mix': return { code: `gl_mix(${tint(0)}, ${tint(1)}, ${num(2)})`, kind: 'color' }
      case 'alpha': return { code: `vec4f(${tint(0)}.rgb, clamp(${num(1)}, 0.0, 1.0))`, kind: 'color' }
      case 'rgb': case 'hsl': return { code: `gl_${name}(${num(0)}, ${num(1)}, ${num(2)}, ${num(3, '1.0')})`, kind: 'color' }
    }
    return this.fail(n, `\`${name}\` of glyde does not work in shaders.`)
  }

  /** A function of the game. There is one version for each set of types it is called with. */
  private own(n: Node, called: string, { fn, scope, file }: { fn: Node; scope: Scope; file: Source }, from: Scope): Value {
    this.simple(file, fn)
    const args: Value[] = fn.params.map((p: Node, i: number) => {
      const given = n.arguments[i] ?? (p.type === 'AssignmentPattern' ? null : this.fail(n, `\`${called}\` needs ${fn.params.length} values.`))
      if (given) return this.value(given, from)
      const other = this.body
      this.body = new Body(file)
      try { return this.value(p.right, new Scope()) } finally { this.body = other }
    })
    if (n.arguments.length > fn.params.length) this.fail(n, `\`${called}\` takes ${fn.params.length} values.`)
    const key = args.map((a) => a.kind).join()
    let versions = this.made.get(fn)
    if (!versions) this.made.set(fn, (versions = new Map()))
    let made = versions.get(key)
    if (!made) {
      const inner = new Scope(scope)
      const name = this.name(called)
      const parameters: string[] = [], copies: string[] = []
      const variables: Variable[] = []
      fn.params.forEach((p: Node, i: number) => {
        const id = p.type === 'AssignmentPattern' ? p.left : p
        if (id.type !== 'Identifier') file.fail(id, 'Shaders have no lists or objects. Pass each value on its own.')
        const own = this.name(id.name)
        parameters.push(`${own}_in: ${TYPE[args[i].kind]}`)
        // The GPU does not let a function change its parameters.
        copies.push(`  var ${own} = ${own}_in;`)
        const v = { name: own, kind: args[i].kind, fixed: false } as Variable
        variables.push(v)
        inner.set(id.name, v)
      })
      const body = this.write(file, fn, inner, copies, variables)
      const captured = [...body.captured]
      parameters.push(...captured.map(([v, as]) => `${as}: ${TYPE[v.kind]}`))
      this.functions.push(`fn ${name}(${parameters.join(', ')}) -> ${TYPE[body.returns!]} {\n${body.lines.join('\n')}\n}\n`)
      versions.set(key, (made = { name, returns: body.returns!, captured: captured.map(([v]) => v) }))
    }
    return { code: `${made.name}(${[...args.map((a) => a.code), ...made.captured.map((v) => this.reach(v))].join(', ')})`, kind: made.returns }
  }
}

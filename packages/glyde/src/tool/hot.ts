// Prepares a file of the game so that its code can be swapped while it runs.
// `dev/hot.ts` is the other half, and says what happens then. Nothing here is
// in a finished game.
//
// Every name at the top of a file can be changed from outside afterwards. With
// them goes what is needed to tell what an edit means: how each piece was
// written, and what it uses while a scene is set up.

import { parse } from '@babel/parser'
import { dirname, relative } from 'node:path'

/** Babel's own types would need a cast at every step. */
type Node = any
/** How it was written, and the names it needs right away. */
export type Written = [hash: string, uses: string[]]

/** Comments and line breaks do not count. */
const hash = (nodes: Node[]) => Bun.hash(JSON.stringify(nodes, (k, v) => (['start', 'end', 'loc', 'extra', 'comments'].includes(k) || k.endsWith('Comments') ? undefined : v))).toString(36)
const FUNCTIONS = new Set(['ArrowFunctionExpression', 'FunctionExpression', 'ObjectMethod', 'ClassMethod', 'FunctionDeclaration'])

/** Names of members are not names of the file. */
const isLabel = (n: Node, k: string) => !n.computed && ((k === 'property' && n.type.endsWith('MemberExpression')) || (k === 'key' && n.type !== 'ClassPrivateProperty' && n.key?.type !== 'PrivateName'))
const children = (n: Node): Node[] => Object.entries(n).flatMap(([k, v]) => (isLabel(n, k) || k === 'loc' || k.endsWith('Comments') || k === 'extra' ? [] : Array.isArray(v) ? v : [v])).filter((v) => typeof v?.type === 'string')

/** Visits what runs right away. A function runs later, except as in `list.map(…)`. */
function walk(n: Node, see: (n: Node) => void, all = false): void {
  see(n)
  for (const c of children(n)) {
    if (c.type.startsWith('TS') && !c.expression) continue
    const later = FUNCTIONS.has(c.type) && !(n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.arguments.includes(c))
    if (all || !later) walk(c, see, all)
  }
}
const contains = (n: Node, types: string[]) => { let found = false; walk(n, (c) => { found ||= types.includes(c.type) }, true); return found }

/** Without the parts that are only for types. */
const bare = (n: Node): Node => (n && /^TS(As|Satisfies|NonNull)Expression$|^ParenthesizedExpression$/.test(n.type) ? bare(n.expression) : n)
function isPlain(n: Node): boolean {
  n = bare(n)
  return ['NumericLiteral', 'StringLiteral', 'BooleanLiteral', 'NullLiteral'].includes(n?.type) || (n?.type === 'UnaryExpression' && isPlain(n.argument)) || (n?.type === 'TemplateLiteral' && !n.expressions.length)
}
/** All names in a pattern such as `{ a, b: [c] }`. */
const names = (n: Node): string[] => (n.type === 'Identifier' ? [n.name] : n.type === 'ObjectProperty' ? names(n.value) : n.type === 'AssignmentPattern' ? names(n.left) : children(n).flatMap(names))

export function prepare(path: string, text: string, root: string): string {
  let body: Node[]
  // Bun says better what is wrong.
  try { body = parse(text, { sourceType: 'module', plugins: ['typescript', 'decorators'], errorRecovery: true }).program.body } catch { return text }
  const file = relative(root, path).replaceAll('\\', '/')
  const edits: { at: number; end: number; put: string }[] = []
  const put = (at: number, text: string, end = at) => edits.push({ at, end, put: text })
  const source = (n: Node) => text.slice(n.start, n.end)

  /** What the names of this file mean everywhere. */
  const known = new Map<string, string>()
  const tops: { node: Node; kind: 'const' | 'let' | 'function' | 'class'; name: string; init?: Node }[] = []
  for (const s of body) {
    if (s.type === 'ImportDeclaration' && s.importKind !== 'type' && /^\.|^\//.test(s.source.value)) {
      let from: string
      try { from = relative(root, Bun.resolveSync(s.source.value, dirname(path))).replaceAll('\\', '/') } catch { continue }
      for (const i of s.specifiers) if (i.type !== 'ImportNamespaceSpecifier') known.set(i.local.name, `${from}#${i.type === 'ImportDefaultSpecifier' ? 'default' : i.imported.name}`)
      continue
    }
    const node = s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration' ? s.declaration : s
    if (!node || node.declare) continue
    if (node.type === 'VariableDeclaration' && ['const', 'let', 'var'].includes(node.kind)) {
      // So that it can be changed. As long as before, to keep the columns in messages.
      if (node.kind === 'const') put(node.start, 'let  ', node.start + 5)
      for (const d of node.declarations) {
        if (d.id.type !== 'Identifier') { for (const name of names(d.id)) tops.push({ node: d, kind: 'const', name }); continue }
        tops.push({ node: d, kind: node.kind === 'const' ? 'const' : 'let', name: d.id.name, init: d.init })
      }
    } else if (node.type === 'FunctionDeclaration' && node.id) tops.push({ node, kind: 'function', name: node.id.name })
    else if (node.type === 'ClassDeclaration') {
      // Something has to be written behind the class, so it needs a name.
      if (!node.id) put(node.start + source(node).indexOf('class') + 5, ' Default')
      tops.push({ node, kind: 'class', name: node.id?.name ?? 'Default' })
    }
    if (s.type === 'ExportDefaultDeclaration') known.set('default', `${file}#${tops.at(-1)?.name}`)
  }
  for (const t of tops) known.set(t.name, `${file}#${t.name}`)

  const uses = (nodes: Node[]) => {
    const found = new Set<string>()
    for (const n of nodes) walk(n, (c) => {
      // `a.b` uses a, and `{ b: a }` too.
      if (c.type === 'Identifier' && known.has(c.name)) found.add(known.get(c.name)!)
    })
    return [...found]
  }

  const written: Record<string, Written> = {}
  const last: string[] = []
  for (const { node, kind, name, init } of tops) {
    if (kind === 'class') {
      const { setup, fields, hidden } = look(node)
      written[name] = [hash(setup), uses(setup)]
      // The class of a base counts too. Its own changes are looked up there.
      const live = Object.entries(fields).map(([key, f]) => `${JSON.stringify(key)}: [${JSON.stringify(f.kind)}, ${JSON.stringify(hash([f.node]))}${f.kind === 'made' ? '' : `, function () { return (${source(f.node)}\n) }`}]`)
      last.push(`$m.type(${JSON.stringify(name)}, ${name}, { all: ${JSON.stringify(hash([node]))}, hidden: ${hidden}, fields: { ${live.join(', ')} } })`)
    } else written[name] = [hash([node]), uses([node.body ?? init ?? node])]
    const value = bare(init)
    if (kind === 'let' && !init) put(node.id.end + (node.id.typeAnnotation && node.id.end < node.id.typeAnnotation.end ? node.id.typeAnnotation.end - node.id.end : 0), ` = $m.keep(${JSON.stringify(name)}, undefined)`)
    // A function gets its name from the place where it is written, so it stays there.
    else if (init && !FUNCTIONS.has(value.type) && value.type !== 'ClassExpression') { put(init.start, `$m.keep(${JSON.stringify(name)}, (`); put(init.end, '))') }
  }
  const bind = tops.map(({ name }) => `${name}: [() => ${name}, ($v) => { ${name} = $v }]`)
  const alias = known.get('default')
  put(0, `import { hot as $hot } from 'glyde/dev'; const $m = $hot.module(${JSON.stringify(file)}, ${JSON.stringify(written)}${alias ? `, ${JSON.stringify(alias)}` : ''}); `)
  put(text.length, `\n;$m.bind({ ${bind.join(', ')} })\n${last.map((l) => `;${l}\n`).join('')}`)

  let result = '', at = 0
  // Where two begin at the same place, the first one stays first.
  for (const e of edits.map((e, i) => ({ ...e, i })).sort((a, b) => a.at - b.at || a.i - b.i)) { result += text.slice(at, e.at) + e.put; at = e.end }
  return result + text.slice(at)
}

/** A field that is `plain`, such as a number, a `function`, or the list of `systems`. The others are only `made` once. */
interface Field { kind: 'plain' | 'function' | 'systems' | 'made'; node: Node }

/** Takes a class apart into what happens once, when a scene is set up, and what can be changed later. */
function look(c: Node): { setup: Node[]; fields: Record<string, Field>; hidden: boolean } {
  const members = c.body.body as Node[]
  const hidden = members.some((m) => m.type === 'ClassPrivateProperty' || m.type === 'ClassPrivateMethod' || m.key?.type === 'PrivateName')
  const fields: Record<string, Field> = {}
  const setup: Node[] = []
  const methods = new Map<string, Node>()
  for (const m of members) {
    const name = m.computed || m.static ? undefined : m.key?.name ?? m.key?.value
    if (m.type === 'ClassMethod') { if (name && m.body) methods.set(name, m); if (m.kind === 'constructor' && m.body) setup.push(m) }
    if (m.type !== 'ClassProperty' || m.static || m.declare || !name || !m.value) continue
    const value = bare(m.value)
    const kind = isPlain(value) ? 'plain' : hidden || contains(m.value, ['Super', 'PrivateName']) ? 'made' : name === 'systems' ? 'systems' : FUNCTIONS.has(value.type) ? 'function' : 'made'
    fields[name] = { kind, node: m.value }
    if (kind === 'made') setup.push(m)
  }
  if (methods.has('enter')) setup.push(methods.get('enter')!)
  // And what those call, or look at.
  const seen = new Set<Node>(setup)
  for (const n of setup) walk(n, (e) => {
    if (e.type !== 'MemberExpression' || e.object.type !== 'ThisExpression' || e.computed) return
    const field = fields[e.property.name]
    const next = methods.get(e.property.name) ?? (field?.kind === 'plain' ? field.node : null)
    if (next && !seen.has(next)) { seen.add(next); setup.push(next) }
  })
  return { setup, fields, hidden }
}

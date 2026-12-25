// Entities are rows and component fields are columns. Systems see them as
// typed arrays through cursors. The Entity class is a handle to one row.

import type { Quads } from '../gpu/quads'
import type { Isometric } from '../iso/view'
import type { Bounds } from '../physics'
import { platform } from '../platform'

type Column<T> = [T] extends [number] ? Float64Array : [T] extends [boolean] ? Uint8Array : T[]
export type Store<T> = { readonly [K in keyof T]: Column<T[K]> }

/** A component with some of its values filled in. */
export interface Part { type: Component<any>; values?: object }

/**
 * A kind of data that entities can have, defined by its default values.
 * Numbers and booleans are kept in typed arrays, anything else in a normal one.
 */
export class Component<T extends object> {
  constructor(readonly defaults: T) {}
  /** This component with some values changed, to spawn or add. */
  with(values: Partial<T>): Part { return { type: this, values } }
}

/** Lists and plain objects in the defaults are copied for each entity, or all of them would share one. */
function fresh(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(fresh)
  if (typeof value !== 'object' || value === null || Object.getPrototypeOf(value) !== Object.prototype) return value
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fresh(v)]))
}

type AnyComponent = Component<any>
export type Views<C extends AnyComponent[]> = { [I in keyof C]: C[I] extends Component<infer T> ? T : never }

class Table {
  has: Uint8Array
  columns: Record<string, any> = {}
  View: new (index: number) => any
  constructor(public type: AnyComponent, capacity: number) {
    this.has = new Uint8Array(capacity)
    // One accessor class per component and world, so `entity.get(C).x = 1` stays cheap.
    this.View = class { constructor(public index: number) {} }
    for (const [name, value] of Object.entries(type.defaults)) this.column(name, value)
  }
  column(name: string, value: unknown): void {
    const isBool = typeof value === 'boolean', capacity = this.has.length
    const column = (this.columns[name] = typeof value === 'number' ? new Float64Array(capacity) : isBool ? new Uint8Array(capacity) : new Array(capacity))
    Object.defineProperty(this.View.prototype, name, isBool
      ? { configurable: true, get() { return column[this.index] === 1 }, set(v) { column[this.index] = v } }
      : { configurable: true, get() { return column[this.index] }, set(v) { column[this.index] = v } })
  }
  write(index: number, values?: Record<string, any>): void {
    const defaults = this.type.defaults
    for (const name in this.columns) {
      const v = values?.[name]
      this.columns[name][index] = v === undefined ? fresh(defaults[name]) : v
    }
  }
}

export class Query {
  /** Rows that match. Only the first `count` are valid. */
  readonly entities: Uint32Array
  count = 0
  private slot: Int32Array
  constructor(public all: Table[], public none: Table[], capacity: number) {
    this.entities = new Uint32Array(capacity)
    this.slot = new Int32Array(capacity).fill(-1)
  }
  /** Add or remove one row after its components changed. */
  refresh(i: number, alive: boolean): void {
    const match = alive && this.all.every((t) => t.has[i]) && !this.none.some((t) => t.has[i])
    const at = this.slot[i]
    if (match === at >= 0) return
    if (match) {
      this.slot[i] = this.count
      this.entities[this.count++] = i
    } else {
      const last = this.entities[--this.count]
      this.entities[at] = last
      this.slot[last] = at
      this.slot[i] = -1
    }
  }
}

/** A handle to one entity. It notices when the entity is gone, even if its row was reused. */
export class Entity {
  constructor(readonly world: World, readonly index: number, private generation: number) {}
  get alive(): boolean { return this.world.isAlive(this.index, this.generation) }
  /** Is it the same one? Not `===`: an entity can have several of these objects. */
  is(other: Entity | null | undefined): boolean { return other?.world === this.world && other.index === this.index && other.generation === this.generation }
  has(type: AnyComponent): boolean { return this.alive && this.world.has(this.index, type) }
  /** Live view of a component: assignments write straight to the world. */
  get<T extends object>(type: Component<T>): T {
    if (!this.has(type)) throw new Error(this.alive ? 'The entity does not have this component' : 'The entity was destroyed')
    return this.world.view(this.index, type)
  }
  add(...parts: (AnyComponent | Part)[]): this {
    if (!this.alive) throw new Error('The entity was destroyed')
    this.world.add(this.index, ...parts)
    return this
  }
  remove(type: AnyComponent): this {
    if (this.alive) this.world.remove(this.index, type)
    return this
  }
  /** Also destroys its children. */
  destroy(): void { if (this.alive) this.world.destroy(this.index) }

  get parent(): Entity | null {
    const p = this.alive ? this.world.parents[this.index] : -1
    return p < 0 ? null : this.world.entity(p)
  }
  get children(): Entity[] { return this.alive ? this.world.childrenOf(this.index).map((i) => this.world.entity(i)) : [] }
  /** Create a child. Its Transform is relative to this entity, and it is destroyed with it. */
  spawn(...parts: (AnyComponent | Part)[]): Entity {
    if (!this.alive) throw new Error('The entity was destroyed')
    return this.world.spawn(...parts).attachTo(this)
  }
  /** Become a child of another entity, or of none. The Transform keeps its numbers, which now count from there. */
  attachTo(parent: Entity | null): this {
    if (!this.alive || (parent && !parent.alive)) throw new Error('The entity was destroyed')
    this.world.attach(this.index, parent?.index ?? -1)
    return this
  }
}

const NONE: readonly number[] = []

export interface WorldOptions {
  /** Most entities that can exist at once. Memory for used components is reserved up front. */
  capacity?: number
  /** Where `random()` starts. Without one, each run of the game is different, and each run of a test the same. */
  seed?: number
}

export class World {
  readonly capacity: number
  /** Living entities. */
  count = 0
  /** Row of each entity's parent, or -1. */
  readonly parents: Int32Array
  private kids = new Map<number, number[]>()
  /** Changes when an entity is created or gets another parent, so that drawing does not blend across that. */
  readonly stamps: Float64Array
  private stamp = 0
  private top = 0
  private free: number[] = []
  private live: Uint8Array
  private generations: Uint32Array
  private tables = new Map<AnyComponent, Table>()
  private queries = new Map<string, Query>()
  private ids = new Map<AnyComponent, number>()
  private busy = 0
  private deferred: (() => void)[] = []
  /** Give it to another world to get the same random numbers. */
  readonly seed: number
  private chance: number

  constructor(options: WorldOptions = {}) {
    this.capacity = options.capacity ?? 65_536
    this.seed = this.chance = options.seed ?? (platform(true) ? Math.floor(Math.random() * 2 ** 31) : 1)
    this.live = new Uint8Array(this.capacity)
    this.generations = new Uint32Array(this.capacity)
    this.parents = new Int32Array(this.capacity).fill(-1)
    this.stamps = new Float64Array(this.capacity)
  }

  spawn(...parts: (AnyComponent | Part)[]): Entity {
    const i = this.free.pop() ?? this.top++
    if (i >= this.capacity) {
      this.top--
      throw new Error(`The world is full: it holds ${this.capacity} entities. Raise \`capacity\`.`)
    }
    this.live[i] = 1
    this.stamps[i] = ++this.stamp
    this.count++
    this.add(i, ...parts)
    return new Entity(this, i, this.generations[i])
  }

  add(i: number, ...parts: (AnyComponent | Part)[]): void {
    for (const part of parts) {
      const { type, values } = part instanceof Component ? { type: part, values: undefined } : part
      const t = this.table(type)
      t.write(i, values)
      t.has[i] = 1
    }
    this.refresh(i)
  }

  /** Inside a system, removing and destroying wait until the system is done, so its loop stays valid. */
  remove(i: number, type: AnyComponent): void {
    const generation = this.generations[i]
    this.whenIdle(() => {
      if (!this.isAlive(i, generation)) return
      this.table(type).has[i] = 0
      this.refresh(i)
    })
  }

  destroy(i: number): void {
    const generation = this.generations[i]
    this.whenIdle(() => {
      if (!this.isAlive(i, generation)) return
      for (const c of [...this.childrenOf(i)]) this.destroy(c)
      this.unlink(i)
      this.live[i] = 0
      this.generations[i]++
      this.count--
      this.refresh(i)
      for (const t of this.tables.values()) {
        if (!t.has[i]) continue
        t.has[i] = 0
        // Let go of objects, so that they can be collected.
        for (const name in t.columns) if (Array.isArray(t.columns[name])) t.columns[name][i] = undefined
      }
      this.free.push(i)
    })
  }

  childrenOf(i: number): readonly number[] { return this.kids.get(i) ?? NONE }
  attach(i: number, parent: number): void {
    for (let p = parent; p >= 0; p = this.parents[p]) if (p === i) throw new Error('An entity cannot be inside itself')
    this.unlink(i)
    this.stamps[i] = ++this.stamp
    if (parent < 0) return
    this.parents[i] = parent
    const kids = this.kids.get(parent)
    if (kids) kids.push(i)
    else this.kids.set(parent, [i])
  }
  private unlink(i: number): void {
    const parent = this.parents[i]
    if (parent < 0) return
    this.parents[i] = -1
    const kids = this.kids.get(parent)!
    kids.splice(kids.indexOf(i), 1)
    if (!kids.length) this.kids.delete(parent)
  }

  clear(): void { for (let i = 0; i < this.top; i++) if (this.live[i]) this.destroy(i) }

  entity(i: number): Entity { return new Entity(this, i, this.generations[i]) }
  isAlive(i: number, generation: number): boolean { return this.live[i] === 1 && this.generations[i] === generation }
  generation(i: number): number { return this.generations[i] }
  has(i: number, type: AnyComponent): boolean { return this.table(type).has[i] === 1 }
  view(i: number, type: AnyComponent): any { return new (this.table(type).View)(i) }
  store<T extends object>(type: Component<T>): Store<T> { return this.table(type).columns as Store<T> }

  /** Kept up to date by the world, so asking again is cheap. */
  query(all: AnyComponent[], none: AnyComponent[] = []): Query {
    const id = (c: AnyComponent) => { this.table(c); return this.ids.get(c)! }
    const key = all.map(id).sort().join() + '!' + none.map(id).sort().join()
    let q = this.queries.get(key)
    if (!q) {
      q = new Query(all.map((c) => this.table(c)), none.map((c) => this.table(c)), this.capacity)
      for (let i = 0; i < this.top; i++) q.refresh(i, this.live[i] === 1)
      this.queries.set(key, q)
    }
    return q
  }

  /** Run `fn` with removals held back until it returns. */
  batch(fn: () => void): void {
    this.busy++
    try { fn() } finally {
      if (--this.busy === 0) for (const change of this.deferred.splice(0)) change()
    }
  }

  /** From 0 to 1. The same `seed` gives the same numbers, so a simulation can be replayed. */
  random(): number {
    let t = (this.chance = (this.chance + 0x6d2b79f5) | 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  private whenIdle(change: () => void): void {
    if (this.busy) this.deferred.push(change)
    else change()
  }
  private refresh(i: number): void { for (const q of this.queries.values()) q.refresh(i, this.live[i] === 1) }
  private table(type: AnyComponent): Table {
    let t = this.tables.get(type)
    if (!t) {
      this.tables.set(type, (t = new Table(type, this.capacity)))
      this.ids.set(type, this.ids.size)
    }
    return t
  }
}

/** Something that advances a world by one step. */
export interface Runner {
  run(world: World, dt: number): void
  /** It can also draw, between entities with a lower and a higher `z`. `ago` is the time from this picture to the last step. */
  draw?(quads: Quads, view: Bounds, ago: number, isometric?: Isometric): void
  z?: number
  /** The floor it draws on, in an `isometric` view. */
  level?: number
}

/** The step a system is in, and the entity it is looking at. */
export class Step {
  /** Row of the current entity. */
  index = 0
  constructor(readonly world: World, readonly dt: number) {}
  /** A handle to the current entity. It can be kept. */
  get entity(): Entity { return this.world.entity(this.index) }
}

/**
 * A rule for every entity that has these components, applied once per step.
 * The component arguments are cursors that move from entity to entity, so read
 * and write them freely but do not keep them. To do that, keep `step.entity`.
 */
export class System<const C extends AnyComponent[]> implements Runner {
  constructor(
    readonly components: [...C],
    readonly update: (...args: [...Views<C>, Step]) => void,
    readonly options: { without?: AnyComponent[] } = {},
  ) {}

  run(world: World, dt: number): void {
    const { entities, count } = world.query(this.components, this.options.without)
    const step = new Step(world, dt)
    const views = this.components.map((c) => world.view(0, c))
    const args = [...views, step] as unknown as [...Views<C>, Step]
    world.batch(() => {
      for (let i = 0; i < count; i++) {
        const e = entities[i]
        for (const v of views) v.index = e
        step.index = e
        this.update(...args)
      }
    })
  }
}

// A small ECS to copy: an entity is a number, a component says which values belong together, and a system is a function that
// goes through everything that has certain components.

type Part<T> = [type: Component<T>, value: T]
type Values<C> = { [K in keyof C]: C[K] extends Component<infer T> ? T : never }

export class Component<T> {
  constructor(private readonly start: T) {}
  /** These values, and the usual ones for the rest. */
  with(values: Partial<T> = {}): Part<T> { return [this, { ...this.start, ...values }] }
}

export class World {
  private last = 0
  private tables = new Map<Component<any>, Map<number, any>>()
  private table(type: Component<any>): Map<number, any> {
    let t = this.tables.get(type)
    if (!t) this.tables.set(type, (t = new Map()))
    return t
  }
  spawn(...parts: Part<any>[]): number {
    const entity = ++this.last
    for (const part of parts) this.give(entity, part)
    return entity
  }
  give<T>(entity: number, [type, value]: Part<T>): void { this.table(type).set(entity, value) }
  take(entity: number, type: Component<any>): void { this.table(type).delete(entity) }
  destroy(entity: number): void { for (const t of this.tables.values()) t.delete(entity) }
  count(type: Component<any>): number { return this.table(type).size }

  /** All that have each of these: `for (const [entity, place, speed] of world.each(Place, Speed))`. They may go while you look. */
  *each<C extends Component<any>[]>(...types: C): Generator<[entity: number, ...Values<C>]> {
    const [first, ...others] = types.map((type) => this.table(type))
    for (const [entity, value] of [...first]) {
      if (first.has(entity) && others.every((t) => t.has(entity))) yield [entity, value, ...others.map((t) => t.get(entity))] as unknown as [number, ...Values<C>]
    }
  }
}

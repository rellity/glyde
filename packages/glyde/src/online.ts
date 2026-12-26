// Playing together over the network. Everyone sends to a small server, `glyde relay`,
// which passes it on to the others in the same room. It knows nothing about the game.

import { computed, signal, type Readable } from './core/signal'

type Shared = Record<string, unknown>
/** What goes over the wire. The server adds `from`. */
type Wire =
  | { t: 'hello'; you: number; all: { id: number; name: string; share?: Shared }[] }
  | { t: 'in'; id: number; name: string }
  | { t: 'out'; id: number }
  | { t: 'say'; from: number; to?: number; m: unknown }
  | { t: 'share'; from: number; s: Shared; at: number; jump?: boolean }
  | { t: 'full' }

/** How often `share` sends at most, in milliseconds, and how far behind the others are shown because of that. */
const EVERY = 50
const BEHIND = 100

/** Somebody in the room. */
export class Guest<S extends object = Shared> {
  private past: { at: number; s: S; jump: boolean }[] = []
  /** Their clock minus ours, with the fastest trip that was seen. */
  private ahead = -Infinity
  constructor(readonly id: number, readonly name: string) {}

  /**
   * What they shared last, or null. Numbers move smoothly between two messages, so it is right to read this in every step.
   * It comes from somebody else's computer: check what must not be wrong.
   */
  get shared(): S | null {
    const { past } = this, now = performance.now() + this.ahead - BEHIND
    if (!past.length) return null
    while (past.length > 1 && past[1].at <= now) past.shift()
    const [a, b] = past
    if (!b || a.at >= now || b.jump) return a.s
    const f = (now - a.at) / (b.at - a.at), mixed = { ...a.s } as Record<string, unknown>
    for (const [key, to] of Object.entries(b.s)) {
      const from = mixed[key]
      if (typeof from === 'number' && typeof to === 'number') mixed[key] = from + (to - from) * f
    }
    return mixed as S
  }
  /** The room calls this. */
  take(s: S, at: number, jump = false): void {
    this.ahead = Math.max(this.ahead, at - performance.now())
    const last = this.past.at(-1)
    if (last && at < last.at) return
    // It stood still for a while, and starts now. Otherwise it would have crept all that time.
    if (last && at - last.at > EVERY * 2) this.past.push({ at: at - EVERY, s: last.s, jump: false })
    this.past.push({ at, s, jump })
    if (this.past.length > 100) this.past.shift()
  }
}

export interface JoinOptions {
  /** What the others see. */
  name?: string
  /** Leaves when this ends, such as `untilExit` of a scene. */
  signal?: AbortSignal
}

/** A room that one is in. `M` is what `send` takes, `S` what `share` takes. */
export class Room<M = unknown, S extends object = Shared> {
  private guests = signal<readonly Guest<S>[]>([])
  private open = signal(true)
  private early: { message: M; from: Guest<S> }[] = []
  private ear: ((message: M, from: Guest<S>) => void) | null = null
  private sent = { text: '', at: -Infinity }
  private next: { s: S; jump: boolean } | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  /**
   * Does this one decide? It is whoever is there for the longest, so there is always exactly one. Let it do
   * what may happen only once, such as spawning enemies. If they leave, it is the next one.
   */
  readonly host: Readable<boolean> & { peek(): boolean } = computed(() => this.open.value && this.guests.value.every((g) => g.id > this.me.id))
  /** False after leaving, and when the connection is lost. Then `join` again. */
  readonly joined: Readable<boolean> & { peek(): boolean } = computed(() => this.open.value)

  constructor(readonly me: Guest<S>, private out: (wire: object) => void, private hangUp: () => void) {}

  /** Everybody else. An interface that reads this changes with it. */
  get others(): readonly Guest<S>[] { return this.guests.value }

  /** Tell the others something that happened, or only one of them. It arrives once, and in order. */
  send(message: M, to?: Guest<S>): void { if (this.open.peek()) this.out({ t: 'say', m: message, to: to?.id }) }
  /** Who gets the messages. Those that came earlier follow at once. */
  hear(ear: (message: M, from: Guest<S>) => void): void {
    this.ear = ear
    for (const { message, from } of this.early.splice(0)) ear(message, from)
  }

  /**
   * How things are with you, for `shared` of the others: `room.share({ x, y, looks: 'left' })`. Call it in every step. It
   * sends 20 times a second at most, and nothing if nothing changed. After a `jump`, such as to a new start, they do not
   * see you fly there.
   */
  share(state: S, { jump = false } = {}): void {
    this.next = { s: state, jump: jump || !!this.next?.jump }
    const wait = this.sent.at + EVERY - performance.now()
    if (wait <= 0) this.flush()
    // So that the last one always arrives.
    else this.timer ??= setTimeout(() => this.flush(), wait)
  }
  private flush(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    const { next } = this
    this.next = null
    if (!next || !this.open.peek()) return
    const text = JSON.stringify(next.s)
    if (text === this.sent.text) return
    this.sent = { text, at: performance.now() }
    this.out({ t: 'share', s: next.s, at: performance.now(), jump: next.jump || undefined })
  }

  /** Can be called again: a scene ends, and later the page closes. */
  leave(): void {
    if (!this.open.peek()) return
    this.lost()
    this.hangUp()
  }

  /** Something came from the network. */
  take(wire: Wire): void {
    const { t } = wire
    if (t === 'in') {
      if (!this.guests.peek().some((g) => g.id === wire.id)) this.guests.value = [...this.guests.peek(), new Guest<S>(wire.id, wire.name)]
    } else if (t === 'out') this.guests.value = this.guests.peek().filter((g) => g.id !== wire.id)
    else if (t === 'say' || t === 'share') {
      const from = this.guests.peek().find((g) => g.id === wire.from)
      if (!from) return
      if (t === 'share') { if (wire.s && typeof wire.s === 'object') from.take(wire.s as S, Number(wire.at) || 0, wire.jump) }
      else if (this.ear) this.ear(wire.m as M, from)
      else this.early.push({ message: wire.m as M, from })
    }
  }
  /** The connection is gone. */
  lost(): void {
    if (this.timer) clearTimeout(this.timer)
    this.open.value = false
    this.guests.value = []
  }
}

const TIMEOUT = 10_000

/**
 * Go into a room, and play with whoever is in it. The address is that of a server that runs `glyde relay`, with the name of the
 * room behind it. Fails if nobody answers, or if the room is full.
 *
 *     const room = await join('wss://play.example.com/k7x2', { name: 'Ada', signal: this.untilExit })
 *     room.share({ x, y })
 *     for (const friend of room.others) friend.shared?.x
 *
 * With `local:k7x2`, the room is in this browser only. Then no server is needed, and two tabs can try it.
 */
export async function join<M = unknown, S extends object = Shared>(address: string, { name = 'Guest', signal }: JoinOptions = {}): Promise<Room<M, S>> {
  signal?.throwIfAborted()
  const room = await (address.startsWith('local:') ? nearby<M, S>(address.slice(6), name) : far<M, S>(address, name, signal))
  if (signal?.aborted) { room.leave(); signal.throwIfAborted() }
  signal?.addEventListener('abort', () => room.leave())
  return room
}

function far<M, S extends object>(address: string, name: string, signal?: AbortSignal): Promise<Room<M, S>> {
  const url = new URL(address)
  url.searchParams.set('name', name)
  const socket = new WebSocket(url)
  return new Promise((done, failed) => {
    let room: Room<M, S> | null = null
    const fail = (why: unknown) => { clearTimeout(late); failed(why); socket.close() }
    const late = setTimeout(() => fail(new Error(`${url.host} does not answer`)), TIMEOUT)
    signal?.addEventListener('abort', () => { if (!room) fail(signal.reason) })
    socket.onmessage = ({ data }) => {
      const wire = JSON.parse(data as string) as Wire
      if (room) room.take(wire)
      else if (wire.t === 'full') fail(new Error('This room is full'))
      else if (wire.t === 'hello') {
        clearTimeout(late)
        room = new Room<M, S>(new Guest<S>(wire.you, name), (w) => socket.send(JSON.stringify(w)), () => socket.close())
        for (const { id, name, share } of wire.all) {
          room.take({ t: 'in', id, name })
          // Their clock is not known yet, but this is how they are.
          if (share) room.others.at(-1)!.take(share as S, -Infinity)
        }
        done(room)
      }
    }
    socket.onclose = () => { if (room) room.lost(); else fail(new Error(`Could not connect to ${url.host}`)) }
  })
}

/** Between tabs of the same browser. Everybody hears everybody, so nobody has to be the server. */
async function nearby<M, S extends object>(name: string, own: string): Promise<Room<M, S>> {
  const air = new BroadcastChannel(`glyde:${name}`)
  // Whoever came first has the smaller number, as with the server.
  const id = Date.now() * 1000 + Math.floor(Math.random() * 1000)
  let last: Wire | null = null
  const tell = (wire: object) => air.postMessage(JSON.stringify(wire))
  const room = new Room<M, S>(new Guest<S>(id, own), (w) => {
    const wire = { ...w, from: id } as Wire
    if (wire.t === 'share') last = wire
    tell(wire)
  }, () => { tell({ t: 'out', id }); air.close() })
  air.onmessage = ({ data }) => {
    const wire = JSON.parse(data as string) as Wire & { new?: boolean }
    if (wire.t === 'say' && wire.to !== undefined && wire.to !== id) return
    room.take(wire)
    if (wire.t === 'in' && wire.new) { tell({ t: 'in', id, name: own }); if (last) tell(last) }
  }
  // A tab that closes says nothing by itself.
  globalThis.addEventListener?.('pagehide', () => room.leave(), { once: true })
  tell({ t: 'in', id, name: own, new: true })
  await new Promise((r) => setTimeout(r, 150))
  return room
}

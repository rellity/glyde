// The server for `join`: passes on what players say to the others in the same room. It keeps
// nothing but who is there and what they shared last, and it forgets that when they leave.

import type { ServerWebSocket } from 'bun'

interface Guest { id: number; name: string; room: string; share?: unknown; budget: number; asked: number }
export interface RelayOptions {
  /** 0 takes any that is free. */
  port?: number
  /** How many can be in one room. */
  guests?: number
  rooms?: number
}
/** Anybody can connect, so everything has a limit. */
const LARGEST = 64 * 1024, PER_SECOND = 100, BURST = 300, WAITING = 4 * 1024 * 1024

export function relay({ port = 8080, guests = 16, rooms: most = 1000 }: RelayOptions = {}) {
  const rooms = new Map<string, Set<ServerWebSocket<Guest>>>()
  let last = 0
  const tell = (ws: ServerWebSocket<Guest>, wire: object) => {
    // Somebody who does not read would fill the memory.
    if (ws.getBufferedAmount() > WAITING) ws.close(1008, 'too slow')
    else ws.send(JSON.stringify(wire))
  }
  const server = Bun.serve<Guest>({
    port,
    fetch(request, server) {
      const url = new URL(request.url), room = url.pathname.slice(1)
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response(`glyde relay: ${rooms.size} rooms\n`)
      if (!/^[\w-]{1,64}$/.test(room)) return new Response('The name of a room has letters, digits, - and _', { status: 400 })
      const name = (url.searchParams.get('name') ?? 'Guest').replace(/[\p{C}]/gu, '').slice(0, 32) || 'Guest'
      return server.upgrade(request, { data: { id: 0, name, room, budget: BURST, asked: performance.now() } }) ? undefined : new Response('This is for games', { status: 400 })
    },
    websocket: {
      maxPayloadLength: LARGEST,
      idleTimeout: 60,
      open(ws) {
        const { data } = ws, room = rooms.get(data.room) ?? new Set()
        if (room.size >= guests || (!room.size && rooms.size >= most)) { tell(ws, { t: 'full' }); ws.close(); return }
        data.id = ++last
        tell(ws, { t: 'hello', you: data.id, all: [...room].map(({ data: { id, name, share } }) => ({ id, name, share })) })
        for (const other of room) tell(other, { t: 'in', id: data.id, name: data.name })
        rooms.set(data.room, room.add(ws))
      },
      message(ws, text) {
        const { data } = ws, now = performance.now(), room = rooms.get(data.room)
        if (!room?.has(ws)) return
        data.budget = Math.min(BURST, data.budget + (now - data.asked) / 1000 * PER_SECOND) - 1
        data.asked = now
        if (data.budget < 0) { ws.close(1008, 'too many messages'); return }
        let wire: any
        try { wire = JSON.parse(String(text)) } catch { wire = null }
        // `from` is always ours: nobody can speak for somebody else.
        if (wire?.t === 'say') { for (const other of room) if (other !== ws && (wire.to === undefined || wire.to === other.data.id)) tell(other, { t: 'say', m: wire.m, from: data.id }) }
        else if (wire?.t === 'share' && wire.s && typeof wire.s === 'object') {
          data.share = wire.s
          for (const other of room) if (other !== ws) tell(other, { t: 'share', s: wire.s, at: wire.at, jump: wire.jump, from: data.id })
        } else ws.close(1008, 'not from a game')
      },
      close(ws) {
        const { data } = ws, room = rooms.get(data.room)
        if (!room?.delete(ws)) return
        if (!room.size) rooms.delete(data.room)
        for (const other of room) tell(other, { t: 'out', id: data.id })
      },
    },
  })
  return server
}

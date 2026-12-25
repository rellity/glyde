// Stands between games and the panels that look at them. Several can be open: a
// tab, a phone, a window of Windows. A panel looks at one of them.

export interface Peer { as: 'game' | 'tools'; id: number; what: string; /** Which game a panel looks at. */ game: number }
type Socket = Bun.ServerWebSocket<Peer>

export interface Link {
  handlers: Bun.WebSocketHandler<Peer>
  join(request: Request, server: Bun.Server<Peer>): Response | undefined
  /** Tells all games that there is new code. Pages hear it in another way, which works before they have loaded. */
  tell(news: { code: number }): void
}

export function makeLink(): Link {
  const games = new Map<number, Socket>(), panels = new Set<Socket>()
  let next = 1
  /** A game only works for the tools while somebody looks. */
  const watched = (id: number) => { games.get(id)?.send(JSON.stringify({ tools: [...panels].some((p) => p.data.game === id) })) }
  const look = (p: Socket, id: number) => {
    const before = p.data.game
    p.data.game = id
    if (before !== id) watched(before)
    watched(id)
  }
  const list = () => {
    const all = [...games].map(([id, g]) => ({ id, what: g.data.what }))
    for (const p of panels) {
      // The one that was opened last is usually meant.
      if (!games.has(p.data.game) && all.length) look(p, all.at(-1)!.id)
      p.send(JSON.stringify({ games: all, game: p.data.game }))
    }
  }
  return { tell(news) { for (const g of games.values()) g.send(JSON.stringify(news)) }, join(request, server) {
    // Another page in the same browser could reach this too. It has no business here.
    const from = request.headers.get('origin'), ask = new URL(request.url).searchParams
    if (from && new URL(from).host !== request.headers.get('host')) return new Response('Not from there', { status: 403 })
    const as = ask.get('as') === 'game' ? 'game' : 'tools'
    return server.upgrade(request, { data: { as, id: 0, what: (ask.get('what') ?? '').slice(0, 40), game: 0 } }) ? undefined : new Response('Only for sockets', { status: 400 })
  }, handlers: {
    open(s) {
      if (s.data.as === 'game') games.set((s.data.id = next++), s)
      else panels.add(s)
      list()
    },
    message(s, text) {
      if (s.data.as === 'game') { for (const p of panels) if (p.data.game === s.data.id) p.send(text); return }
      let choice: unknown
      try { choice = JSON.parse(String(text)).game } catch { return }
      if (typeof choice === 'number') { look(s, choice); list() }
      else games.get(s.data.game)?.send(text)
    },
    close(s) {
      if (s.data.as === 'game') games.delete(s.data.id)
      else { panels.delete(s); watched(s.data.game) }
      list()
    },
  } }
}

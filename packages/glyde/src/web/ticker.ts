/**
 * Goes on in a hidden tab, where browsers draw no frames and let the timers of
 * a page run once a second, later once a minute. Timers of a worker keep their pace.
 */
export class Ticker {
  private worker: Worker | null = null
  private timer = 0
  constructor(private tick: () => void) {}

  run(on: boolean): void {
    if (on === (this.worker !== null || this.timer !== 0)) return
    if (!on) {
      this.worker?.terminate()
      this.worker = null
      clearInterval(this.timer)
      this.timer = 0
      return
    }
    const slowly = () => { this.worker = null; this.timer = window.setInterval(this.tick, 50) }
    try {
      const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' }))
      const worker = (this.worker = new Worker(url))
      URL.revokeObjectURL(url)
      worker.onmessage = () => { if (this.worker === worker) this.tick() }
      // Some pages do not allow workers. The game then catches up in larger jumps.
      worker.onerror = () => { if (this.worker === worker) slowly() }
    } catch { slowly() }
  }
}

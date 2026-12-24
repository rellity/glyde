/** A pointer in world coordinates, with its place on screen as well. */
export interface Pointer { id: number; x: number; y: number; screenX: number; screenY: number; button: number }

/** Keyboard state, by physical key: `KeyW`, `Space`, `ArrowLeft`. */
export class Input {
  private held = new Set<string>()
  private edges = new Set<string>()

  /** Is the key held? */
  down(code: string): boolean { return this.held.has(code) }
  /** Did the key go down since the last simulation step? */
  pressed(code: string): boolean { return this.edges.has(code) }
  /** -1, 0 or 1 from two keys, for example `axis('ArrowLeft', 'ArrowRight')`. */
  axis(negative: string, positive: string): number { return Number(this.down(positive)) - Number(this.down(negative)) }

  press(code: string): void {
    if (!this.held.has(code)) this.edges.add(code)
    this.held.add(code)
  }
  release(code: string): void { this.held.delete(code) }
  clear(): void { this.held.clear(); this.edges.clear() }
  /** Edges last until a step has seen them, even if some frames have no step. */
  endStep(): void { this.edges.clear() }
}

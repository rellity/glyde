// A game that was built as an Android app is a page too, and the app around it
// does what a page cannot. The other side is tool/android/Game.java.

import type { PadState } from '../input'

interface App {
  quit(): void
  /** Among the pictures of the player. Returns where, or null. */
  save(name: string, type: string, base64: string): string | null
  /** With the number of a gamepad. */
  rumble(pad: number, strength: number, milliseconds: number): void
}
interface Page {
  glydeApp?: App
  /** The app calls these. */
  glydePads?(all: number[][]): void
  glydeBack?(): void
}
const page = globalThis as Page

/** Not there in a browser. */
export const app: App | undefined = page.glydeApp

/** Gamepads, with the number that the app knows them by. */
export let appPads: (PadState & { id: number })[] = []

export function listenToApp(changed: () => void): void {
  page.glydePads = (all) => {
    appPads = all.map(([id, ...values]) => ({ id, buttons: values.slice(0, -4), axes: values.slice(-4) }))
    changed()
  }
  page.glydeBack = () => {
    const press = (type: string) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent(type, { code: 'Escape', key: 'Escape', bubbles: true, cancelable: true }))
    press('keydown')
    press('keyup')
  }
}

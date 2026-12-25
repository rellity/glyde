// How a phone is held, from the sensor that feels where down is.

/** What the game gets: where down is on the screen, and how hard the phone is shaken. */
export type Felt = (x: number, y: number, shake: number) => void
interface Force { x: number | null; y: number | null; z: number | null }

const G = 9.81
/** iPhones and iPads tell everything the other way around. iPads say that they are Macs. */
const turned = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/**
 * From the axes of the phone to those of the picture, which turns when the phone is held another way.
 * `angle` is how far it has. 1 is straight down, and 0 is level.
 */
export function downOn({ x, y }: { x: number; y: number }, angle: number): { x: number; y: number } {
  // The sensor feels what holds the phone, which is up. And its y goes up, while that of the screen goes down.
  const dx = -x / G, dy = y / G, a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a)
  return { x: dx * c + dy * s, y: dy * c - dx * s }
}

/** False if there is no sensor, or if the player says no. */
export async function feel(felt: Felt, signal: AbortSignal): Promise<boolean> {
  if (typeof DeviceMotionEvent === 'undefined') return false
  // Only on iPhones, and only right after a touch.
  const ask = (DeviceMotionEvent as unknown as { requestPermission?(): Promise<string> }).requestPermission
  try { if (ask && await ask.call(DeviceMotionEvent) !== 'granted') return false } catch { return false }
  const sign = turned() ? -1 : 1
  let slow: { x: number; y: number; z: number } | null = null
  return new Promise((resolve) => {
    // Computers have the event, but nothing ever comes, or one without numbers.
    const late = setTimeout(() => resolve(false), 1000)
    signal.addEventListener('abort', () => { clearTimeout(late); resolve(false) })
    window.addEventListener('devicemotion', ({ accelerationIncludingGravity: all, acceleration: own }: { accelerationIncludingGravity: Force | null; acceleration: Force | null }) => {
      if (all?.x == null || all.y == null || all.z == null) return
      const now = { x: all.x * sign, y: all.y * sign, z: all.z * sign }
      // Without the better sensor, what changes slowly has to be the weight.
      const weight = own?.x != null && own.y != null && own.z != null ? { x: now.x - own.x * sign, y: now.y - own.y * sign, z: now.z - own.z * sign } : now
      slow = slow ? { x: slow.x + (weight.x - slow.x) * 0.3, y: slow.y + (weight.y - slow.y) * 0.3, z: slow.z + (weight.z - slow.z) * 0.3 } : weight
      const down = downOn(slow, screen.orientation?.angle ?? 0)
      felt(down.x, down.y, Math.hypot(now.x - slow.x, now.y - slow.y, now.z - slow.z))
      clearTimeout(late)
      resolve(true)
    }, { signal })
  })
}

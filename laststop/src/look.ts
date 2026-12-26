import { alpha, clamp, hash, mix, noise, shader, smoothstep, type Pen } from 'glyde'
import { kindOf, type KindId } from './people'

export const INK = '#15110f', DARK = '#211b18', PANEL = '#2c2420', RAISED = '#3d322b', LINE = '#57473b'
export const PAPER = '#eadcbc', DIM = '#b5a384', AMBER = '#f2a93b', RED = '#d6533a', GREEN = '#86b362', TEAL = '#6fb0a3'

/** Light that gets weaker towards the edge. */
export const pool = shader(({ x, y, color, opacity }) => {
  const far = Math.hypot(x - 0.5, y - 0.5) * 2
  return alpha(color, opacity * (1 - smoothstep(0, 1, far)))
})
/** Old tiles, some of them missing, with the damp of 23 years. `color` is what they were. */
export const tiles = shader(({ x, y, width, height, color, value }) => {
  const u = x * width / value, v = y * height / (value * 0.5)
  const row = Math.floor(v), shift = u + (row - Math.floor(row / 2) * 2) * 0.5
  const own = hash(Math.floor(shift), row)
  const fx = shift - Math.floor(shift), fy = v - row
  const gap = smoothstep(0, 0.05, fx) * smoothstep(1, 0.95, fx) * smoothstep(0, 0.1, fy) * smoothstep(1, 0.9, fy)
  const damp = noise(x * width / 90, y * height / 60)
  const face = mix(color, '#1a1613', clamp(own * 0.35 + damp * 0.5 - 0.1))
  const whole = own > 0.93 ? mix('#2a231f', face, 0.25) : mix(face, '#ffffff', smoothstep(0.75, 0.95, 1 - fy) * 0.1)
  return mix('#1a1512', whole, gap)
})
/** Planks. */
export const wood = shader(({ x, y, width, height, color }) => {
  const u = x * width, v = y * height
  const grain = noise(u / 60, v / 3.5) * 0.6 + noise(u / 14, v / 1.4) * 0.4
  return mix(color, '#1a120d', grain * 0.55)
})
/** Static, as on a screen without a picture, for dirt on glass and dust in the air. */
export const dust = shader(({ x, y, width, height, time, color, opacity }) => {
  const a = noise(x * width / 40 + time * 0.1, y * height / 40 - time * 0.06), b = noise(x * width / 13 - time * 0.15, y * height / 13)
  return alpha(color, opacity * smoothstep(0.45, 1, a * 0.7 + b * 0.4))
})

const SKIN = ['#e2b08c', '#c98f68', '#9a6545', '#a9c07a', '#6e4630', '#f0c9a8']
const HAIR = ['#2d211b', '#6d4326', '#a9772f', '#8a8378', '#7a2f1f', '#1b1a1f']
/** Somebody from the waist up, in about 200 by 260, standing on 0, 0. `mood` goes from -1, angry, to 1. */
export function person(g: Pen, kind: KindId, seed: number, time: number, mood = 0, ill = false): void {
  const look = kindOf(kind).look, small = look.small ? 0.74 : 1
  const pick = (n: number, k: number) => Math.floor(((seed * (k * 7 + 3)) % 997) / 997 * n)
  const skin = ill ? mix(SKIN[look.skin ?? pick(6, 1)] as '#fff', '#b9c48a', 0.45) : SKIN[look.skin ?? [0, 1, 2, 4, 5][pick(5, 1)]] as `#${string}`
  const hair = HAIR[pick(6, 2)] as `#${string}`, coat = look.coat as `#${string}`, dark = mix(coat, INK, 0.45), light = mix(coat, '#ffe9c0', 0.22)
  const breath = Math.sin(time * 1.7 + seed) * 1.6, lean = Math.sin(time * 0.6 + seed * 2) * 0.012
  const blink = (time * 0.37 + seed * 0.13) % 1 < 0.035
  g.at({ scale: small, rotation: lean }, (g) => {
    const y = breath
    // Coat
    g.polygon([-88, 4, -80, -78 + y, -46, -112 + y, 46, -112 + y, 80, -78 + y, 88, 4], coat, { to: dark })
    g.polygon([-88, 4, -80, -78 + y, -62, -96 + y, -58, 4], light)
    g.line([-30, -108 + y, -8, -50 + y, -6, 4], dark, { width: 5 })
    g.line([30, -108 + y, 8, -50 + y, 6, 4], dark, { width: 5 })
    g.polygon([-28, -110 + y, 0, -66 + y, 28, -110 + y], mix(coat, PAPER, 0.5))
    if (look.extra === 'apron') { g.polygon([-40, 4, -34, -72 + y, 34, -72 + y, 40, 4], '#e4dcc8', { to: '#a99f8a' }); g.line([-34, -72 + y, -30, -108 + y], '#a99f8a', { width: 5 }); g.line([34, -72 + y, 30, -108 + y], '#a99f8a', { width: 5 }); g.circle(14, -30, 7, '#8a5a4455') }
    if (look.extra === 'badge') { g.circle(-46, -72 + y, 8, AMBER); g.circle(-46, -72 + y, 4, dark) }
    for (const by of [-40, -14]) g.circle(0, by + y / 2, 3.2, look.extra === 'apron' ? '#a99f8a' : dark)
    // Neck and head
    g.rect(0, -116 + y, 30, 30, mix(skin, INK, 0.3), { radius: 6 })
    if (look.head === 'hood') g.polygon([-54, -108 + y, -56, -170 + y, -34, -214 + y, 0, -226 + y, 34, -214 + y, 56, -170 + y, 54, -108 + y], dark)
    if (look.head === 'hair' || look.head === 'scarf') g.rect(0, -162 + y, 84, look.head === 'hair' ? 96 : 100, look.head === 'hair' ? hair : dark, { radius: 40 })
    if (look.head === 'veil') g.polygon([-60, -100 + y, -46, -206 + y, 0, -228 + y, 46, -206 + y, 60, -100 + y], dark)
    const wide = 60 + pick(3, 4) * 5
    g.rect(0, -158 + y, wide, 82, skin, { radius: wide / 2.2 })
    g.rect(wide / 4, -158 + y, wide / 2, 82, alpha(mix(skin, INK, 0.5), 0.28), { radius: wide / 4 })
    for (const s of [-1, 1]) if (look.head !== 'hood' && look.head !== 'scarf' && look.head !== 'veil') g.circle(s * wide / 2, -154 + y, 8, mix(skin, INK, 0.12))
    // Face
    const eye = 13 + pick(3, 5), brow = -174 + y
    for (const s of [-1, 1]) {
      if (blink) g.line([s * eye - 5, -160 + y, s * eye + 5, -160 + y], INK, { width: 2.4 })
      else { g.circle(s * eye, -160 + y, 5.4, kind === 'glowling' ? '#e9ffb0' : '#f6efe0'); g.circle(s * eye + Math.sin(time * 0.8 + seed) * 1.6, -160 + y, 2.8, kind === 'glowling' ? '#5a8a20' : INK) }
      g.line([s * (eye - 8), brow - mood * 2 + (mood < 0 ? -mood * 5 : 0), s * (eye + 8), brow - mood * 2 - (mood < 0 ? -mood * 3 : 0)], mix(hair, INK, 0.3), { width: 4 })
    }
    g.line([0, -156 + y, 5, -144 + y, -2, -142 + y], mix(skin, INK, 0.4), { width: 2.6 })
    if (look.head === 'mask') { g.polygon([-32, -150 + y, 32, -150 + y, 26, -118 + y, 0, -110 + y, -26, -118 + y], '#25262e'); g.line([-32, -148 + y, 32, -148 + y], '#4a4c5a', { width: 3 }) }
    else g.line([-10, -130 + y - mood * 3, 0, -130 + y + mood * 3, 10, -130 + y - mood * 3], mix(skin, '#5a1f18', 0.7), { width: 3.2 })
    if (look.extra === 'beard') g.polygon([-32, -146 + y, -14, -136 + y, 14, -136 + y, 32, -146 + y, 22, -108 + y, 0, -96 + y, -22, -108 + y], '#b8b1a4')
    if (look.extra === 'pipe') { g.line([8, -128 + y, 34, -120 + y], '#4a2f1f', { width: 5 }); g.rect(36, -126 + y, 11, 15, '#4a2f1f', { radius: 3 }); g.circle(38 + Math.sin(time * 2) * 4, -146 + y - (time * 14 % 26), 6, '#ffffff22') }
    if (ill) { g.circle(-20, -146 + y, 7, '#d6533a44'); g.circle(20, -146 + y, 7, '#d6533a44') }
    // What is on it
    if (look.head === 'cap') { g.polygon([-38, -180 + y, -34, -206 + y, 0, -214 + y, 34, -206 + y, 38, -180 + y], dark); g.polygon([-40, -182 + y, 4, -184 + y, 52, -174 + y, 50, -168 + y, -40, -174 + y], mix(dark, INK, 0.4)) }
    if (look.head === 'helmet') { g.polygon([-42, -170 + y, -40, -200 + y, -18, -218 + y, 18, -218 + y, 40, -200 + y, 42, -170 + y], '#6d7883', { to: '#3f474f' }); g.line([-44, -172 + y, 44, -172 + y], '#2c3238', { width: 7 }); g.circle(0, -196 + y, 8, '#fff3c4'); g.circle(0, -196 + y, 5, '#ffffff') }
    if (look.head === 'hat') { g.rect(0, -188 + y, 104, 9, INK, { radius: 4 }); g.polygon([-32, -190 + y, -28, -222 + y, 28, -222 + y, 32, -190 + y], mix(coat, INK, 0.6)); g.line([-32, -195 + y, 32, -195 + y], coat, { width: 6 }) }
    if (look.head === 'hair') g.polygon([-36, -168 + y, -34, -196 + y, 0, -206 + y, 34, -196 + y, 36, -168 + y, 18, -186 + y, -8, -182 + y], hair)
    if (look.head === 'scarf') { g.polygon([-40, -170 + y, -34, -200 + y, 0, -210 + y, 34, -200 + y, 40, -170 + y, 0, -184 + y], coat); g.line([-38, -174 + y, 0, -188 + y, 38, -174 + y], light, { width: 4 }) }
    if (look.head === 'hood') g.line([-40, -120 + y, -42, -168 + y, -24, -200 + y, 0, -206 + y, 24, -200 + y, 42, -168 + y, 40, -120 + y], coat, { width: 10 })
    if (look.head === 'veil') { g.line([-44, -120 + y, -38, -186 + y, 0, -204 + y, 38, -186 + y, 44, -120 + y], coat, { width: 8 }); g.circle(0, -192 + y, 6, '#c6ff5a'); g.circle(0, -192 + y, 13, '#c6ff5a33') }
    if (look.extra === 'goggles') { g.line([-40, -192 + y, 40, -192 + y], '#1b1512', { width: 6 }); for (const s of [-1, 1]) { g.circle(s * 15, -192 + y, 12, '#7c6a4a'); g.circle(s * 15, -192 + y, 8, '#2b4a4a'); g.circle(s * 15 - 3, -195 + y, 2.4, '#d6fff2') } }
  })
}
/** Those who do not come to trade. */
export function stranger(g: Pen, face: string, time: number): void {
  if (face === 'warden') return person(g, 'guard', 41, time, -0.6)
  if (face === 'boss') {
    person(g, 'gambler', 77, time, 0.7)
    g.at({ y: Math.sin(time * 1.7 + 77) * 1.6 }, (g) => { g.line([-30, -100, -12, -64, 12, -64, 30, -100], RED, { width: 7 }); g.circle(0, -62, 5, AMBER) })
    return
  }
  if (face === 'robber') {
    person(g, 'smuggler', 13, time, -1)
    g.at({ x: 82, y: -60, rotation: 0.35 + Math.sin(time * 9) * 0.02 }, (g) => { g.rect(0, -60, 11, 130, '#7c848a', { radius: 4, to: '#4a5055' }); g.rect(0, -122, 20, 14, '#5c6469', { radius: 3 }); g.circle(0, 0, 14, '#c98f68') })
    return
  }
  if (face === 'stranger') return person(g, 'mother', 205, time, -0.4, true)
  if (face === 'dogs') for (const [x, s, k] of [[-84, 0.8, 1], [84, 0.85, 2], [0, 1.1, 3]]) g.at({ x, scale: s, y: Math.sin(time * 5 + k) * 1.5 }, (g) => {
    g.polygon([-46, 4, -38, -60, 38, -60, 46, 4], '#3a302b')
    g.polygon([-36, -58, -30, -104, -40, -134, -14, -112, 14, -112, 40, -134, 30, -104, 36, -58, 14, -34, -14, -34], '#54463d', { to: '#2f2621' })
    for (const e of [-1, 1]) { g.circle(e * 15, -86, 6, '#ffd65a55'); g.circle(e * 15, -86, 3.4, '#ffd65a') }
    g.polygon([-14, -58, 14, -58, 10, -36, -10, -36], '#1b1512')
    for (const t of [-9, -3, 3, 9]) g.polygon([t - 2.4, -57, t + 2.4, -57, t, -49], '#efe6d0')
    g.circle(0, -62, 6, '#120e0c')
  })
}

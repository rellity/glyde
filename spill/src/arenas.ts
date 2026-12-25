/** Everything is measured from the middle of the floor. */
export const WIDTH = 640, HEIGHT = 384

export type Rect = readonly [x: number, y: number, width: number, height: number]
export interface Arena {
  name: string
  about: string
  walls: readonly Rect[]
  /** Pairs of holes: in at one, out at the other. */
  pipes: readonly (readonly [readonly [number, number], readonly [number, number]])[]
  /** Only lamps show what is there. */
  dark: boolean
  /** Somebody keeps this place clean. */
  sweeper: boolean
}

const mirrored = (...walls: Rect[]): Rect[] => walls.flatMap(([x, y, w, h]) => (x || y ? [[x, y, w, h], [-x, -y, w, h]] as Rect[] : [[x, y, w, h] as Rect]))

export const ARENAS: readonly Arena[] = [
  { name: 'The court', about: 'The sweeper wipes away whatever is under it.', walls: mirrored([0, 0, 92, 24], [-190, -84, 24, 96], [120, -112, 110, 24]), pipes: [], dark: false, sweeper: true },
  {
    name: 'The pipes', about: 'Roll into a pipe. You come out of the other one with a splash.', dark: false, sweeper: false,
    walls: mirrored([-106, 0, 24, 220], [0, -120, 92, 24], [-232, 0, 84, 24]),
    pipes: [[[-278, -150], [278, 150]], [[-278, 150], [278, -150]], [[0, -52], [0, 52]]],
  },
  { name: 'The cellar', about: 'The light is broken, but you have a lamp.', walls: mirrored([0, 0, 24, 150], [-150, -70, 110, 24], [-150, 110, 24, 76], [-262, 36, 60, 24]), pipes: [], dark: true, sweeper: false },
]

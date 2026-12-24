# glyde

A small 2D game engine. The same game runs in browsers, on WebGPU, and as a Windows program that calls Direct3D 11
itself, with no browser inside. On the web the UI is as good as a page's: find in page, focus, typing and screen readers
work, although the GPU draws everything.

**[Documentation](https://rellity.github.io/glyde/)**, made with glyde itself, with live examples. Also there:
[a turn-based battle](https://rellity.github.io/glyde/battle/), [Last Light](https://rellity.github.io/glyde/lastlight/), a small game with menus,
[Ember](https://rellity.github.io/glyde/platformer/), a platformer, [Night Shift](https://rellity.github.io/glyde/nightshift/), a stealth game,
[First Snow](https://rellity.github.io/glyde/firstsnow/), a hunting game seen at an angle, and [a sandbox](https://rellity.github.io/glyde/sandbox/).

```ts
// src/main.ts
import type { Game, Window } from 'glyde'
import { Sandbox } from './sandbox'

export default class MyGame implements Window {
  title = 'My game'

  main(game: Game) {
    game.go(Sandbox)
  }
}
```

```sh
glyde web .                 # play it in a browser; reloads when a file changes
glyde build web .           # dist/web
glyde build native .        # dist/<folder>.exe, from any system
glyde native .              # on Windows: open it in a window straight away
```

The folder can be any relative path, also outside of this one: `bunx glyde web ../mygame`. Inside of a game it can be left out.
There is nothing to configure, and no HTML page to write. For TypeScript to know image and sound files, add
`"types": ["glyde/files"]`.

## Menus and saving

```ts
const settings = saved('my-game/settings', { sound: 0.8, shake: true })   // a signal that outlives the game

class Level extends Scene {
  keyDown(code: string) { if (code === 'Escape') this.paused.value = !this.paused.value }   // also while paused
}
if (game.canQuit) game.quit()                                             // native games
```

`lastlight/` shows all of it: a main menu, options, a pause menu, and a run that can be continued.

## Which tool for what

| You have | Use |
|---|---|
| Many similar things | **ECS**: `Component`, `System` |
| One thing with a lifetime | **Classes**: `Window`, `Scene`, `Entity` |
| A description of a screen | **Functions**: `column`, `text`, `button`, with signals |

## World

```ts
const Fuel = new Component({ amount: 100 })

// Written for one entity, run for all of them, at a fixed rate.
const burn = new System([Fuel], (fuel, { dt, entity }) => {
  fuel.amount -= 10 * dt
  if (fuel.amount <= 0) entity.destroy()
})

class Level extends Scene {
  systems = [new Physics({ gravity: { x: 0, y: 900 } }), burn]
  enter() { this.world.spawn(Transform.with({ y: -200 }), Body.with({ radius: 20 }), circle(20, '#ff8a3d'), Fuel) }
}
```

- The arguments of a system are cursors: use them inside the function, and keep `entity` if you need one for later.
- Anything with `run(world, dt)` can be in `systems`. `world.query()` and `world.store()` give direct access to the arrays.
- `simulate(new Level(), 5)` runs five seconds without a browser. There, and with `new World({ seed: 7 })`, `world.random()` repeats exactly.

## Input

```ts
class Level extends Scene {
  actions = { left: ['KeyA', 'StickLeft'], right: ['KeyD', 'StickRight'], jump: ['Space', 'PadA'] }   // or a signal, for keys that players change
  step() { if (this.input.pressed('jump', 0.1)) this.jump(this.input.axis('left', 'right')) }         // also up to 0.1 s ago
}
```

A gamepad also moves through every menu that has `.arrows()`. `button(…).held(fn)` is for buttons on a touch screen.

## Collisions, tiles and characters

```ts
systems = [new Physics({ gravity: { x: 0, y: 900 } }).touch(Hero, Coin, (hero, coin) => coin.destroy())]

const { layers: { ground }, objects } = tiled(level, sheet)      // a map of the Tiled editor, or TileMap.fromText([...])
this.world.spawn(Transform, Tiles.with({ map: ground }))
this.world.spawn(Transform, Body.with({ width: 16, height: 16, friction: 0.5 }))
this.world.spawn(Transform, Body.with({ radius: 8, mass: 0, sensor: true }), Coin)

const mover = new Mover(hero)                                    // stops at walls, rides on lifts, pushes crates
mover.vy += 900 * dt
if (this.input.pressed('jump') && mover.floor) mover.vy = -320
mover.move(dt)
```

A tile can also be a slope, with the height of its floor at both edges: `kinds: { 7: { slope: [0, 1] } }`, or the property
`slope` with `0,1` in Tiled. Characters walk on them, balls roll.

```ts
const hit = ray(world, guard, thief, { hits: walls })    // { entity, x, y, normal, distance }, or null if nothing is between them
const way = path(map, from, to, { size: 14 })            // corners on the way around walls, or null
```

## Camera and particles

```ts
this.camera.follow(hero, { smooth: 0.1, ahead: 0.3 })
this.camera.limits = ground.bounds
this.camera.shake(6, 0.3)

const dust = new Particles({ life: [0.2, 0.5], size: 6, sizeTo: 0 })   // goes into `systems`
dust.burst(x, y, 20)
```

## Light, trails and transitions

```ts
this.game?.go(Level, fade())                     // also wipe(angle), iris({ at: hero }), or transition(yourShader)
world.spawn(Transform, circle(20, '#ffb52e', { glow: true }))                  // adds light. Sprites and particles can too
world.spawn(Transform, line([0, 0, 40, 10, 80, 0], '#fff', { width: 3 }))
hero.add(Trail.with({ seconds: 0.3, width: 10 }))                              // with `trails` in `systems`
world.spawn(Transform, Backdrop.with({ sheet: hills, follow: 0.3, repeat: 'x' }))   // far away
```

## Worlds seen at an angle

```ts
class Valley extends Scene {
  view = isometric({ tile: 32, width: 64, height: 32, level: 48 })      // the game still counts flat; only the picture is tilted
  land = new Land({ kinds, sheet, columns: 192, rows: 192, levels: 3, piece })   // `piece` makes a part when somebody comes near
}
land.ground(4, 7, 'grass').wall(4, 7, 'north', 'logs').put(5, 7, 'table').stairs(6, 3, 'east', 'steps')
land.follow = hero                                                      // roofs open and walls are cut when they walk in
land.sky = '#4a5a90'; hero.add(Light.with({ radius: 160 }))             // light stops at walls
land.sight = { from: hero, looks: angle }                               // the rest is dim, and what has `Seen` disappears there
const way = land.path(from, { ...to, level: 1 }, { size: 18 })          // over the stairs
const save = land.save(); land.load(save)                               // only what is different from what `piece` makes
```

## Worlds with depth (an experiment)

`perspective` is another `view`. The game still counts flat, with `x`, `y` and `rotation`, so physics, rays, paths and scripts stay the same. Only the picture has depth.

```ts
const pine = Mesh.join(Mesh.tube(4, 14, '#4a3326'), Mesh.cone(22, 60, '#24503f').move(0, 0, 12))

class Forest extends Scene {
  view = perspective({ away: 175, down: 0.3, ground: (x, y) => Math.sin(x / 200) * 20, sun: { from: 1, high: 0.6 } })
  hero = this.world.spawn(Transform, Model.with({ mesh: Mesh.box(10, 14, 40, '#2f6b4f') }))
  enter() {
    this.world.spawn(Transform.with({ x: 90 }), Model.with({ mesh: pine, clears: 44 }))   // fades when it is in the way
    this.world.spawn(Transform.with({ x: 40, up: 30 }), Light.with({ radius: 160 }))
    this.camera.follow(this.hero)
  }
  update(dt: number) { this.view.looks += this.input.axis('left', 'right') * dt }         // away = 0 looks through their eyes
}
```

`Lens` works on it, and `Label` stands at its entity. Not there yet: sprites, particles and `Land` in such a scene, and shadows from lamps. Lanterns (`bun run lanterns`) is a small walk made with it.

### Models from files

Import a `.glb`, which Blender and most others can write, and which most free models come as.

```ts
import robot from './robot.glb'

class Yard extends Scene {
  assets = [robot.tall(50)]          // 50 units high. Files count in meters, so without this it would be tiny
  systems = [animate]
  view = perspective()
  hero = this.world.spawn(Transform, Model.with({ mesh: robot.mesh }), Animated.with({ clip: robot.clips.Idle }))
  enter() {
    this.hero.spawn(Transform, Held.with({ joint: 'Hand.R' }), Model.with({ mesh: Mesh.ball(3) }))   // moves with the hand
  }
  step() {
    this.hero.get(Animated).clip = this.input.down('up') ? robot.clips.Running : robot.clips.Idle     // moves over in 0.2 seconds, see `fade`
  }
}
```

- `clips` has the names of the file. A wrong one says which there are. `robot.clips.Jump.once` stops at its end, and `seconds` is how long it is.
- Colors, pictures, see-through parts, both-sided and shining surfaces are read. Shiny metal, normal maps and faces that change by morph targets are not.
- The front of the file, +Z, is where `rotation` points.
- Mistakes are found by the build: compressed files (Draco, meshopt) have to be exported without that. Pictures inside may be PNG or JPEG.

## When something goes wrong

An error in a step ends the scene and shows a screen that says what happened, with a button to start again. While you develop,
F2 shows what collides and how long frames take.

## When the player leaves

In another tab or minimized, a scene stops and is silent. `pauseWhen = 'unfocused'` also stops it behind another window, and
`pauseWhen = 'never'` keeps it going by the real clock, for games that others play at the same time. `away()` is called when the
player leaves, and `back(missed)` when they return, with the seconds that went by without the game.

## While it loads

The page of a web build starts with a small animation, without waiting for scripts, and native builds draw the same one. Give
your `Window` a method `splash() { return '#101a6b' }` for another color, or let it just `return` to leave it out. Return a
scene class to play an intro of your own: it is over when the scripts it started have ended and the first scene is loaded. A
key or a click skips either.

In a browser, the usual animation is there until your scene has loaded. Put `@web` on the `ui()` of that scene to have its
interface there instead, as HTML in the page:

```ts
import { web } from 'glyde/web'

class Intro extends Scene {
  @web
  ui() { return text('My Studio', { size: 40 }) }
}
```

With a function, `@web(page)`, browsers show what `page(scene)` returns, and `ui()` is for native builds.

## Sprites

```ts
import heroPng from './hero.png'
const hero = new Sheet(heroPng, { frameWidth: 32, frameHeight: 32 })  // pixel art stays crisp; `smooth: true` for photos
const walk = clip([0, 1, 2, 1], 8)                                    // frames, frames per second, loop

class Level extends Scene {
  assets = [hero]        // loaded before enter()
  systems = [animate]    // plays clips
  enter() {
    this.world.spawn(Transform, Sprite.with({ sheet: hero, anchorY: 1 }), Animated.with({ clip: walk }))
    this.world.spawn(Transform.with({ y: -40 }), Label.with({ text: '42', size: 20 }))   // text in the world
  }
}
```

`tint`, `flash` (cover with a color), `flip`, `width`, `height` and `z` are on `Sprite`. `z` orders shapes, sprites and
labels together. In the UI, use `image(sheet, style, frame).label('What it shows')`.

## Your own files

```ts
import titleTtf from './title.ttf'                       // .ttf or .otf
import hero from './hero.aseprite'                       // no export needed

const title = new Font(titleTtf)                         // goes into `assets`, like a Sheet
text('Night Shift', { font: title, size: 64 })
column({ fill: slice(panel, 6, { scale: 3 }) }, …)       // corners keep their size, the rest stretches
Sprite.with({ sheet: hero.sheet })
Animated.with({ clip: hero.clips.run })                  // a tag of the drawing
```

## Parents

```ts
const ship = this.world.spawn(Transform, hull)
const gun = ship.spawn(Transform.with({ x: 20 }), barrel)   // x counts from the ship, and turns and grows with it
gun.attachTo(null)                                          // or to another entity
ship.destroy()                                              // takes its children along
worldPlace(gun)                                             // where it really is
```

`scene.overlay` is an entity that stays in the middle of the screen: spawn curtains, flashes and cut-ins on it.
Colors, `z` and the size and angle of a `Label` are not passed on. `Body` and `Tiles` are only for entities without a parent.

## Sound

```ts
import theme from './theme.wav'
const music = new Sound(theme)
const hit = synth(0.2, (t) => Math.sin(t * 900) * Math.exp(-t * 20))   // or made from a formula

assets = [music, hit]                                                  // in the scene
this.audio.play(music, { loop: true, volume: 0.4 })
this.audio.play(hit, { pan: -0.5, rate: 1.2 })                         // returns a Voice with setVolume() and stop(fade)
this.audio.volume.value = 0.5                                          // everything
```

Sounds end with their scene unless they have `keep: true`. Browsers stay silent until the first click or key.

```ts
this.audio.play(steps, { at: guard, reach: 300 })        // quieter and to the side, as the camera hears it. Follows the guard
this.audio.music(chase, { fade: 1.5 })                   // fades over from the last one, and goes on in the next scene
this.input.rumble(0.6, 0.2)                              // strength and seconds, if a gamepad is in use
this.game!.fullscreen.value = true                       // a signal. `game.canFullscreen` is false on iPhones
```

## Scripts

For things that happen in order. `yield` waits, in simulation time, so scripts pause and repeat exactly like systems.

```ts
*strike(target: Entity): Script {
  yield* tween(this.hero.get(Transform), { x: 80 }, 0.3, ease.out)   // run another script, then go on
  yield 0.1                                                          // seconds
  yield () => this.ready.value                                       // until this is true
  yield [this.flash(target), this.shake()]                           // side by side, until all are done
}
this.play(this.strike(slime))                                        // start one; returns a Task with stop()
```

`tween` also fades colors: `tween(shape, { fill: '#fff0' }, 0.2)`. `finally` blocks run when a script is stopped, so that is where to clean up.

## UI

```ts
const Hud = (level: Level) =>
  column(panel, [
    text(() => `Score ${level.score.value}`),             // updates when the signal changes
    text(live(() => `${level.world.count} things`)),      // simulation data, read once per frame
    button(primary, () => level.score.value++, 'Add'),
    when(() => level.score.value > 10, () => text('You win!')),
    each(() => level.items.value, (i) => i.id, (i) => text(() => i.value.name)),
  ])
```

A text can have parts with their own look: `text(['Press ', span('Enter', { weight: 700 })])`. `link(style, 'https://…', 'Read more')`
is a real link in browsers.

UI functions run once. There is no re-rendering. `swap(value, render)` is the exception: it builds its content again for
each new value, for things like menus.

`.arrows()` on a box moves focus between its buttons with the arrow keys, `.autoFocus()` focuses a button when it appears,
and `.active(fn)` tells you when a button is pointed at or focused.

## Styles

Typed objects that merge left to right: `column([panel, { width: 280 }], [...])`. Only text properties are inherited.
Sizes are pixels, `'fit'`, `'grow'` or `'50%'`. `hover`, `press`, `focus` and `disabled` hold overrides, and
`transition` is in seconds. A fill is a color, a `gradient()` or a shader.

## Shaders

A shader is a TypeScript function that gives the color of one pixel. The build compiles it to WGSL for the web and to HLSL for Windows.

```ts
const stripes = shader(({ px, py, time, color }) =>
  fract((px + py) / 24 - time) < 0.5 ? color : '#ffffff')

box({ height: 60, fill: stripes })                    // in the UI
rect(100, 100, '#ffd60a', { shader: stripes })        // in the world
class Level extends Scene { filter = oldTelevision }    // over the finished picture, which it reads with `screen(x, y)`
```

Blur, glow and dark corners need no shader. A `lens` changes the world and leaves the interface sharp:

```ts
class Forest extends Scene { lens = lens({ blur: 6, focus: 0.4, bloom: 0.35, vignette: 0.3 }) }
```

It works with numbers, booleans and colors: `if`, loops, `Math`, `mix`, `noise`, and constants and functions of your own, also from other
files. Anything that cannot work on a GPU is an error that shows the line.

## Web and native

| | `glyde/web` | `glyde/native` |
|---|---|---|
| Graphics | WebGPU | Direct3D 11 |
| Text | Canvas | GDI; emoji have one color |
| Images | anything the browser reads | PNG |
| Sound | anything the browser reads | WAV and `synth` |
| Gamepads | what the browser knows | XInput: Xbox controllers and their like |
| Screen readers, find in page, selecting text, IME | yes | not yet |

Games import only `glyde`. The build adds one platform, and fails if any code of the other ends up in the result.
In native games F11 and Alt+Enter switch to the full screen. `Window.width` and `Window.height` set the size of the window.
The .exe is about 110 MB, nearly all of it Bun's runtime. It is not signed, so Windows may warn about it.

## Commands

```sh
bun install
bun run dev                # the sandbox
bun run battle             # the turn-based battle
bun run lastlight          # a small game with a main menu
bun run platformer         # a platformer with a level from Tiled
bun run nightshift         # a stealth game with drawings of Aseprite
bun run firstsnow          # a hunting game in a tilted world
bun run site               # the documentation
bun run build:native       # battle/dist/battle.exe
bun run build:web          # battle/dist/web
bun run art                # draw the placeholder sprites again
bun test tests
bun run typecheck
CHROME=/path/to/chrome node tests/browser.mjs 1 2          # the sandbox, at these pixel ratios
CHROME=/path/to/chrome node tests/battle.mjs menu          # or wide, phone
CHROME=/path/to/chrome node tests/web.mjs                  # sound and reloading
CHROME=/path/to/chrome node tests/lastlight.mjs            # Last Light; or one part: wide, phone
CHROME=/path/to/chrome node tests/platformer.mjs          # Ember; or one part: wide, phone, crash
CHROME=/path/to/chrome node tests/nightshift.mjs           # Night Shift; or one part: wide, phone
CHROME=/path/to/chrome node tests/firstsnow.mjs            # First Snow; or one part: wide, forest, phone
CHROME=/path/to/chrome node tests/splash.mjs               # the splash, and a hidden tab
CHROME=/path/to/chrome node tests/shader.mjs               # shaders, against the same functions in TypeScript
CHROME=/path/to/chrome node tests/site.mjs                 # the documentation; or one part: wide, phone
```

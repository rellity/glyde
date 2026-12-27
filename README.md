# glyde

A small 2D game engine. The same game runs in browsers, on WebGPU, and as a Windows program on SDL 3,
with no browser inside. On the web the UI is as good as a page's: find in page, focus, typing and screen readers
work, although the GPU draws everything.

It draws, moves, plays sounds and listens. How your code is organised is up to you: classes, plain functions, state that never changes, a
state machine, an ECS. The documentation has [the same small game in eight styles](https://rellity.github.io/glyde/#ways).

**[Documentation](https://rellity.github.io/glyde/)**, made with glyde itself, with live examples. Also there:
[a turn-based battle](https://rellity.github.io/glyde/battle/), [Last Light](https://rellity.github.io/glyde/lastlight/), a small game with menus,
[Ember](https://rellity.github.io/glyde/platformer/), a platformer, [Night Shift](https://rellity.github.io/glyde/nightshift/), a stealth game,
[First Snow](https://rellity.github.io/glyde/firstsnow/), a hunting game seen at an angle, [Overland](https://rellity.github.io/glyde/overland/), a truck with loose cargo, [Spill](https://rellity.github.io/glyde/spill/), a paint fight for one to four, [Last Stop](https://rellity.github.io/glyde/laststop/), a shop under a ruined city where you barter, craft by hand and go out for goods, and [a sandbox](https://rellity.github.io/glyde/sandbox/).

```ts
// src/main.ts
import type { Game, Window } from 'glyde'
import { Sandbox } from './sandbox'

export default class MyGame implements Window {
  main(game: Game) {
    game.go(Sandbox)
  }
}
```

```sh
glyde web .                 # play it in a browser; edits come into the running game
glyde build web .           # dist/web
glyde build native .        # dist/<folder>.exe, from any system
glyde native .              # on Windows: open it in a window straight away
```

The folder can be any relative path, also outside of this one: `bunx glyde web ../mygame`. Inside of a game it can be left out.
While you work, save a file and the running game has the new code: the world, the score and open menus stay. Only after a change to
what is made once, such as `enter()`, does the scene start again. F1 opens tools next to the game: pause and single steps, all
things in the scene with their values to change, the time of each frame, and the log. `/glyde-tools` has them on a page of its own, also for a game
on a phone. `glyde native` does the same on Windows. Nothing of this is in a finished game.

There is no HTML page to write. Everything that is not code is in one file next to `src`, and all of it can be left out:

```ts
// glyde.config.ts
import { defineConfig } from 'glyde/config'

export default defineConfig({
  title: 'My game', description: 'Two words about it.', icon: './icon.png', version: '1.2.0',
  window: { width: 1280, height: 720, minSize: { width: 640, height: 360 } },
  android: { id: 'com.example.mygame', orientation: 'landscape', internet: true },
  define: { API: 'https://example.com' },                     // a name that becomes a value in the code
  server: { port: 3000 },
})
```

It can also export a function: `defineConfig(({ target, dev }) => ({ ... }))`. For TypeScript to know image and sound files, add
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

## Scenes and things

```ts
class Level extends Scene {
  physics = new Physics({ gravity: { x: 0, y: 900 } })
  ball = this.add(new Circle(20, '#ff8a3d', { y: -200 }))        // also Rect, Sprite, Label, Line, Polygon, Tiles, Group …
  body = this.physics.add(this.ball, { radius: 20, bounce: 0.5 })

  step(dt: number) {                                             // 120 times a second
    this.physics.step(dt)                                        // when you want it, and how often
    if (this.ball.y > 400) this.ball.remove()                    // takes its body along
  }
}
```

- Things are plain objects. Extend them, keep them in classes of your own, or have none and draw by hand in `draw(g)`.
- The engine calls only the scene. Before each `step` it moves on what belongs to its own drawing: clips, trails and particles.
- `game.go` takes a class, a scene such as `new Level(3)`, or a function:

```ts
game.go((scene) => {
  let x = 0
  return {
    step(dt) { x += scene.input.axis('left', 'right') * 60 * dt },
    draw(g) { g.circle(x, 0, 8, '#f00') },
    ui: () => text('Hi'),
  }
})
```

- `simulate(Level, 5)` runs five seconds without a browser. `random(7)` makes a dice that repeats exactly, and in tests `random()` does, too.

## Input

```ts
class Level extends Scene {
  actions = { left: ['KeyA', 'StickLeft'], right: ['KeyD', 'StickRight'], jump: ['Space', 'PadA'] }   // or a signal, for keys that players change
  step() { if (this.input.pressed('jump', 0.1)) this.jump(this.input.axis('left', 'right')) }         // also up to 0.1 s ago
}
```

A gamepad also moves through every menu that has `.arrows()`. `button(…).held(fn)` is for buttons on a touch screen.

```ts
for (const player of this.input.players) player.axis('left', 'right')      // each gamepad for itself. Also player.rumble(0.5)
const second = this.input.with({ left: ['ArrowLeft'], right: ['ArrowRight'] })   // two at one keyboard

wheel(p, dy) {}   typed(text) {}   dropped(files, p) {}                     // methods of a scene, like pointerDown
this.game.cursor = 'crosshair'                                              // or 'none', or { sheet, frame, x, y }
await this.game.lockPointer()                                               // movement without an end, as p.dx and p.dy
await this.game.clipboard.write('AB12')
```

## Collisions, tiles and characters

```ts
const physics = new Physics({ gravity: { x: 0, y: 900 } })
physics.touch(Hero, Coin, (hero, coin) => coin.remove())         // classes of yours, a single thing, or a test: (o) => o.kind === 'coin'

const { layers: { ground }, objects } = tiled(level, sheet)      // a map of the Tiled editor, or TileMap.fromText([...])
physics.tiles(this.add(new Tiles(ground)))
physics.add(crate, { width: 16, height: 16, friction: 0.5 })     // anything with x and y
physics.add(coin, { radius: 8, mass: 0, sensor: true })

const mover = new Mover(physics.add(hero, { width: 12, height: 18, mass: 0 }))   // stops at walls, rides on lifts, pushes crates
mover.vy += 900 * dt
if (this.input.pressed('jump') && mover.floor) mover.vy = -320
mover.move(dt)
```

A tile can also be a slope, with the height of its floor at both edges: `kinds: { 7: { slope: [0, 1] } }`, or the property
`slope` with `0,1` in Tiled. Characters walk on them, balls roll.

```ts
const hit = physics.ray(guard, thief, { hits: walls })   // { thing, x, y, normal, distance }, or null if nothing is between them
const way = path(map, from, to, { size: 14 })            // corners on the way around walls, or null
```

### Things that turn, hills and joints

```ts
const points = [0, 0, 200, 20, 400, -40, 800, 0]           // x, y, x, y and so on
physics.ground(points)
this.add(new Polygon(points, '#3a6b45', { deep: 300 }))    // to see it

physics.add(truck, { width: 80, height: 20, mass: 4, turns: true })
physics.add(tyre, { radius: 12, turns: true, friction: 1 })
const wheel = physics.wheel(tyre, truck, { bounce: 4, speed: 20, force: 1500 })
wheel.speed = 0                                            // brake
```

- With `turns` a body can be tilted, and `spin` is how fast. It is a circle, a box, or any shape with up to 8 `points` and no dents.
- `physics.hinge`, `wheel`, `rope`, `spring`, `weld`, `slider`, `pulley` and `gear` take what hangs, and then what it hangs on, or `null` for the world. Each can break, see `breaks` and `physics.broke()`.
- `body.push({ x, y }, at)` hits something at a point. `body.shock` says how hard it was hit in the last step.
- Without any of these, a world has the simpler and older solver, with the same results as ever.

## Files, threads and the web

```ts
await files.write('my-game/slots/1.json', { level: 3 })          // also text and bytes. `saved` is for small things
const slot = await files.json<Slot>('my-game/slots/1.json')      // null if it is not there. Also text, bytes, list, remove

const makeCave = background((seed: number) => cells)             // at the top of a file: runs on another thread
const cave = await makeCave(7)

await fetch(url, { signal: this.untilExit })                     // ends with the scene. Android apps need `android.internet` in glyde.config.ts
```

## Films

```ts
const intro = new Video(introMp4)                // in `assets`. A picture like a Sheet, for sprites, `image()` and `g.image`
intro.play(this.audio, { loop: true })           // also pause(), seek(), time, seconds, done
```

MP4 with H.264 and AAC plays everywhere. On Windows, Media Foundation decodes it.

## Playing together, and tilting

```ts
const room = await join<string, Place>('wss://play.example.com/k7x2', { name: 'Ada', signal: this.untilExit })
room.share({ x, y })                             // in every step: where you are. The others see it move smoothly
for (const { name, shared } of room.others) …
room.send('boom')                                // once and in order. room.hear((message, from) => …)
if (room.host.value) spawnEnemies()              // true for exactly one of them
```

The server for it is `glyde relay --port 8080`. With `local:k7x2`, two tabs of a browser can meet without one.

```ts
if (await this.game.feelMotion()) …              // in a button. Then `this.input.tilt` and `this.input.shake`
```

## Camera and particles

```ts
this.camera.follow(hero, { smooth: 0.1, ahead: 0.3 })
this.camera.limits = ground.bounds
this.camera.shake(6, 0.3)

const dust = new Particles({ life: [0.2, 0.5], size: 6, sizeTo: 0 })
this.add(dust)
dust.burst(x, y, 20)
```

## Drawing by hand

```ts
draw(g: Pen) {                                   // a method of a scene, over the world. Between other things: new Drawing((g) => …, { z })
  g.circle(x, y, 20, '#ff5a3c')                  // also rect, line, polygon, image, mesh, text
  g.curve([0, -40, 26, -8, 0, 40, -26, -8], '#7ac74f', { border: '#1d3b1e', borderWidth: 3 })   // round, through its points
  g.at({ x: 40, rotation: 0.5 }, () => g.rect(0, 0, 10, 10, '#fff'))
  g.mask((m) => m.circle(x, y, 90, '#fff'), () => g.image(map, 0, 0))     // { outside: true } for the rest
  g.blend('multiply', () => g.rect(0, 0, 400, 300, '#6070a0'))            // also 'add', 'screen', 'erase'
}
const floor = new Canvas(1024, 1024)             // a sheet to draw into. What is there stays
floor.draw((g) => g.circle(x, y, 12, '#3c8cff'))
Object.assign(flag, grid(12, 6, (u, v) => [u * 90, v * 50 + Math.sin(u * 6 - time)]))   // `flag` is a Mesh: a bent picture
await (await game.picture()).save('My best round')
```

## Light, trails and transitions

```ts
this.game.go(Level, fade())                      // also wipe(angle), iris({ at: hero }), or transition(yourShader)
this.add(new Circle(20, '#ffb52e', { glow: true }))                     // adds light. Sprites and particles can too
this.add(new Line([0, 0, 40, 10, 80, 0], '#fff', { width: 3 }))
hero.add(new Trail({ seconds: 0.3, width: 10 }))
this.add(new Backdrop(hills, { follow: 0.3, repeat: 'x', z: -10 }))     // far away
```

## Worlds seen at an angle

```ts
class Valley extends Scene {
  view = isometric({ tile: 32, width: 64, height: 32, level: 48 })      // the game still counts flat; only the picture is tilted
  land = new Land({ kinds, sheet, columns: 192, rows: 192, floors: 3, piece })   // `piece` makes a part when somebody comes near
}
land.ground(4, 7, 'grass').wall(4, 7, 'north', 'logs').put(5, 7, 'table').stairs(6, 3, 'east', 'steps')
land.follow = hero                                                      // roofs open and walls are cut when they walk in
land.sky = '#4a5a90'; hero.add(new Light({ radius: 160 }))              // light stops at walls
land.sight = { from: hero, looks: angle }                               // the rest is dim, and what you gave to `land.hideUnseen` disappears there
const way = land.path(from, { ...to, floor: 1 }, { size: 18 })          // over the stairs
const save = land.save(); land.load(save)                               // only what is different from what `piece` makes
```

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
scene to play an intro of your own: it is over when the scripts it started have ended and the first scene is loaded. A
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
  ada = this.add(new Sprite(hero, { anchorY: 1, clip: walk }))        // later: ada.play(strike)
  name = this.ada.add(new Label('Ada', { y: -40, size: 20 }))         // text in the world. In the sprite, so it moves along
}
```

A `Sprite` also has `tint`, `flash` (cover with a color), `flip`, `width` and `height`. `z` orders everything in a scene. In the UI, use `image(sheet, style, frame).label('What it shows')`.

## Your own files

```ts
import titleTtf from './title.ttf'                       // .ttf or .otf
import hero from './hero.aseprite'                       // no export needed

const title = new Font(titleTtf)                         // goes into `assets`, like a Sheet
text('Night Shift', { font: title, size: 64 })
column({ fill: slice(panel, 6, { scale: 3 }) }, …)       // corners keep their size, the rest stretches
new Sprite(hero.sheet, { clip: hero.clips.run })         // a tag of the drawing
```

## Parents

```ts
const ship = this.add(new Sprite(hull))
const gun = ship.add(new Sprite(barrel, { x: 20 }))   // x counts from the ship, and turns and grows with it. z does, too
this.add(gun)                                         // now it stands on its own
ship.remove()                                         // takes along what is in it
placeOf(gun)                                          // where it really is
```

`scene.overlay` is a group that stays in the middle of the screen: add curtains, flashes and cut-ins to it.
Colors and the size and angle of a `Label` are not passed on. Physics moves only what is directly in the scene.

## Sound

```ts
import theme from './theme.wav'
const music = new Sound(theme)
const hit = synth(0.2, (t) => Math.sin(t * 900) * Math.exp(-t * 20))   // or made from a formula

assets = [music, hit]                                                  // in the scene
this.audio.play(music, { loop: true, volume: 0.4 })
this.audio.play(hit, { pan: -0.5, rate: 1.2 })                         // returns a Voice: setVolume(), setRate(), pause(), resume(), seek(), time, stop(fade)
this.audio.volume.value = 0.5                                          // everything
```

Sounds end with their scene unless they have `keep: true`. Browsers stay silent until the first click or key.

```ts
this.audio.play(steps, { at: guard, reach: 300 })        // quieter and to the side, as the camera hears it. Follows the guard
this.audio.music(chase, { fade: 1.5 })                   // fades over from the last one, and goes on in the next scene
const cave = new Channel({ volume: 0.8, effects: [echo({ seconds: 0.3 }), muffle(900)] })     // also room, thin, crush
this.audio.play(steps, { through: cave })                // `audio.main` is what everything goes through
synth(Infinity, (t, dt) => …)                            // made while it plays, so it can follow the game
const shout = await record(3)                            // the microphone, or null
this.input.rumble(0.6, 0.2)                              // strength and seconds, if a gamepad is in use
this.game.fullscreen.value = true                       // a signal. `game.canFullscreen` is false on iPhones, and in apps, which always are
```

## Scripts

For things that happen in order. `yield` waits, in simulation time, so scripts pause and repeat exactly like the rest.

```ts
*strike(target: Slime): Script {
  yield* tween(this.hero, { x: 80 }, 0.3, ease.out)                  // run another script, then go on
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
    text(live(() => `${level.enemies.length} left`)),      // simulation data, read once per frame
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

`slider`, `checkbox`, `tabs`, `dropdown` and `dialog` are ready-made. Each changes a signal, and works with the mouse,
fingers, keys, gamepads and screen readers:

```ts
slider(volume, { width: 200 }, { step: 0.1 }).label('Volume')
checkbox(music, 'Music')
dropdown(level, { easy: 'Easy', hard: 'Hard' }).label('Level')
dialog(asks, {}, () => [heading(2, 'Leave?'), button({}, () => { asks.value = false }, 'Stay')])
```

While a dialog or a list is open, only what is inside can be reached, and the scene gets no keys.

## Styles

Typed objects that merge left to right: `column([panel, { width: 280 }], [...])`. Only text properties are inherited.
Sizes are pixels, `'fit'`, `'grow'` or `'50%'`. `hover`, `press`, `focus` and `disabled` hold overrides, and
`transition` is in seconds. A fill is a color, a `gradient()` or a shader.

## Shaders

A shader is a TypeScript function that gives the color of one pixel. The build compiles it to WGSL for the web and to programs for Vulkan and Direct3D 12 for Windows.

```ts
const stripes = shader(({ px, py, time, color }) =>
  fract((px + py) / 24 - time) < 0.5 ? color : '#ffffff')

box({ height: 60, fill: stripes })                    // in the UI
new Rect(100, 100, '#ffd60a', { shader: stripes })    // in the world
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
| Graphics | WebGPU | SDL_GPU, with Direct3D 12 or Vulkan |
| Text | Canvas | SDL_ttf, with the fonts of the computer |
| Images | anything the browser reads | PNG |
| Sound | anything the browser reads | WAV, OGG, MP3 and FLAC |
| Window, input, sound | the browser | SDL 3, which is inside of the .exe |
| Gamepads | what the browser knows | all that SDL knows: Xbox, PlayStation, Switch and hundreds more |
| Screen readers, find in page, selecting text, IME | yes, unless `web.mirror` is `false` | not yet |

An Android app is the web version in a small app of its own: `glyde build android mygame`. Building one needs Java and the Android SDK,
running one a phone with WebGPU in its WebView. Without `android.key` it is signed for tests only.

`android: { native: true }` makes an app without a browser: SDL draws with Vulkan, and Hermes, the engine of React Native, runs the game. Such an app has
about 4 MB and needs Android 11. It is new: no `fetch`, no playing online and no films yet, `background` works in the game itself, and code
is about three times slower than in Bun or a browser. Try your game on a real phone before you choose it. It always fills the screen. The interface
stays clear of the camera by itself, and `game.safe` says how much that is, for what you draw at the edge yourself.

`fps: true` in `glyde.config.ts`, or `game.showFps.value = true`, shows frames per second, the slowest frame, and how long the game counts for each.

Games import only `glyde`. The build adds one platform, and fails if any code of the other ends up in the result.
In native games F11 and Alt+Enter switch to the full screen. They need Windows 10 or later.
The licences of what is inside are in `packages/glyde/src/native/cpp/LICENSES.txt`.
The .exe has about 100 MB, or 48 MB in a .zip, nearly all of it Bun's runtime. Built on Windows, the game is compiled to machine code before, and it
has about 85 MB, or 35 MB in a .zip. `native.aot: false` turns that off. At the first start Bun puts the part with SDL (6 MB) into the folder for temporary files, because
Windows only loads such code from real files. It is not signed, so Windows may warn about it.

## Commands

```sh
bun install
bun run dev                # the sandbox
bun run battle             # the turn-based battle
bun run lastlight          # a small game with a main menu
bun run platformer         # a platformer with a level from Tiled
bun run nightshift         # a stealth game with drawings of Aseprite
bun run firstsnow          # a hunting game in a tilted world
bun run overland           # a truck, hills, bridges and loose cargo
bun run spill              # paint, lamps, flags and up to four players
bun run laststop           # a shop underground: barter, handiwork and trips to the surface
bun run site               # the documentation
bun run build:native       # battle/dist/battle.exe
bun run build:web          # battle/dist/web
bun test tests
bun run typecheck
CHROME=/path/to/chrome node tests/pen.mjs                  # drawing by hand, pixel by pixel
CHROME=/path/to/chrome node tests/browser.mjs 1 2          # the sandbox, at these pixel ratios
CHROME=/path/to/chrome node tests/battle.mjs menu          # or wide, phone
CHROME=/path/to/chrome node tests/web.mjs                  # sound and reloading
CHROME=/path/to/chrome node tests/hot.mjs                  # edits in a running game
CHROME=/path/to/chrome node tests/tools.mjs                # the tools
CHROME=/path/to/chrome node tests/lastlight.mjs            # Last Light; or one part: wide, phone
CHROME=/path/to/chrome node tests/platformer.mjs          # Ember; or one part: wide, phone, crash
CHROME=/path/to/chrome node tests/nightshift.mjs           # Night Shift; or one part: wide, phone
CHROME=/path/to/chrome node tests/firstsnow.mjs            # First Snow; or one part: wide, forest, phone
CHROME=/path/to/chrome node tests/overland.mjs             # Overland; or one part: wide, phone
CHROME=/path/to/chrome node tests/spill.mjs                # Spill; or one part: wide, pad, phone
CHROME=/path/to/chrome node tests/laststop.mjs             # Last Stop; or one part: wide, phone
CHROME=/path/to/chrome node tests/splash.mjs               # the splash, and a hidden tab
CHROME=/path/to/chrome node tests/shader.mjs               # shaders, against the same functions in TypeScript
CHROME=/path/to/chrome node tests/site.mjs                 # the documentation; or one part: wide, phone
```

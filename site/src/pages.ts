import type { SceneSource } from 'glyde'
import { classes, closures, composition, ecs, functional, listening, machine as machineStyle, Mixed, plain } from './styles'
import { Balls } from './demos/balls'
import { Boxes } from './demos/boxes'
import { Buttons } from './demos/buttons'
import { Badge } from './demos/badge'
import { Cabin } from './demos/cabin'
import { Climb } from './demos/climb'
import { Comets } from './demos/comets'
import { Counter } from './demos/counter'
import { Crates } from './demos/crates'
import { Fountain } from './demos/fountain'
import { Guard } from './demos/guard'
import { Hello } from './demos/hello'
import { Hero } from './demos/hero'
import { Move } from './demos/move'
import { Piano } from './demos/piano'
import { Planets } from './demos/planets'
import { Sparks } from './demos/sparks'
import { Steps } from './demos/steps'
import { Story } from './demos/story'
import { Swarm } from './demos/swarm'
import { Fireflies } from './demos/lens'
import { Water } from './demos/water'
import { Places } from './demos/places'
import { Players } from './demos/players'
import { Paint } from './demos/paint'
import { Tumble } from './demos/tumble'
import { Car } from './demos/car'
import { Machine } from './demos/machine'
import { Cave } from './demos/cave'
import { Meet } from './demos/meet'
import { Cinema } from './demos/cinema'
import { Tilt } from './demos/tilt'
import balls from './demos/balls.ts?source'
import boxes from './demos/boxes.ts?source'
import buttons from './demos/buttons.ts?source'
import badge from './demos/badge.ts?source'
import cabin from './demos/cabin.ts?source'
import climb from './demos/climb.ts?source'
import comets from './demos/comets.ts?source'
import counter from './demos/counter.ts?source'
import crates from './demos/crates.ts?source'
import fountain from './demos/fountain.ts?source'
import guard from './demos/guard.ts?source'
import hello from './demos/hello.ts?source'
import hero from './demos/hero.ts?source'
import move from './demos/move.ts?source'
import piano from './demos/piano.ts?source'
import planets from './demos/planets.ts?source'
import sparks from './demos/sparks.ts?source'
import steps from './demos/steps.ts?source'
import story from './demos/story.ts?source'
import swarm from './demos/swarm.ts?source'
import fireflies from './demos/lens.ts?source'
import water from './demos/water.ts?source'
import places from './demos/places.ts?source'
import players from './demos/players.ts?source'
import paint from './demos/paint.ts?source'
import tumble from './demos/tumble.ts?source'
import car from './demos/car.ts?source'
import machine from './demos/machine.ts?source'
import cave from './demos/cave.ts?source'
import meet from './demos/meet.ts?source'
import cinema from './demos/cinema.ts?source'
import tilt from './demos/tilt.ts?source'
import rules from './styles/rules.ts?source'
import mixed from './styles/mixed.ts?source'
import plainTs from './styles/plain.ts?source'
import functionalTs from './styles/functional.ts?source'
import closuresTs from './styles/closures.ts?source'
import classesTs from './styles/classes.ts?source'
import compositionTs from './styles/composition.ts?source'
import machineTs from './styles/machine.ts?source'
import eventsTs from './styles/events.ts?source'
import ecsTs from './styles/ecs.ts?source'
import worldTs from './styles/world.ts?source'

export type Block = string | { links: [title: string, href: string, about: string][] } | { h: string } | { code: string } | { list: [name: string, about: string][]; /** The names are words, not code. */ plain?: boolean }
interface Entry {
  id: string
  group: string
  title: string
  /** Shown on the page instead of the title. */
  headline?: string
  lead: string
  body: Block[]
  demo: SceneSource
  /** What to do with the demo. */
  hint: string
  /** About the code of the demo. */
  note: string
  source: string[]
}
export interface Page extends Entry { words: string }

const RULES = 'All eight pages share `rules.ts`: where things are at the start, the keys, and the words on top.'
const way = (id: string, title: string, lead: string, good: string, bad: string, more: Block[], demo: SceneSource, note: string, source: string[]): Entry => ({
  id, group: 'Ways to write a game', title, lead,
  body: [{ list: [['Pleasant', good], ['Less so', bad]], plain: true }, ...more],
  demo, hint: 'Collect the coins, keep away from the slimes. Arrow keys, or a finger.', note: `${note} ${RULES}`, source: [...source, rules],
})

const entries: Entry[] = [
  {
    id: 'introduction', group: 'Start', title: 'Introduction', headline: 'A small engine for 2D games',
    lead: 'glyde draws with WebGPU in browsers, and with Direct3D 11 in a window of its own on Windows. You write the game once.',
    body: [
      'This documentation is a glyde game. The text you are reading is drawn by the GPU, and the blue part of the screen is a second scene that runs beside it. You can still select these words, press Ctrl+F, use a screen reader, and open links in a new tab.',
      { links: [
        ['A turn-based battle', './battle/', 'Sprites, scripts, summons and sound.'],
        ['Last Light', './lastlight/', 'A small game with a main menu, options, a pause menu and saved progress.'],
        ['Ember', './platformer/', 'A platformer with a level from the Tiled editor, gamepads and buttons to touch.'],
        ['Night Shift', './nightshift/', 'A stealth game: guards who see, hear and search, light, and drawings from Aseprite.'],
        ['First Snow', './firstsnow/', 'A hunting game seen at an angle: a large valley, a forest that is new each time, tracks, and nights.'],
        ['Overland', './overland/', 'A small truck on five bad roads: loose cargo, hanging bridges, a seesaw, ice, and a piano on a rope.'],
        ['Spill', './spill/', 'One to four players roll through paint. Two at a keyboard, gamepads, bots, a dark cellar and waving flags.'],
        ['A sandbox', './sandbox/', 'Physics, and a page of text.'],
        ['Source code', 'https://github.com/rellity/glyde', 'On GitHub.'],
      ] },
      { h: 'Write it your way' },
      'The engine draws, moves, plays sounds and listens. How your code is organised is up to you: with classes or without, with data that changes or never does, with a state machine or an ECS. The engine only calls the scene. What happens in it is yours.',
      { links: [['Ways to write a game', '#ways', 'The same small game in eight styles, to compare and to copy.']] },
      'What there is to work with:',
      { list: [
        ['Things', 'Plain objects such as `Sprite`, `Circle` and `Label`. Add them to a scene, and change their fields. Or have none, and draw everything by hand.'],
        ['An interface', '*Functions* such as `column`, `text` and `button`, which stay up to date through signals.'],
        ['Scripts', 'For what happens in order: a generator that waits with `yield`.'],
        ['Physics', 'Moves any object that has an `x` and a `y`, when you tell it to.'],
      ], plain: true },
      { h: 'What it does not do' },
      'There is no 3D, no editor of its own and no 2D lighting. Native builds are for Windows only, and have been tested less than the web version. The page about web and native lists the differences.',
    ],
    demo: Swarm, hint: 'Move the pointer over it.', note: 'Seven hundred things in a list, and one loop over them.', source: [swarm],
  },
  {
    id: 'getting-started', group: 'Start', title: 'Getting started',
    lead: 'You need Bun 1.4 or newer. glyde is not on npm yet, so for now a game lives in a copy of the repository.',
    body: [
      { code: '# get it\ngit clone https://github.com/rellity/glyde\ncd glyde\nbun install\n\n# play the examples\nbun run dev\nbun run battle' },
      { h: 'Your own game' },
      'Make a folder with a `package.json` and a `src/main.ts`, and add the folder to `workspaces` in the `package.json` of the repository. Then run `bun install` again.',
      { code: '# mygame/package.json\n{\n  "name": "mygame",\n  "private": true,\n  "type": "module",\n  "dependencies": { "glyde": "workspace:*" }\n}' },
      'The entry point is a class that implements `Window`: it has the title and the size of the window, and a `main` method. The game starts there once the window is open, and `game.go` shows the first scene. Import the type from `glyde`, because browsers have another one with the same name. There is no HTML page to write and nothing to configure.',
      { code: "import { Rect, Scene, type Game, type Window } from 'glyde'\n\nclass Level extends Scene {\n  box = this.add(new Rect(80, 80, '#ffd60a'))\n  step(dt: number) { this.box.rotation += dt }\n}\n\nexport default class MyGame implements Window {\n  title = 'My game'\n  main(game: Game) { game.go(Level) }\n}" },
      'The folder can also be somewhere else on your computer, without a `package.json`. Any relative path works, and inside of a game you can leave it out:',
      { code: '# from the folder of glyde\nbunx glyde web ../mygame\n\n# from inside the game, if it is in the workspace\nbunx glyde web' },
      { code: '# play it in a browser. Edits come into the running game\nbunx glyde web mygame' },
    ],
    demo: Hello, hint: 'A first scene.', note: 'One square, one label, and a `step` that turns the square.', source: [hello],
  },
  {
    id: 'tools', group: 'Start', title: 'Editing and looking inside', headline: 'Change a game while it runs',
    lead: 'Save a file, and the game that runs has the new code. Nobody has to walk back to where they were.',
    body: [
      { code: '# in a browser, or in a window on Windows\nbunx glyde web mygame\nbunx glyde native mygame' },
      { h: 'What stays' },
      'Everything that has happened: where things are, the score, menus that are open, signals, and scripts that run. New is what they do from now on: functions, methods, numbers at the top of a file, colors, the interface, pictures and sounds.',
      { list: [
        ['The scene starts again', 'If you change what is made only once: `enter()`, the constructor, fields that place something, or a level they use. What is outside of the scene stays.'],
        ['The page starts again', 'If you change the class with `main()`. On Windows, close the window and open it again.'],
        ['What the game changed itself stays', 'If `lives = 3` becomes `lives = 5`, a player who has 2 left keeps them.'],
        ['Scripts that run', 'They go on with their old text, up to their end. What they call is new.'],
      ], plain: true },
      'With a mistake in the code, the game goes on with the old one and says what is wrong. After an error while playing, mend it, and the same scene goes on.',
      { h: 'The tools' },
      'Press F1. They open next to the game, or have a page of their own at `/glyde-tools`. That one also shows a game on your phone, if it is in the same network, or in a window of Windows.',
      { list: [
        ['Pause, Step, Restart', 'Stand still, go on step by step, or slow time down to a tenth.'],
        ['Things', 'All that is in the scene, with their classes and the names of the fields they are in. Your own fields are there, too. Press Pick and click one in the game. Every number and color can be changed, and pulling the name of a number changes it too.'],
        ['Values', 'Numbers, texts and signals at the top of your files. Try some, then write the best into the code: the tools do not change your files.'],
        ['Scene', 'The fields of the scene.'],
        ['Speed', 'The time of each frame, and what it was needed for.'],
        ['Log', 'What `console.log` says, and errors. Good for phones.'],
      ], plain: true },
      'F2 shows what collides, without the tools. None of this is in a finished game.',
    ],
    demo: Swarm, hint: 'Move the pointer over it.', note: 'A few numbers at the top of a file decide how these behave.', source: [swarm],
  },
  {
    id: 'scenes', group: 'World', title: 'Scenes and input',
    lead: 'A scene is one screen of the game, such as a menu or a level. Extend `Scene` and write the methods you need.',
    body: [
      { code: "class Level extends Scene {\n  background = '#101a6b' as const\n\n  enter() {}                     // the scene appears\n  step(dt: number) {}            // the game moves on by a moment\n  frame(dt: number) {}           // every drawn frame, for looks\n  draw(g: Pen) {}                // draw by hand, over the things\n  ui() { return text('Score') }  // built once\n  pointerDown(p: Pointer) {}     // in world coordinates\n  exit() {}\n}" },
      'The engine calls these, and nothing else of yours. Before each `step` it only moves on what belongs to its own drawing: clips, trails and particles.',
      { h: 'Without a class' },
      'A scene can also be a function. It gets the scene, with `input`, `camera`, `add`, `play` and `audio`, and gives back what the scene should do:',
      { code: "const level = (scene: Scene) => {\n  scene.actions = { left: ['ArrowLeft'], right: ['ArrowRight'] }\n  let x = 0\n  return {\n    step(dt: number) { x += scene.input.axis('left', 'right') * 60 * dt },\n    draw(g: Pen) { g.circle(x, 0, 8, '#ff7a1a') },\n    ui: () => text('Hi'),\n  }\n}\n\nclass Main implements Window {\n  main(game: Game) { game.go(level) }\n}" },
      { h: 'Time' },
      'The world moves in steps of the same length, 120 per second. Drawing blends the last two, so movement is smooth on any screen, and the same start always gives the same result. Change `stepRate` for more or fewer steps, and `speed` for slow motion. `paused` is a signal.',
      'A scene without a `step`, scripts or something that moves by itself is only drawn when something changes.',
      { h: 'Going to another scene' },
      { code: 'class Menu extends Scene {\n  // Loads the assets of the new scene first, then switches.\n  start() { this.game.go(Level) }\n  third() { this.game.go(new Level(3)) }   // with values of your own\n}\nclass Level extends Scene {\n  constructor(readonly number = 1) { super() }\n}' },
      'To keep something from one scene for the next, or for the next visit, use `saved`. It gives a signal, and stores what you put in it.',
      { code: "const best = saved('my-game/best', 0)\n\nclass Over extends Scene {\n  score = 120\n  enter() { best.value = Math.max(best.value, this.score) }\n}" },
      { h: 'Pointers' },
      '`pointerDown`, `pointerMove` and `pointerUp` are for mouse, touch and pen, in world coordinates. `p.screenX` and `p.screenY` are on the screen. Presses on the UI do not get here. The page about keys and gamepads has the rest.',
      { h: 'When nobody looks' },
      'In another tab, or with the window minimized, the game stands still and is silent. Say so if yours should go on, or should also stop when another window is in front:',
      { code: "class Match extends Scene {\n  pauseWhen = 'never' as const   // or 'hidden', the usual, or 'unfocused'\n\n  away() { console.log('The player left') }\n  back(missed: number) { console.log(missed, 'seconds went by without the game') }\n}" },
      { list: [
        ["'hidden'", 'Stops in another tab, or minimized.'],
        ["'unfocused'", 'Also stops when the player clicks into another window.'],
        ["'never'", 'Goes on with sound, and follows the real clock. What a slow moment left out is caught up with, so the game is never late for long.'],
      ] },
      'Each step still gets the same `dt`: after a gap there are more steps, not longer ones, and nothing flies through a wall. More than a minute is not caught up with. Phones, and browsers that save power, may stop a page completely. `missed` then tells how long that was, for example to give a farm its harvest.',
      { h: 'Mistakes' },
      'If your code throws an error in a step or while drawing, the scene ends and a screen says what happened, with a button to start again. While you develop it also shows where. F2 then shows what collides, and how long each frame takes.',
      { h: 'Testing without a screen' },
      { code: "class Level extends Scene {\n  ball = this.add(new Circle(8, '#fff'))\n  step(dt: number) { this.ball.x += 10 * dt }\n}\n\nconst level = simulate(Level, 5)   // five seconds, as fast as possible\nif (Math.round(level.ball.x) !== 50) throw new Error('Too slow')" },
    ],
    demo: Move, hint: 'Click somewhere, or use the arrow keys.', note: 'The target ring and the player are both things in the scene. `step` decides where to go.', source: [move],
  },
  {
    id: 'input', group: 'World', title: 'Keys, gamepads and the mouse',
    lead: 'Give names to what the player can do, and ask for those. Keyboard, gamepad and touch then work the same way.',
    body: [
      { code: "class Level extends Scene {\n  actions = {\n    left: ['ArrowLeft', 'KeyA', 'StickLeft'],\n    right: ['ArrowRight', 'KeyD', 'StickRight'],\n    jump: ['Space', 'PadA'],\n  }\n  step() {\n    const speed = this.input.axis('left', 'right') * 120\n    if (this.input.pressed('jump')) console.log('Up!', speed)\n  }\n}" },
      { list: [
        ["input.down('jump')", 'Is it held?'],
        ["input.pressed('jump')", 'Did it go down since the last step? `pressed(\'jump\', 0.1)` also counts a press up to 0.1 seconds ago.'],
        ["input.axis('left', 'right')", 'From -1 to 1. A stick can be in between.'],
        ["input.value('gas')", 'From 0 to 1, for a trigger.'],
        ['keyDown(code)', "A method of the scene, called when a key or button goes down, also while the scene is paused. `input.is(code, 'pause')` tells if it belongs to an action."],
      ] },
      { h: 'Names of keys' },
      'Keys are named by their place, so `KeyW` is the same key on every keyboard. Those of a gamepad are `PadA`, `PadB`, `PadX`, `PadY`, `PadL1`, `PadR1`, `PadL2`, `PadR2`, `PadUp`, `PadDown`, `PadLeft`, `PadRight`, `PadStart`, `PadSelect`, `PadL3` and `PadR3`. The sticks are `StickLeft`, `StickRight`, `StickUp` and `StickDown`, and `Stick2Left` and so on. You can use all of these without actions too.',
      'On a gamepad, the stick, the arrows and A also move through menus: any box with `.arrows()`. The game does not see those presses.',
      { h: 'Several players' },
      'So far everyone plays together: any gamepad moves the hero. For a game with several players, ask each gamepad for itself. They use the same actions:',
      { code: "class Arena extends Scene {\n  actions = { left: ['KeyA', 'StickLeft'], right: ['KeyD', 'StickRight'], join: ['Enter', 'PadStart'] }\n  step() {\n    for (const player of this.input.players) {     // who is connected\n      if (player.pressed('join')) player.rumble(0.5)\n      const speed = player.axis('left', 'right')\n    }\n    this.input.keyboard.axis('left', 'right')      // only the keyboard\n  }\n}" },
      'A gamepad keeps its number while it is connected: `input.player(0)` is the first. Browsers tell about one only after a button was pressed on it. `keyDown(code, player)` gets the number too.',
      'Two can share a keyboard. `with` listens to the same keys with other actions:',
      { code: "class Duel extends Scene {\n  actions = { left: ['KeyA'], right: ['KeyD'] }\n  second = this.input.with({ left: ['ArrowLeft'], right: ['ArrowRight'] })\n  step() { return this.second.axis('left', 'right') }\n}" },
      { h: 'Mouse, letters and files' },
      { code: "class Map extends Scene {\n  wheel(p: Pointer, dy: number) { this.camera.zoom *= Math.exp(-dy / 500) }\n  pointerMove(p: Pointer) { this.camera.x -= p.dx }     // how far it came\n  typed(text: string) { console.log(text) }              // letters with capitals and accents\n  async dropped(files: DroppedFile[], p: Pointer) {      // files from the desktop\n    const sheet = new Sheet(files[0].url)\n    await sheet.load()\n    this.add(new Sprite(sheet, { x: p.x, y: p.y }))\n  }\n}" },
      'The interface comes first in all of these. For names and other longer text, use `input()`, which also works on phones. On Windows, dropped pictures have to be PNG files.',
      { code: "class Shooter extends Scene {\n  turn = 0\n  enter() { this.game.cursor = 'crosshair' }       // or 'none', 'grab', { sheet, frame, x, y }\n  async pointerDown() { await this.game.lockPointer() }\n  pointerMove(p: Pointer) { if (this.game.pointerLocked.value) this.turn += p.dx / 300 }\n}" },
      '`lockPointer` hides the mouse and gives its movement without an end. The player can take it back with Escape in browsers, or by switching to another window, so open your pause menu when `game.pointerLocked` turns false. Phones cannot do it, and then the call gives `false`.',
      { code: "async function share(game: Game, code: string) {\n  const done = await game.clipboard.write(code)\n  const other = await game.clipboard.read()       // null if it is not allowed\n}" },
      { h: 'Letting players choose' },
      'Actions can be a signal. With `saved`, the choice is still there the next time:',
      { code: "const keys = saved('my-game/keys', { jump: ['Space', 'PadA'] })\n\nclass Level extends Scene {\n  actions = keys\n  keyDown(code: string) {\n    // For example while a menu asks for a new key.\n    keys.value = { ...keys.value, jump: [code] }\n  }\n}" },
      { h: 'Something to feel' },
      'Shake the gamepad when it hurts. Strength goes from 0 to 1, then come the seconds:',
      { code: "class Level extends Scene {\n  hurt() { this.input.rumble(0.6, 0.2) }\n}" },
      'It does nothing if the player uses the keyboard or the screen, or if the gamepad or browser cannot do it. Some people do not like it, so let them turn it off.',
      { h: 'Buttons on the screen' },
      'A button with `.held()` tells when a finger goes down on it and when it lets go. Pass that on, and it counts like a key:',
      { code: "const Jump = (scene: Scene) =>\n  button({ width: 64, height: 64 }, () => {}, 'Jump').held((on) => {\n    if (on) scene.input.press('jump')\n    else scene.input.release('jump')\n  })" },
    ],
    demo: Players, hint: 'W A S D, the arrow keys, and gamepads. The wheel changes the size.', note: 'Connect a gamepad and press a button on it to get a ball.', source: [players],
  },
  {
    id: 'motion', group: 'World', title: 'Tilting a phone',
    lead: 'Roll a ball by holding the phone at an angle, or shake it.',
    body: [
      'Ask for it in a button, because iPhones ask the player and want a touch just before:',
      { code: "class Maze extends Scene {\n  physics = new Physics({ gravity: { x: 0, y: 0 } })\n  async begin() {\n    if (!await this.game.feelMotion()) console.log('No sensor. Use the keys instead.')\n  }\n  step(dt: number) {\n    const { x, y } = this.input.tilt\n    Object.assign(this.physics.gravity, { x: x * 900, y: y * 900 })\n    this.physics.step(dt)\n    if (this.input.shake > 15) console.log('Shaken!')\n  }\n  exit() { this.game.stopMotion() }\n}" },
      { list: [
        ['input.tilt', 'Where down is on the screen. With the phone upright `y` is 1, with its right side down `x` is 1. Flat on a table both are 0.'],
        ['input.shake', 'How hard it is shaken, in m/s². More than 15 is on purpose.'],
      ] },
      'It is right however the phone is turned. If your game should not turn with the phone, set `orientation` in your `Window`, which works for Android apps. Phones held in the hand are never quite flat, so take what `tilt` is at the start as the middle.',
      'Windows games and most computers have no sensor, and then `feelMotion` gives false.',
    ],
    demo: Tilt, hint: 'Move the mouse, or press the button on a phone and tilt it.', note: 'Only the gravity changes.', source: [tilt],
  },
  {
    id: 'things', group: 'World', title: 'Things to draw',
    lead: 'Make an object, add it to the scene, and change its fields. The next picture shows it.',
    body: [
      { code: "class Space extends Scene {\n  sun = this.add(new Circle(20, '#ffd60a'))\n  ship = this.add(new Rect(20, 10, '#fff', { x: 60 }))\n\n  step(dt: number) {\n    this.ship.x += 40 * dt\n    if (this.ship.x > 200) this.ship.remove()\n  }\n}" },
      'They are plain objects. Extend them, keep them inside of your own classes, put them in lists, or look at them with `console.log`. Fields of your own do not get in the way of the engine.',
      { code: 'class Rocket extends Sprite {\n  fuel = 100\n  burn(dt: number) {\n    this.fuel -= 10 * dt\n    this.y -= 90 * dt\n    if (this.fuel <= 0) this.remove()\n  }\n}' },
      { h: 'What there is' },
      { list: [
        ['Rect, Circle, Polygon, Line', 'Shapes.'],
        ['Sprite', 'A picture, which can also play clips.'],
        ['Label', 'Words in the world, such as damage numbers.'],
        ['Tiles, Backdrop', 'Levels, and pictures far away.'],
        ['Trail, Particles, Light, Mesh', 'What things leave behind, sparks, lamps, and bent pictures.'],
        ['Drawing', 'Draws with a function of yours.'],
        ['Group', 'Draws nothing, and holds others. All of the above are groups, too.'],
      ] },
      { h: 'What all of them have' },
      { list: [
        ['x, y', 'The middle. y points down.'],
        ['rotation, scale', 'In radians, clockwise, and how many times as large.'],
        ['z', 'What is higher is drawn later. If it is the same, what was added later is on top.'],
        ['visible', 'Hides it, with all that is in it.'],
        ['remove(), alive', 'Take it away, and see if it is still there.'],
      ] },
      { h: 'Many of them' },
      'Some thousands of things are fine. For more, and for what has no life of its own, draw them by hand: a loop over your data in `draw` is faster.',
      { h: 'Chance' },
      '`random()` makes a dice. With a number it gives the same series each time, so a game can be repeated. In tests it always does.',
      { code: 'const dice = random(7)\nconst x = dice() * 100          // from 0 to 100\nconst side = Math.floor(dice() * 6) + 1' },
    ],
    demo: Fountain, hint: 'About seven hundred drops at a time.', note: 'Every step makes three drops. Each has its own speed, and is removed when its time is up.', source: [fountain],
  },
  {
    id: 'parents', group: 'World', title: 'Parents and children',
    lead: 'A child counts its position from its parent. It moves, turns, grows and disappears with it.',
    body: [
      { code: "const tank = scene.add(new Rect(60, 40, '#fff'))\nconst turret = tank.add(new Rect(50, 8, '#ffd60a', { y: -10 }))\n\nturret.rotation = 0.5       // turns on the tank\nplaceOf(turret)             // where it really is\ntank.children               // and turret.parent\nscene.add(turret)           // now it stands on its own\ntank.remove()               // and all that is in it" },
      '`z` counts from the parent as well, so a child is drawn after it unless you say `z: -1`. Colors are not passed on, and a `Label` ignores the size and angle of its parent. Physics moves only what is directly in the scene.',
      { h: 'Things that cover the screen' },
      '`scene.overlay` is a group that stays in the middle of the screen wherever the camera goes. Curtains, flashes and cut-ins belong there.',
      { code: "function* blink(scene: Scene): Script {\n  const flash = scene.overlay.add(new Rect(4000, 4000, '#ffffff'))\n  yield* tween(flash, { fill: '#ffffff00' }, 0.3)\n  flash.remove()\n}" },
    ],
    demo: Planets, hint: 'The moon is a child of a child.', note: 'Nothing here computes an orbit. Each parent turns, and carries its children.', source: [planets],
  },
  {
    id: 'sprites', group: 'World', title: 'Sprites and labels',
    lead: 'A `Sheet` is an image cut into equal frames. A `Sprite` shows one of them, and a clip plays several.',
    body: [
      { code: "import heroPng from './hero.png'\n\nconst size = { frameWidth: 32, frameHeight: 32 }\nconst sheet = new Sheet(heroPng, size)\nconst walk = clip([0, 1, 2, 1], 8)          // frames, per second\nconst strike = clip([4, 5, 6], 12, false)   // plays once\n\nclass Level extends Scene {\n  assets = [sheet]      // loaded before enter()\n  hero = this.add(new Sprite(sheet, { anchorY: 1, clip: walk }))\n  pointerDown() { this.hero.play(strike) }\n}" },
      { list: [
        ['width, height', 'Zero means the size of the frame.'],
        ['anchorX, anchorY', 'The point of the image that is at `x` and `y`, from 0 to 1. `anchorY: 1` puts the feet there.'],
        ['flip', 'Mirrors it.'],
        ['tint, flash', '`tint` multiplies the colors. `flash` covers the image with a color, for hits.'],
      ] },
      '`play` can be called in every step: a clip that plays already goes on. With `{ restart: true }` it starts again, and `speed` makes it faster. `hero.animation` says what plays, or is `null`.',
      'Pixel art stays crisp at any size and angle. For photos, give the sheet `smooth: true`.',
      { h: 'Labels' },
      'A `Label` is text in the world. Screen readers do not see it, so say important things in the UI as well.',
      { code: "const yellow = rgb(255, 214, 10)\nscene.add(new Label('42', { y: -20, color: yellow, size: 24 }))" },
    ],
    demo: Hero, hint: 'Click to strike.', note: 'The name is a child of the hero.', source: [hero],
  },
  {
    id: 'scripts', group: 'World', title: 'Scripts and tweens',
    lead: 'A script is a story: this, then that, then both of these. It is a generator, and `yield` waits.',
    body: [
      { list: [
        ['yield 0.5', 'Wait half a second.'],
        ['yield () => door.open', 'Wait until this is true.'],
        ['yield [a(), b()]', 'Run several scripts side by side, and wait for all of them.'],
        ['yield* other()', 'Run another script, then go on.'],
        ['yield', 'Wait for the next step.'],
      ] },
      { code: "class Level extends Scene {\n  hero = this.add(new Rect(20, 20, '#fff'))\n\n  private *jump(): Script {\n    yield* tween(this.hero, { y: -60 }, 0.25, ease.out)\n    yield* tween(this.hero, { y: 0 }, 0.25, ease.in)\n  }\n  enter() {\n    const task = this.play(this.jump())   // starts it\n    task.stop()                           // ends it early\n  }\n}" },
      'Scripts run in simulation time. They pause with the scene, follow its `speed`, and repeat exactly in tests. All of them end when the scene does. If one is stopped, its `finally` blocks still run, so that is where to clean up.',
      'If a script comes right after a field in a class, write `private` in front of its star, or end the line above with a semicolon. Otherwise JavaScript reads the star as a multiplication.',
      { h: 'Tweens' },
      '`tween(target, values, seconds, easing)` changes numbers of any object. Colors work too if you write them as text, such as `{ fill: \'#ff000000\' }`. The easings are `ease.linear`, `ease.in`, `ease.out` and `ease.inOut`, or a function of your own.',
    ],
    demo: Story, hint: 'It starts over by itself.', note: 'Read `run` from top to bottom: that is what you see.', source: [story],
  },
  {
    id: 'physics', group: 'World', title: 'Physics',
    lead: 'Circles and boxes that fall, bounce, slide and pile up.',
    body: [
      { code: "class Pit extends Scene {\n  physics = new Physics({\n    gravity: { x: 0, y: 900 },\n    bounds: () => this.camera.bounds,   // walls\n    substeps: 4,                        // more: stiffer piles\n  })\n  enter() {\n    const ball = this.add(new Circle(20, '#fff'))\n    const crate = this.add(new Rect(40, 40, '#fff', { x: 60 }))\n    this.physics.add(crate, { width: 40, height: 40, friction: 0.5 })\n    const body = this.physics.add(ball, { radius: 20, bounce: 0.6 })\n    body.vx = 200\n  }\n  step(dt: number) { this.physics.step(dt) }\n}" },
      '`add` gives a thing a body, and `step` moves everything on. Call it before or after your own code, twice, or not at all while the game is paused.',
      'The thing can be any object with `x` and `y`, also one that is never drawn. Physics changes these two, and `rotation` if it turns. When a thing of the scene is removed, its body goes, too. For objects of your own, call `physics.remove(it)`.',
      { code: 'const physics = new Physics()\nconst stone = { x: 0, y: -100 }\nconst body = physics.add(stone, { radius: 6 })\nphysics.step(1 / 120)\n\nbody.at === stone               // what it moves\nphysics.bodyOf(stone) === body  // the other way around' },
      { list: [
        ['radius', 'Of a circle. It is not taken from the shape you see.'],
        ['width, height', 'Of a box, if both are given. It stays upright, unless it `turns`.'],
        ['mass', 'Zero is never pushed. Use it for the ground.'],
        ['bounce, friction', 'From 0 to 1. Without friction things slide for ever.'],
        ['vx, vy', 'Velocity, in units per second.'],
        ['gravity', 'How much of it applies. `gravity: 0` floats.'],
        ['oneWay', 'Can be stood on, and passed from below.'],
      ] },
      'Even very fast bodies do not pass through thin ones.',
    ],
    demo: Balls, hint: 'Click to drop more.', note: 'The two large circles have no mass, so they stay.', source: [balls],
  },
  {
    id: 'collisions', group: 'World', title: 'What touches what',
    lead: 'Collect a coin, get hurt, open a door: say who should meet, and what happens then.',
    body: [
      { code: "class Hero extends Circle { life = 3 }\nclass Coin extends Circle {}\n\nclass Level extends Scene {\n  physics = new Physics()\n    .touch(Hero, Coin, (hero, coin) => coin.remove())\n    .part(Hero, Coin, (hero, coin) => console.log('Gone'))\n\n  enter() {\n    // A sensor notices, and lets everything pass.\n    const coin = this.add(new Coin(8, '#ffd60a'))\n    this.physics.add(coin, { radius: 8, mass: 0, sensor: true })\n  }\n  step(dt: number) { this.physics.step(dt) }\n}" },
      '`touch` runs once when they start to touch, and `part` once when they no longer do. The third argument says from which side: `normal.y` is -1 if the first is on top of the second. Both run after the physics, so you can add and remove as you like.',
      'Say who with a class, with one single object, or with a function that looks at it. So it works for objects without a class, too:',
      { code: "interface Thing { x: number; y: number; kind: 'hero' | 'coin' }\nconst hero: Thing = { x: 0, y: 0, kind: 'hero' }\nconst coins = new Set<Thing>()\n\nphysics.touch(hero, (o: Thing) => o.kind === 'coin', (_, coin) => {\n  coins.delete(coin)\n  physics.remove(coin)\n})" },
      { h: 'Layers' },
      'Some things should not meet at all. Each body is on a `layer`, and `hits` says which layers it meets. Two bodies meet if both agree.',
      { code: "const { hero, enemy, ground } = layers('hero', 'enemy', 'ground')\nconst slime = scene.add(new Circle(8, '#7bd88f')), knight = scene.add(new Circle(8, '#fff'))\n\n// Enemies walk through each other, but not through the rest.\nphysics.add(slime, { radius: 8, layer: enemy, hits: ALL & ~enemy })\nphysics.add(knight, { radius: 8, layer: hero, hits: enemy | ground })" },
    ],
    demo: Crates, hint: 'Click to drop something.', note: 'The plate at the bottom is a sensor, and glows while something is on it.', source: [crates],
  },
  {
    id: 'turning', group: 'World', title: 'Things that turn',
    lead: 'Crates that tumble, stones of any shape, and hits that make them spin.',
    body: [
      'With `turns: true` a body can be tilted, and falls over. Most games also want some `friction`, or everything slides away:',
      { code: "const crate = scene.add(new Rect(30, 30, '#ffd60a', { rotation: 0.4 }))\nconst body = physics.add(crate, { width: 30, height: 30, turns: true, friction: 0.6 })\nbody.spin = 4                   // radians per second" },
      'Give it `points` for another shape. It can have 3 to 8 corners and no dents. `Polygon` draws such a shape, and also ones with dents:',
      { code: "const points = [-20, 10, 0, -14, 20, 10]   // x, y, x, y and so on\nphysics.add(scene.add(new Polygon(points, '#7d90ff')), { points, turns: true })" },
      { list: [
        ['turns', 'Can be turned. With `mass: 0` it stays at its `rotation`: a ramp.'],
        ['spin', 'How fast it turns. Clockwise is positive.'],
        ['centerX, centerY', 'Move its middle by weight. If that is low, it stands up again.'],
        ['shock', 'How much the hardest hit of the last step changed its speed. Lying still gives about 8.'],
      ] },
      { h: 'Hits' },
      '`push` hits a body. Beside its middle, that also turns it. The heavier it is, the less happens:',
      { code: 'class Egg extends Circle { whole = true }\n\nfunction check(egg: Egg) {\n  if (physics.bodyOf(egg)!.shock > 250) egg.whole = false\n}\nfunction kick(thing: Rect, at: { x: number; y: number }) {\n  physics.bodyOf(thing)?.push({ x: 0, y: -400 }, at)\n}' },
      'Games in which nothing turns and nothing hangs together have a simpler solver, which does not get slower or different by this.',
    ],
    demo: Tumble, hint: 'Drag things around.', note: 'Dragging is a `Spring` between the thing and the pointer.', source: [tumble],
  },
  {
    id: 'joints', group: 'World', title: 'Hills and joints',
    lead: 'Roll over hills, and connect bodies: wheels, ropes, doors and bridges.',
    body: [
      { h: 'Hills' },
      '`physics.ground` makes a line to stand and roll on, as long as you like. From left to right, it is solid below. The same points can be drawn with a `Polygon`, where `deep` fills what is under them:',
      { code: "const points: number[] = []\nfor (let x = 0; x <= 4000; x += 20) points.push(x, Math.sin(x / 150) * 40)\n\nphysics.ground(points)\nscene.add(new Polygon(points, '#3a6b45', { deep: 400 }))\nphysics.ground(points, { x: 5000, friction: 0.05 })   // ice" },
      { h: 'Joints' },
      'First say what hangs, then what it hangs on. With `null` that is the world. `x` and `y` are where, seen from what hangs:',
      { code: "const door = scene.add(new Rect(60, 8, '#fff', { x: 30 }))\nphysics.add(door, { width: 60, height: 8, turns: true })\nphysics.hinge(door, null, { x: -30, min: -1, max: 1 })\n\nconst car = scene.add(new Rect(80, 20, '#ffd60a'))\nconst tyre = scene.add(new Circle(12, '#333', { x: -28, y: 14 }))\nphysics.add(car, { width: 80, height: 20, mass: 4, turns: true })\nphysics.add(tyre, { radius: 12, turns: true, friction: 1 })\nconst wheel = physics.wheel(tyre, car, { bounce: 4, speed: 20, force: 1500 })\nwheel.speed = 0                 // brake" },
      { list: [
        ['hinge', 'A pin around which both turn. `min` and `max` limit it, and `speed` with a `torque` makes it a motor.'],
        ['wheel', 'Goes up and down on a spring, and turns. `force` is how hard it pushes on the ground.'],
        ['rope', 'Holds only when it is tight, at its `length`.'],
        ['spring', 'Pulls and pushes towards its `length`. `bounce` is how often per second it swings, `damping` how soon it stops.'],
        ['weld', 'Holds two bodies together as one.'],
      ] },
      'What is joined does not collide with each other, unless you say `collide: true`. A body can have as many joints as you like. They go when one of its two things is removed, or with `joint.remove()`.',
      'Every joint can break. `load` is what it holds now:',
      { code: "physics.broke((joint) => { if (joint instanceof Rope) console.log('Snap!', joint.body.at) })\n\nconst lamp = scene.add(new Circle(6, '#ffd60a', { y: 80 }))\nphysics.add(lamp, { radius: 6 })\nphysics.rope(lamp, null, { length: 80, breaks: 5000 })" },
      'If things are much heavier than what carries them, give `Physics` more `substeps`.',
    ],
    demo: Car, hint: 'Left and right arrow keys, or hold a finger where you want to go.', note: 'Each plank of the bridge hangs on the one before.', source: [car],
  },
  {
    id: 'machines', group: 'World', title: 'Lifts, pulleys and gears',
    lead: 'Three more joints, for things that people build.',
    body: [
      { h: 'Slider' },
      'Goes along a line and does not turn. `angle` is the way of the line, 0 is to the right. `min` and `max` count from where it starts:',
      { code: "const lift = scene.add(new Rect(100, 10, '#fff'))\nphysics.add(lift, { width: 100, height: 10, turns: true })\nconst motor = physics.slider(lift, null, { angle: -Math.PI / 2, min: 0, max: 200, speed: 60, force: 8000 })\n\nmotor.speed = 0         // it stays where it is\nmotor.speed = -60       // and comes down" },
      '`force` is how strong its motor is. Without one it slides freely, like a drawer. With another thing instead of `null`, the line belongs to that, and turns with it.',
      { h: 'Pulley' },
      'A rope over two rolls. The rolls are places in the world:',
      { code: "const stone = scene.add(new Rect(20, 20, '#889', { x: 100 }))\nconst bucket = scene.add(new Rect(20, 20, '#fff'))\nphysics.add(stone, { width: 20, height: 20, mass: 3 })\nphysics.add(bucket, { width: 20, height: 20 })\nphysics.pulley(bucket, stone, { rollX: 0, rollY: -200, toRollX: 100, toRollY: -200 })" },
      'With `ratio: 2`, the bucket goes twice as far as the stone, and lifts it with twice its weight. The rope pulls, but it does not push. It is not drawn, so give it a line in `draw`.',
      { h: 'Gear' },
      'Two wheels with teeth. Each needs a `hinge` that holds it:',
      { code: "const big = scene.add(new Circle(40, '#fff')), small = scene.add(new Circle(20, '#fff', { x: 60 }))\nphysics.add(big, { radius: 40, turns: true })\nphysics.add(small, { radius: 20, turns: true })\nphysics.hinge(big, null, { speed: 2, torque: 1e6 })\nphysics.hinge(small)\nphysics.gear(small, big, { ratio: 2 })      // twice as fast, the other way around" },
      'Below 0 both turn the same way, as with a chain. All three can break, like the other joints.',
    ],
    demo: Machine, hint: 'Hold the pointer down.', note: 'One motor turns the big wheel, another one moves the lift. The bucket only becomes heavier.', source: [machine],
  },
  {
    id: 'tiles', group: 'World', title: 'Tiles and characters',
    lead: 'Build a level from tiles, and let someone run and jump through it.',
    body: [
      { code: "import tilesPng from './tiles.png'\n\nconst size = { frameWidth: 16, frameHeight: 16 }\nconst sheet = new Sheet(tilesPng, size)\nconst map = TileMap.fromText([\n  '..........',\n  '.@...==...',\n  '##########',\n], {\n  '#': { tile: 0, kind: 'solid' },\n  '=': { tile: 1, kind: 'one-way' },\n}, { tileWidth: 16, sheet })\n\nmap.find('@')              // where the hero starts\nmap.set(3, 1, 0)           // change a tile while the game runs\nscene.add(new Tiles(map))    // to see it\nphysics.tiles(map)          // to run into it" },
      'Only the tiles on screen are drawn, so a level can be large. If the tiles are not at 0, 0, or can move, give `physics.tiles` the `Tiles` and not only the map.',
      { h: 'From the Tiled editor' },
      'Tiled is a free editor for such maps. Save the map as JSON, with the tileset embedded:',
      { code: "import file from './level.tmj'\nimport tilesPng from './tiles.png'\n\nconst size = { frameWidth: 16, frameHeight: 16 }\nconst sheet = new Sheet(tilesPng, size)\nconst level = tiled(file, sheet)\n\nclass Level extends Scene {\n  assets = [sheet]\n  physics = new Physics()\n  enter() {\n    const { ground } = level.layers      // by their names in Tiled\n    this.physics.tiles(this.add(new Tiles(ground)))\n    for (const { type, x, y } of level.objects) {\n      if (type === 'coin') this.add(new Circle(5, '#ffd60a', { x, y }))\n    }\n    this.camera.limits = ground.bounds\n  }\n}" },
      'Tiles collide if they have the property `solid`, `oneWay` or `slope` in Tiled, or if their whole layer has it. If something in a map cannot be used, the error says what to change.',
      { h: 'Slopes' },
      'A tile can be ground that rises. Say how high it is at its left and right edge, from 0 to 1. In Tiled, that is the property `slope` with a text such as `0,1`.',
      { code: "const hills = TileMap.fromText([\n  '...ab##cd....',\n  '#############',\n], {\n  '#': { tile: 0, kind: 'solid' },\n  a: { tile: 2, kind: { slope: [0, 0.5] } },     // two tiles for a gentle one\n  b: { tile: 3, kind: { slope: [0.5, 1] } },\n  c: { tile: 4, kind: { slope: [1, 0.5] } },\n  d: { tile: 5, kind: { slope: [0.5, 0] } },\n}, { tileWidth: 16 })" },
      'Characters walk up and down on them, balls roll, and boxes slide unless their `friction` holds them. A flipped tile is a flipped slope. There are no slopes on ceilings.',
      { h: 'Someone who runs and jumps' },
      'Characters in games do not behave like crates. A `Mover` goes exactly as fast as you say, stops at walls, slides along them, and rides on what moves:',
      { code: "class Level extends Scene {\n  actions = { left: ['KeyA'], right: ['KeyD'], jump: ['Space'] }\n  physics = new Physics()\n  hero = this.add(new Rect(12, 18, '#ffd60a'))\n  mover = new Mover(this.physics.add(this.hero, { width: 12, height: 18, mass: 0 }))\n\n  step(dt: number) {\n    const { input, mover } = this\n    this.physics.step(dt)\n    mover.vx = input.axis('left', 'right') * 120\n    mover.vy += 900 * dt\n    if (input.pressed('jump', 0.1) && mover.air < 0.1) mover.vy = -320\n    mover.move(dt)\n  }\n}" },
      { list: [
        ['floor, ceiling, wall', 'What it ran into. `wall` is -1 for left and 1 for right.'],
        ['air', 'Seconds since it stood on something. With `air < 0.1`, a jump just after running off an edge still counts.'],
        ['ground', 'What it stands on.'],
        ['lean', 'How the ground leans, as a rotation. Good for the `rotation` of its picture.'],
        ['drop', 'While true, it falls through one-way ground.'],
      ] },
    ],
    demo: Climb, hint: 'Arrow keys and Space, a gamepad, or hold a finger where you want to go.', note: 'The level is the text at the top.', source: [climb],
  },
  {
    id: 'seeing', group: 'World', title: 'Seeing and finding the way',
    lead: 'What is between two points, and how to get around it.',
    body: [
      { h: 'Can they see each other?' },
      '`physics.ray` goes straight from one point to another, and tells what it hits first:',
      { code: "const { walls, folk } = layers('walls', 'folk')\nconst guard = { x: 0, y: 0 }, thief = { x: 200, y: 40 }\n\nconst hit = physics.ray(guard, thief, { hits: walls })\nif (!hit) console.log('I can see you!')\nelse console.log(`A wall, ${hit.distance} away`)" },
      { list: [
        ['thing', 'What it hit: a thing with a body, the `Tiles`, or a `Ground`.'],
        ['x, y', 'Where.'],
        ['normal', 'Straight away from the surface. A ball or a laser bounces around it.'],
        ['distance', 'From the start.'],
      ] },
      'It can start in the middle of a character, because bodies in which it starts do not count. Leave out `hits` for everything, or `ignore` one thing.',
      { h: 'Around the walls' },
      '`path` finds the shortest way through a map that is seen from above. It gives you the corners where the way turns, or `null` if there is none:',
      { code: "const map = TileMap.fromText(['...', '.#.', '...'], {\n  '#': { tile: 0, kind: 'solid' },\n}, { tileWidth: 48 })\nconst from = { x: 24, y: 24 }, to = { x: 120, y: 120 }\nconst way = path(map, from, to, { size: 14 })\nfor (const corner of way ?? []) console.log(corner.x, corner.y)" },
      'With `size`, a large character stays out of gaps that are too narrow. With `diagonal: false` it goes only left, right, up and down. Points are counted from the corner of the map, as in `map.at`.',
      'A new way for each character in each step would be a waste. A few times per second is enough, or when the goal has moved.',
    ],
    demo: Guard, hint: 'Click where the guard should go.', note: 'The light is made of 61 rays, and the white line is the path.', source: [guard],
  },
  {
    id: 'tilted', group: 'World', title: 'Worlds seen at an angle',
    lead: 'Houses with floors, a roof that opens, and light that stops at walls. The game still counts flat, as if seen from above.',
    body: [
      'Give a scene an isometric `view`, and it is drawn at an angle. Nothing else changes: `x` and `y` are still a place on the ground, so physics, rays, scripts and sounds stay as they are. Pointers are turned back into the world for you.',
      { code: "import groundPng from './ground.png'\nimport wallsPng from './walls.png'\n\nconst ground = new Sheet(groundPng, { frameWidth: 64, frameHeight: 32 })\nconst walls = new Sheet(wallsPng, { frameWidth: 64, frameHeight: 96 })\n\nclass Valley extends Scene {\n  view = isometric({ tile: 32, width: 64, height: 32, level: 48 })\n  land = new Land({\n    columns: 40, rows: 40, sheet: ground,\n    kinds: {\n      grass: 0, plank: 1,\n      logs: { sheet: walls, wall: [0, 1], cut: [2, 3] },\n      door: { sheet: walls, wall: [4, 5], open: [6, 7] },\n    },\n  })\n  enter() {\n    this.land.ground(4, 7, 'grass')\n    this.land.wall(4, 7, 'north', 'logs').wall(5, 7, 'north', 'door')\n    this.land.setOpen(5, 7, 'north', true)\n  }\n}" },
      { list: [
        ['ground', 'What lies on a tile. The top of the frame is its back corner.'],
        ['wall', 'Stands on the edge between two tiles, and is thin. One frame for the north side, one for the west. `cut` is the same wall, cut off, to look over it.'],
        ['object', 'Stands on a tile: a tree, a table. `solid` stops bodies, and `clear` lets them look over it. The bottom of the frame is the front corner.'],
        ['stairs', 'Lead to the next floor, four frames for four ways.'],
      ] },
      'Things are sorted between all of that. Their `floor` says on which one they are, and `up` how high above it something is, for arrows and jumps. `facing(angle)` says which of eight pictures to show.',
      { h: 'Going in' },
      'Tell the land whom it is about, with `land.follow = hero`. When they walk into a house, its roof and upper floors disappear, and the walls in front are cut off. A tree in front of them lets you see through.',
      '`land.path` finds a way over the stairs, too. Those on different floors do not collide or see each other.',
      { code: "const land = new Land({ kinds: { grass: 0, steps: { stairs: [1, 2, 3, 4] } }, columns: 20, rows: 20, floors: 2 })\nland.stairs(6, 3, 'east', 'steps')         // two tiles long, and up on the third\n\nconst way = land.path({ x: 40, y: 40 }, { x: 300, y: 112, floor: 1 }, { size: 18 })\nfor (const p of way ?? []) console.log(p.x, p.y, p.floor)" },
      { h: 'Light and sight' },
      '`sky` is the daylight. It comes in through doors and windows. A `Light` is a thing: add it to the one who carries it. It stops at walls. With a `sight`, only what somebody can see is bright, and what you give to `hideUnseen` is only drawn there:',
      { code: "const land = new Land({ kinds: { grass: 0 }, columns: 20, rows: 20 })\nconst hero = scene.add(new Circle(8, '#fff'))\nhero.add(new Light({ radius: 160, color: '#ffc878' }))\nconst deer = land.hideUnseen(scene.add(new Circle(8, '#a86', { x: 200 })))\n\nland.sky = '#4a5a90'\nland.sight = { from: hero, looks: 0, spread: 2.4, reach: 480, near: 60 }\nif (land.sees(deer) > 0.5) console.log('There it is!')" },
      { h: 'A large land' },
      'With `piece`, the land is made while somebody walks through it, in parts. Only those that are near are awake, so a step costs the same in a small land and in a huge one. `piece` has to make the same each time: use `hash` or `noise`, and not chance. What lives there is one of the `things`, which say how to make it and what to keep of it:',
      { code: "class Deer extends Circle { health = 3 }\ninterface Kept { x: number; y: number; health?: number }\n\nconst land = new Land({\n  kinds: { grass: 0, dry: 1 }, columns: 500, rows: 500, size: 16,\n  piece: (land, part) => {\n    for (let r = part.top; r < part.bottom; r++) for (let c = part.left; c < part.right; c++) {\n      land.ground(c, r, noise(c / 8, r / 8) > 0.6 ? 'dry' : 'grass')\n      if (hash(c, r) < 0.01) land.add('deer', { x: c * 32, y: r * 32 })\n    }\n  },\n  things: {\n    deer: {\n      make: ({ x, y, health = 3 }: Kept) => Object.assign(new Deer(8, '#a86', { x, y }), { health }),\n      keep: ({ x, y, health }: Deer) => ({ x, y, health }),\n    },\n  },\n})\nconst game = saved('my-game/land', land.save())    // only what is different from what `piece` makes\nland.load(game.value)" },
      'Set `land.physics` to your physics, and its walls stop bodies. Press F2 in development to see them.',
    ],
    demo: Cabin, hint: 'Click where the hunter should go, also into the cabin.', note: 'The roof is a second floor, and the lamp inside shines out of the door.', source: [cabin],
  },
  {
    id: 'camera', group: 'World', title: 'Camera and particles',
    lead: 'Follow the player, shake when it hurts, and throw sparks.',
    body: [
      'The point 0, 0 is in the middle of the screen, and y points down. Move the camera with `camera.x`, `camera.y` and `camera.zoom`. `camera.fit(400, 300)` zooms so that at least that much can be seen.',
      { code: "class Level extends Scene {\n  hero = this.add(new Circle(8, '#fff'))\n  enter() {\n    this.camera.follow(this.hero, { smooth: 0.1, ahead: 0.3 })\n    const size = { right: 2400, bottom: 600 }\n    this.camera.limits = { left: 0, top: 0, ...size }\n  }\n  hurt() { this.camera.shake(6, 0.3) }\n}" },
      { list: [
        ['smooth', 'Seconds until half of the way is done.'],
        ['ahead', 'Look this many seconds ahead, where the target is going.'],
        ['restX, restY', 'How far the target can go before the camera moves.'],
        ['camera.shiftX, camera.shiftY', 'Look beside the target, in parts of the screen. For a menu that covers one side.'],
        ['camera.limits', 'The camera never shows what is outside. A level smaller than the screen goes in the middle.'],
      ] },
      'Some people feel sick when the picture shakes. Let them turn it off.',
      { h: 'Particles' },
      'Dust, sparks and smoke are only for looks, and there are many of them. `Particles` makes them much cheaper than things of their own. Add it to the scene, and it moves and draws them:',
      { code: "class Level extends Scene {\n  dust = this.add(new Particles({\n    life: [0.2, 0.5],            // anything between the two\n    speed: [20, 80],\n    angle: -Math.PI / 2,         // up\n    spread: 1,\n    size: 6, sizeTo: 0,\n    colors: ['#ffffff', '#ffffff00'],\n  }))\n  step(dt: number) { this.dust.stream(0, 0, 30, dt) }   // 30 per second\n  pointerDown(p: Pointer) { this.dust.burst(p.x, p.y, 20) }\n}" },
      'Give it a `sheet` and `frames` for pictures instead of dots.',
    ],
    demo: Sparks, hint: 'Click for a burst.', note: 'Two kinds of particles follow the ball. A click adds a burst and shakes the camera.', source: [sparks],
  },
  {
    id: 'looks', group: 'World', title: 'Light, trails and transitions',
    lead: 'Small things that make a game look finished.',
    body: [
      { h: 'From scene to scene' },
      'Give `game.go` a transition. The picture closes while the next scene loads, and then opens on it:',
      { code: "class Level extends Scene {\n  hero = this.add(new Circle(8, '#fff'))\n  won() { this.game.go(Level, fade()) }\n  lost() { this.game.go(Level, iris({ at: this.hero, seconds: 1.2 })) }\n  next() { this.game.go(Level, wipe(90, { color: '#1d2737' })) }\n}" },
      { list: [
        ['fade()', 'Through one color.'],
        ['wipe(angle)', 'A straight edge. 0 degrees goes from left to right, 90 from top to bottom.'],
        ['iris()', 'A round hole that closes on the middle, or on something in the world.'],
      ] },
      'The old scene goes on while it closes, but the player cannot do anything in it any more. For one of your own, write a shader. Its `value` goes from 0, where all can be seen, to 1, where nothing can:',
      { code: "const blinds = shader(({ x, color, value }) =>\n  fract(x * 8) < value ? color : '#00000000')\n\nclass Menu extends Scene {\n  start() { this.game?.go(Scene, transition(blinds, 0.8)) }\n}" },
      { h: 'Light' },
      'With `glow`, a shape or sprite adds its color to what is behind it, as light does. Red and green make yellow. Particles can do it too.',
      { code: "const glow = true\nscene.add(new Circle(30, '#ff7a1a', { glow }))\nscene.add(new Particles({ glow, colors: ['#ffd60a', '#ff000000'] }))" },
      { h: 'Lines and trails' },
      { code: "scene.add(new Line([0, 0, 40, 20, 80, 0], '#fff', { width: 4 }))\n\nclass Night extends Scene {\n  star = this.add(new Circle(6, '#ffd60a'))\n  tail = this.star.add(new Trail({\n    seconds: 0.5, width: 12, color: '#ffd60a', colorTo: '#ff000000', z: -1,\n  }))\n}" },
      'The points of a line are x, y, x, y and so on, seen from its place. Clear lines have no darker spots where their pieces meet. Put a trail into what leaves it. If that jumps to another place, call `trail.cut()`.',
      { h: 'Far away' },
      'A `Backdrop` moves less than the world in front of it. `follow: 0` stays on the screen, and `follow: 1` moves with everything else.',
      { code: "import hillsPng from './hills.png'\n\nconst hills = new Sheet(hillsPng)\nscene.add(new Backdrop(hills, { follow: 0.3, repeat: 'x', driftX: -4, z: -10 }))" },
    ],
    demo: Comets, hint: 'Watch what happens where they meet.', note: 'Two backdrops, a line, and three comets with trails that glow.', source: [comets],
  },
  {
    id: 'pen', group: 'World', title: 'Drawing by hand', headline: 'Draw by hand',
    lead: 'Circles, lines and text without things, masks, and pictures that you draw into.',
    body: [
      'Some things are easier to draw again in every frame than to keep as things: a health bar, an aiming line, a small map. Give your scene a method `draw`. It gets a `Pen`, and draws over everything in the world:',
      { code: "class Hunt extends Scene {\n  hero = this.add(new Circle(8, '#fff'))\n  health = 0.7\n  draw(g: Pen) {\n    const { x, y } = g.place(this.hero)    // where it is in this frame\n    g.rect(x, y - 30, 40, 5, '#00000080', { radius: 2 })\n    g.rect(x - 20 + this.health * 20, y - 30, this.health * 40, 5, '#5ad17a', { radius: 2 })\n    g.line([x, y, x + 80, y], '#ffffff80', { width: 2 })\n    g.text('Run!', x, y - 44, { size: 14 })\n  }\n}" },
      'x and y are always the middle. There is also `circle`, `polygon`, `image` for a frame of a sheet, and `mesh`. To draw between other things, use a `Drawing`. 0, 0 is then its place, and it turns along:',
      { code: "scene.add(new Drawing((g) => g.circle(0, 0, 8, '#ffd60a'), { x: 40, z: 1 }))" },
      { h: 'Places, masks and blending' },
      'These three take a function, and count for everything that it draws:',
      { code: "class Cave extends Scene {\n  draw(g: Pen) {\n    g.at({ x: 100, rotation: 0.5, scale: 2 }, () => g.rect(0, 0, 10, 10, '#fff'))\n\n    // dark everywhere, except around the lamp\n    g.mask((m) => m.circle(0, 0, 80, '#fff'), () => g.rect(0, 0, 900, 900, '#000000d0'), { outside: true })\n\n    // blue evening light\n    g.blend('multiply', () => g.rect(0, 0, 900, 900, '#8090d0'))\n  }\n}" },
      'What is half clear in a mask shows half of what is drawn. One mask can be in another. Each needs a picture as large as the screen, so use a few, and not one for every enemy.',
      { list: [
        ["'add'", 'Light. The same as `glow`.'],
        ["'multiply'", 'Shade, or ink on paper. White changes nothing.'],
        ["'screen'", 'Softer light, that never gets brighter than white.'],
        ["'erase'", 'Takes away what is on a `Canvas`.'],
      ] },
      { h: 'A picture to draw into' },
      'What you draw on a `Canvas` stays there. So it can collect footprints, paint or scorch marks, thousands of them, and still costs as much as one picture. It is a `Sheet`: show it with a `Sprite`, with `image()` in the interface, or as particles.',
      { code: "const ground = new Canvas(1024, 512)    // 0, 0 is its corner, and a unit is a pixel\nground.clear('#e8f0ff')\nscene.add(new Sprite(ground, { z: -10 }))\n\nconst step = (x: number, y: number) =>\n  ground.draw((g) => g.circle(x + 512, y + 256, 3, '#b8c8e8'))" },
      'After a new graphics driver, for example, a browser loses what is on it. Pass `restore: (g) => …` to draw what matters again. `free()` gives its memory back.',
      { h: 'Bent pictures' },
      'A `Mesh` puts a picture on triangles. `grid` makes an even net of them, and your function says where each point is:',
      { code: "import flagPng from './flag.png'\n\nclass Fort extends Scene {\n  assets = [new Sheet(flagPng)]\n  time = 0\n  wave = () => grid(12, 6, (u, v) => [u * 90, v * 50 + Math.sin(u * 6 - this.time * 4) * u * 6])\n  flag = this.add(new Mesh(this.assets[0], this.wave()))\n  frame(dt: number) {\n    this.time += dt\n    Object.assign(this.flag, this.wave())\n  }\n}" },
      'With `colors`, one for each point, it also makes soft gradients, with or without a picture.',
      { h: 'Pixels and screenshots' },
      { code: "const map = Sheet.empty(64, 64)          // or a Sheet from a file\nmap.setPixel(3, 5, '#5ad17a')\nmap.getPixel(3, 5) === color('#5ad17a')\n\nasync function photo(game: Game) {\n  const picture = await game.picture()   // or of a canvas: game.picture(canvas)\n  await picture.save('My best round')    // a PNG file for the player\n  return picture.sheet()                 // or show it in the game\n}" },
      'Reading a canvas takes until the graphics card is done, a few frames. Rules of your game should not wait for that: keep what they need in numbers, or in a small `Sheet.empty`.',
    ],
    demo: Paint, hint: 'Move the pointer to paint. A click changes the color.', note: 'The floor and the flag show the same canvas. The dark around the ball is a mask.', source: [paint],
  },
  {
    id: 'sound', group: 'World', title: 'Sound',
    lead: 'Play files, or make sounds from a formula.',
    body: [
      { code: "import doorWav from './door.wav'\n\nconst door = new Sound(doorWav)\nconst beep = synth(0.2, (t) =>\n  Math.sin(t * 5000) * Math.exp(-t * 20))\n\nclass Level extends Scene {\n  assets = [door, beep]\n  enter() {\n    const { audio } = this\n    const voice = audio.play(door, { loop: true, volume: 0.4 })\n    voice.setVolume(0.2)\n    voice.stop(1)               // fades out for a second\n    audio.play(beep, { pan: -0.5, rate: 1.5 })\n    audio.volume.value = 0.8    // everything\n  }\n}" },
      'For `synth` you write a function that gives the sample at `t` seconds, from -1 to 1. `rate: 2` plays an octave higher and twice as fast. While it plays, `voice.setRate()` changes that, for a motor that follows the speed.',
      'Sounds end with their scene, unless you play them with `keep: true`. Browsers stay silent until the first click or key. In tests, scenes are silent.',
      'WAV, OGG and MP3 files play everywhere. MP3 adds a little silence that a loop would let you hear in some programs, so take OGG for music. Browsers also play the other formats they know.',
      { h: 'While it plays' },
      { code: "class Radio extends Scene {\n  voice = this.audio.play(synth(Infinity, () => 0))\n  touch() {\n    this.voice.pause()\n    this.voice.seek(12.5)         // seconds from its start\n    this.voice.resume()\n    return this.voice.time\n  }\n}" },
      '`audio.pause()` and `audio.resume()` do that with everything that plays, for a pause menu.',
      { h: 'Without an end' },
      'With `Infinity`, a formula is asked for every sample while it plays. So it can use what changes in your game. When the pitch changes, count the phase yourself, or it crackles. `dt` is the time from one sample to the next:',
      { code: "class Drive extends Scene {\n  speed = 0\n  phase = 0\n  motor = synth(Infinity, (t, dt) => {\n    this.phase = (this.phase + dt * (60 + this.speed)) % 1\n    return (this.phase * 2 - 1) * 0.2\n  })\n  enter() { this.audio.play(this.motor) }\n}" },
    ],
    demo: Piano, hint: 'Click the keys, or press 1 to 6.', note: 'One sound, played at six speeds.', source: [piano],
  },
  {
    id: 'effects', group: 'World', title: 'Channels and effects',
    lead: 'Put sounds together, change them all at once, and let them come out of a cave.',
    body: [
      'A `Channel` is for sounds that belong together. It has one volume, and effects that are done one after the other:',
      { code: "const cave = new Channel({ volume: 0.8, effects: [echo({ seconds: 0.3 }), room({ seconds: 2 })] })\nconst drop = synth(0.2, (t) => Math.sin(t * 4000) * Math.exp(-t * 20))\n\nclass Mine extends Scene {\n  assets = [drop]\n  enter() {\n    this.audio.play(drop, { through: cave })\n    cave.volume.value = 0.4        // a signal, so a slider can change it\n    this.audio.pause(cave)         // and later resume(cave)\n  }\n}" },
      { list: [
        ['muffle(hz)', 'Takes away what is higher: 900 is behind a door, 400 under water.'],
        ['thin(hz)', 'Takes away what is lower: 800 is a telephone.'],
        ['echo({ seconds, again, mix })', 'The same again. `again` is how much of it comes once more, `mix` how loud it is.'],
        ['room({ seconds, mix })', 'Walls. 0.5 seconds is a cellar, 4 a cathedral.'],
        ['crush(bits)', 'An old computer, or a bad radio. 4 is rough.'],
      ] },
      'Every setting can be a signal, to change it while it plays. Music takes `through` as well. One channel can go through another, so `new Channel({ through: all })` has its own volume and that of `all`.',
      { h: 'The whole game' },
      'In the end everything goes through `audio.main`. This makes the game sound far away while its menu is open:',
      { code: "const door = signal(20000)        // so high that nothing is missing\n\nclass Level extends Scene {\n  enter() { this.audio.main.effects = [muffle(door)] }\n  openMenu() { door.value = 500 }\n  closeMenu() { door.value = 20000 }\n}" },
      { h: 'The microphone' },
      { code: "async function shout(audio: Audio) {\n  const taken = await record(3)       // seconds\n  if (taken) audio.play(taken, { rate: 1.5 })\n}" },
      'Browsers ask the player first. If they say no, or if there is no microphone, you get `null`. To stop earlier, pass the `signal` of an `AbortController`. For an Android app, put `microphone = true` into your `Window`.',
    ],
    demo: Places, hint: 'Listen to the drops, move to another place, and hold the pointer down.', note: 'The tone is made while it plays, so it follows the pointer.', source: [places],
  },
  {
    id: 'hearing', group: 'World', title: 'Music and where sounds come from',
    lead: 'Hear someone behind the corner, and let the music change with what happens.',
    body: [
      { h: 'A place for a sound' },
      'Say what a sound is `at`, a thing or a point. The camera hears it: louder when it is near, and from its own side.',
      { code: "const steps = synth(0.1, (t) => Math.sin(t * 700) * Math.exp(-t * 40))\n\nclass Museum extends Scene {\n  assets = [steps]\n  guard = this.add(new Circle(8, '#fff', { x: 200 }))\n  walk() {\n    this.audio.play(steps, { at: this.guard, reach: 300 })\n  }\n}" },
      'From `reach` on, nothing can be heard. While it plays, the sound follows the thing and the camera, so a `loop` can be the hum of a machine. If the thing is removed, the sound ends where that was.',
      { h: 'Music' },
      { code: "const calm = synth(8, (t) => Math.sin(t * 700) * 0.2)\nconst chase = synth(4, (t) => Math.sin(t * 900) * 0.2)\n\nclass Museum extends Scene {\n  assets = [calm, chase]\n  enter() { this.audio.music(calm, { volume: 0.6 }) }\n  seen() { this.audio.music(chase, { fade: 0.3 }) }\n  lost() { this.audio.music(calm, { fade: 3 }) }\n  end() { this.audio.music(null) }\n}" },
      'Music repeats, and goes on in the next scene. If that scene asks for the same music, it does not start again. With another one, the two fade over in `fade` seconds. Call it again with another `volume` to change that.',
    ],
    demo: Steps, hint: 'Click somewhere to turn the sound on and send the walker there.', note: 'You are the white dot. Outside of the ring, you hear nothing.', source: [steps],
  },
  {
    id: 'video', group: 'World', title: 'Films', headline: 'Show a film',
    lead: 'For the story between two levels, or for a television in the corner of a room.',
    body: [
      'A `Video` is a picture like a `Sheet`. Sprites, `image()` and `g.image` show it, and masks, shaders and lights work on it:',
      { code: "import introMp4 from './intro.mp4'\n\nconst intro = new Video(introMp4)\n\nclass Story extends Scene {\n  assets = [intro]\n  enter() {\n    this.add(new Sprite(intro))\n    this.play(this.show())\n  }\n  *show(): Script {\n    intro.play(this.audio)\n    yield () => intro.done\n    this.game.go(Scene)\n  }\n  keyDown() { this.game.go(Scene) }     // let them skip it\n}" },
      { list: [
        ['play(audio, options)', 'From the start, or from where it was paused. `loop`, `volume` and `through` are as for sounds. Without `audio` it is silent.'],
        ['pause(), seek(seconds)', 'Stand still, and jump.'],
        ['time, seconds, playing, done', 'Where it is, how long it is, and whether it plays or is over.'],
      ] },
      'Its sound goes through your channels, so an `echo` or the volume of your options work on it. The film ends with its scene.',
      { h: 'Which files' },
      'Use MP4 files with H.264 and AAC, which play in browsers, on Android and on Windows. 1280 by 720 is a good size, because on Windows the pictures are made by the processor. The whole sound is unpacked while loading, about 20 MB for each minute, so keep it to a few minutes. With `ffmpeg`:',
      { code: "# ffmpeg -i film.mov -vf scale=1280:-2 -c:v libx264 -crf 23 -pix_fmt yuv420p -c:a aac -movflags +faststart intro.mp4" },
      'Before the first click browsers allow no sound. The film plays anyway, and the sound joins it later.',
    ],
    demo: Cinema, hint: 'Press the button. The film has a sound.', note: 'One film, shown twice.', source: [cinema],
  },
  {
    id: 'files', group: 'World', title: 'Files, threads and the web',
    lead: 'Keep whole worlds, work on them without a pause, and ask a server for the best scores.',
    body: [
      { h: 'Files' },
      'For settings and other small things, `saved` is all you need. Use `files` for more: slots for saved games, levels that players made, pictures.',
      { code: "interface Slot { level: number; bag: string[] }\n\nclass Camp extends Scene {\n  async keep(level: number, bag: string[]) {\n    await files.write('my-game/slots/1.json', { level, bag })\n  }\n  async load() {\n    const slot = await files.json<Slot>('my-game/slots/1.json')     // null if it is not there\n    const all = await files.list('my-game/slots')                    // name, size, changed\n    console.log(slot?.level, all.length)\n  }\n}" },
      '`write` keeps text and a `Uint8Array` as they are, and makes JSON of everything else. Read them with `text`, `bytes` or `json`, and delete with `remove`. On Windows they are real files in `%APPDATA%/glyde/files`. In browsers and Android apps they are in the storage of the page, which players can clear. A crash never leaves half a file.',
      { h: 'Work on another thread' },
      'If something takes longer than a frame, such as making a world, the game would stand still. `background` moves it away:',
      { code: "// At the top of a file, not inside of anything.\nconst makeCave = background((seed: number) => {\n  const cells = new Uint8Array(1_000_000)\n  for (let i = 0; i < cells.length; i++) cells[i] = noise(i % 1000 / 20 + seed, i / 20_000) > 0.5 ? 1 : 0\n  return cells\n})\n\nclass Loading extends Scene {\n  async start() {\n    const cells = await makeCave(7)\n    console.log(cells.length)\n  }\n}" },
      'What goes in and comes out is copied, so it can be numbers, text, lists and objects, but no functions and nothing of the scene. It cannot see what changes in the game, only what you give it. A mistake in there arrives where you wait for it. Up to four of them work at the same time, and more wait for their turn.',
      'The other thread reads the files of your game from the start. So do not open windows or connections at the top of a file.',
      { h: 'Ask a server' },
      '`fetch` and `WebSocket` are there on Windows as well, so there is nothing new to learn. `untilExit` of a scene ends what still runs when the player leaves it:',
      { code: "class Scores extends Scene {\n  best = signal('…')\n  enter() { void this.ask() }\n  async ask() {\n    try {\n      const answer = await fetch('https://example.com/best', { signal: AbortSignal.any([this.untilExit, AbortSignal.timeout(8000)]) })\n      if (!answer.ok) throw new Error(String(answer.status))\n      this.best.value = String((await answer.json()).score)\n    } catch {\n      if (!this.untilExit.aborted) this.best.value = 'not now'\n    }\n  }\n}" },
      'In a browser, the server has to allow the page of your game (CORS). For an Android app, put `internet = true` into your `Window`, or every request fails.',
    ],
    demo: Cave, hint: 'Click for another cave, and reload the page.', note: 'The dot goes on while the other thread digs.', source: [cave],
  },
  {
    id: 'online', group: 'World', title: 'Playing together online',
    lead: 'Meet in a room, show each other where you are, and tell what happens.',
    body: [
      { code: "type Place = { x: number; y: number; looks: string }\n\nclass Meadow extends Scene {\n  hero = this.add(new Circle(10, '#fff'))\n  room: Room<string, Place> | null = null\n\n  async start(code: string) {\n    this.room = await join<string, Place>(`wss://play.example.com/${code}`, { name: 'Ada', signal: this.untilExit })\n    this.room.hear((message, from) => console.log(`${from.name}: ${message}`))\n    this.room.send('hello')\n  }\n  step() {\n    const { x, y } = this.hero\n    this.room?.share({ x, y, looks: 'left' })\n  }\n  draw(g: Pen) {\n    for (const { shared } of this.room?.others ?? []) if (shared) g.circle(shared.x, shared.y, 10, '#ffd60a')\n  }\n}" },
      'Everyone with the same address is in the same room. There are two ways to say something:',
      { list: [
        ['share(state)', 'How things are now, such as where you are. Call it in every step. It sends 20 times a second at most, and nothing if nothing changed.'],
        ['send(message, to?)', 'What happened, such as a shot. It arrives once and in order, at everybody or at one guest.'],
      ] },
      'Numbers in `shared` move smoothly from one message to the next. That is why the others are shown a tenth of a second late. After a `share(state, { jump: true })` they do not see you fly to the new place.',
      { h: 'Who decides?' },
      'If every player spawned the enemies, there would be too many. `room.host.value` is true for exactly one player, the one who is there for the longest. Let that one do it, and share it. If they leave, it is somebody else, so everyone should know enough to go on.',
      { h: 'The server' },
      'Somebody has to pass the messages on. A small server for that comes with the engine:',
      { code: "# glyde relay --port 8080" },
      'It runs wherever Bun runs, and knows nothing about your game. A game on an `https` page can only use `wss`, so put it behind something that has a certificate, as most hosts do by themselves. Up to 16 can be in one room.',
      'To try things out, use `local:` instead, as in `join(\'local:test\')`. Then the room is in this browser, and two tabs can meet without a server.',
      { h: 'What to look out for' },
      { list: [
        ['Cheating', 'What others send comes from their computers, and they can send anything. Check it before you use it.'],
        ['Lost connections', 'Phones close them when they sleep. `room.joined` is then false, and you can `join` again.'],
        ['Fast games', 'There is no rewinding or guessing ahead. It is right for games with friends, and not for shooters where milliseconds count.'],
        ['Android', 'An app needs `internet = true` in its `Window`.'],
      ], plain: true },
    ],
    demo: Meet, hint: 'Open this page in a second window next to this one, and move in both.', note: 'The robot is in the room like anybody else.', source: [meet],
  },
  {
    id: 'ui', group: 'Interface', title: 'Building an interface',
    lead: 'UI functions run once and return elements. Signals then change single things in place, so nothing is built twice.',
    body: [
      { code: "const score = signal(0)\n\nconst Hud = () => column({ gap: 8 }, [\n  // Follows the signal.\n  text(() => `Score ${score.value}`),\n  button({}, () => { score.value++ }, 'Add one'),\n  // Comes and goes.\n  when(() => score.value > 9, () => text('Ten!')),\n])\n\nclass Level extends Scene {\n  ui() { return Hud() }\n}" },
      { h: 'Signals' },
      { list: [
        ['signal(value)', 'Holds a value. Read and write `.value`. `.peek()` reads without following.'],
        ['computed(() => …)', 'A value that follows others.'],
        ['effect(() => …)', 'Runs now, and again when something it read changes. Returns a function that ends it.'],
        ['live(() => …)', 'Reads the simulation once per frame, for things that are not signals: `live(() => enemies.length)`.'],
      ] },
      { h: 'Elements' },
      { list: [
        ['row, column, stack, box', 'Containers. A `stack` lays its children on top of each other.'],
        ['text, heading', 'Words. `.selectable()` lets people select them.'],
        ['span', "A part with its own look: `text(['Press ', span('Enter', { weight: 700 })])`."],
        ['button, link, input', 'A `link` is a real one in browsers. An `input` writes into a signal.'],
        ['image', 'A frame of a `Sheet`.'],
      ] },
      { h: 'Things that change' },
      { list: [
        ['when(condition, then, otherwise)', 'One thing or another.'],
        ['each(items, key, render)', 'One element per item. An item keeps its element while its key stays.'],
        ['swap(value, render)', 'Builds its content again for each new value.'],
      ] },
      { h: 'For everyone' },
      'In browsers an invisible copy of the interface lies exactly on top of the drawn one. That is why search, focus, screen readers and typing work. Help it along: `.label()` names what has no words, `.role()` says what a box is, `.arrows()` lets the arrow keys move between the buttons inside, and `.autoFocus()` focuses a button when it appears.',
    ],
    demo: Counter, hint: 'Press the buttons, also with Tab and Enter.', note: 'The dots are an `each`, and the sentence is a `when`.', source: [counter],
  },
  {
    id: 'layout', group: 'Interface', title: 'Layout',
    lead: 'Boxes in rows, columns and stacks. If you know flexbox, you know most of it.',
    body: [
      { h: 'Sizes' },
      { list: [
        ["width: 'fit'", 'As large as the content. This is the default.'],
        ["width: 'grow'", 'Takes the space that is left, shared equally with others that grow.'],
        ['width: 200', 'Pixels.'],
        ["width: '50%'", 'Of the parent.'],
        ['minWidth, maxWidth, minHeight, maxHeight', 'Limits, in pixels.'],
      ] },
      { h: 'Placing children' },
      { list: [
        ['gap, padding', 'Space between children, and around them. `padding` takes one number, `[vertical, horizontal]`, or all four sides from the top clockwise.'],
        ['justify', "Along the direction: `'start'`, `'center'`, `'end'` or `'between'`."],
        ['align', "Across it: `'start'`, `'center'`, `'end'` or `'stretch'`."],
        ['place', "Inside a `stack`: `'center'`, `'top-right'`, `'bottom'` and so on."],
        ['scroll: true', 'Scrolls when the content is too tall. Give the box a height, or let it grow.'],
      ] },
      { code: "const full = style({ width: 'grow', height: 'grow', padding: 16 })\n\nconst Screen = () => stack(full, [\n  row({ width: 'grow', justify: 'between' }, [\n    text('Lives 3'),\n    text('Level 2'),\n  ]),\n  column({ place: 'bottom-right', gap: 6 }, ['Map', 'Bag']),\n])" },
      { h: 'Small screens' },
      'There are no breakpoints. Read the width of the screen, and choose. This site does it like this:',
      { code: "class Page extends Scene {\n  ui() {\n    const narrow = live(() => this.camera.width < 760)\n    return swap(() => narrow.value, (small) =>\n      small ? column({}, 'Small') : row({}, 'Large'))\n  }\n}" },
    ],
    demo: Boxes, hint: 'Try the four ways to justify.', note: 'The upper row changes one property. In the lower one, two boxes share what is left.', source: [boxes],
  },
  {
    id: 'styles', group: 'Interface', title: 'Styles',
    lead: 'A style is an object. There are no selectors and no cascade: what you pass is what you get.',
    body: [
      { code: "const panel = style({ padding: 16, radius: 12, fill: '#fff' })\nconst wide = style(panel, { width: 'grow' })   // later values win\n\n// Lists merge, and false is skipped.\nconst Box = (warn: () => boolean) =>\n  column(() => [wide, warn() && { fill: '#ffd60a' }], 'Hello')" },
      'Only text properties pass down to children: `font`, `size`, `weight`, `lineHeight`, `letterSpacing` and `color`.',
      { h: 'Looks' },
      { list: [
        ['fill', 'A color, a `gradient(angle, from, to)`, or a shader.'],
        ['radius, border, shadow', '`border` is `{ width, color }`. `shadow` is `{ x, y, blur, color }`.'],
        ['opacity', 'Of the element and everything in it.'],
      ] },
      { h: 'States and transitions' },
      '`hover`, `press`, `focus` and `disabled` hold changes for that state. `transition` is how many seconds a change of looks takes. If you give a style for `focus`, the usual focus ring is left out, so make it easy to see.',
      { code: "const go = style({\n  padding: [10, 18], radius: 8, fill: '#2340ff', color: '#fff',\n  transition: 0.15,\n  hover: { fill: '#4a62ff' },\n  press: { fill: '#1428b8' },\n  disabled: { opacity: 0.4 },\n})" },
      { h: 'Colors' },
      "Write `'#rgb'`, `'#rrggbb'` or `'#rrggbbaa'`, or use `rgb()` with values to 255, `hsl()`, `alpha(color, 0.5)` and `mix(a, b, 0.5)`. The same works for things in the world and for the pen.",
    ],
    demo: Buttons, hint: 'Point, press and type.', note: 'Three styles share one base.', source: [buttons],
  },
  {
    id: 'assets', group: 'Interface', title: 'Fonts, panels and drawings',
    lead: 'Bring your own files. Import them, and the build does the rest.',
    body: [
      { h: 'A font of your own' },
      'Wrap the file in a `Font`, load it with the other assets, and use it wherever a style takes a `font`:',
      { code: "import jerseyTtf from './jersey.ttf'\n\nconst jersey = new Font(jerseyTtf)\n\nclass Menu extends Scene {\n  assets = [jersey]\n  ui() { return text('Night Shift', { font: jersey, size: 64 }) }\n}" },
      'Files that end in `.ttf` or `.otf` work everywhere. Windows cannot read `.woff2`, so the build tells you if you use one. A font has the weight of its file. For a bold one, add the bold file as a second `Font`.',
      { h: 'Panels from a picture' },
      '`slice` fills a box with a picture and keeps its corners as they are. Say how many pixels of the picture belong to the border:',
      { code: "import panelPng from './panel.png'\n\nconst panel = new Sheet(panelPng)\nconst dialog = column({\n  fill: slice(panel, 4, { scale: 3 }),   // or [top, right, bottom, left]\n  padding: 20,\n}, text('Hello'))" },
      { h: 'Straight from Aseprite' },
      'You do not need to export anything. Import the file itself, and you get its frames as a sheet, and a clip for each tag:',
      { code: "import hero from './hero.aseprite'\n\nclass Level extends Scene {\n  assets = [hero.sheet]\n  enter() { this.add(new Sprite(hero.sheet, { clip: hero.clips.run })) }\n}" },
      'Frames keep their times, and tags their direction and how often they repeat. Hidden layers stay hidden. Layers need the blend mode "normal", and layers made of tiles do not work: the build names the layer. `hero.all` is the whole animation.',
      'To test a scene that imports such a file with `bun test`, put this into `bunfig.toml`:',
      { code: '# bunfig.toml\n[test]\npreload = ["glyde/test"]' },
    ],
    demo: Badge, hint: 'Press the button.', note: 'The face is an .aseprite file that blinks, and the button is a picture of 12 by 12 pixels.', source: [badge],
  },
  {
    id: 'shaders', group: 'Interface', title: 'Shaders',
    lead: 'A shader is a TypeScript function that gives the color of one pixel. The GPU runs it for all of them at once.',
    body: [
      { code: "const stripes = shader(({ px, py, time, color }) =>\n  fract((px + py) / 24 - time) < 0.5 ? color : '#ffffff')\n\nconst Banner = () => box({ height: 60, fill: stripes })\nscene.add(new Rect(100, 100, '#ffd60a', { shader: stripes }))" },
      'You do not need another language. When you build the game, `glyde` compiles the function to WGSL for the web, and to HLSL for Direct3D on Windows.',
      { h: 'What it knows' },
      { list: [
        ['x, y', 'Place in the shape, from 0 to 1.'],
        ['px, py', 'The same in pixels of the screen.'],
        ['width, height', 'Size of the shape in pixels of the screen.'],
        ['time', 'Seconds since the game started.'],
        ['color, opacity', 'The fill of the shape, and how opaque it is.'],
        ['value', 'The `value` of the shape: a number of yours, such as an angle or how damaged it is.'],
      ] },
      { h: 'What it can do' },
      'Use numbers, booleans and colors, with `if`, `for`, `while` and `? :`. Most of `Math` works, and so do `mix`, `alpha`, `rgb` and `hsl`. These help too, in shaders and anywhere else:',
      { list: [
        ['clamp(x, low, high)', 'Keeps a number between two others, or between 0 and 1.'],
        ['lerp(a, b, t)', 'A number between two others. `mix` is the same for colors.'],
        ['smoothstep(from, to, x)', 'Goes from 0 to 1, with a soft start and end.'],
        ['fract(x)', 'The part after the decimal point, for things that repeat.'],
        ['hash(x, y)', 'A random number for each pair of whole numbers. It is always the same one.'],
        ['noise(x, y)', 'Soft randomness, for clouds, fire and water.'],
      ] },
      'Call functions of your own, also from other files, and use constants from the top of a file:',
      { code: "const TILE = 16\nconst ring = (d: number, r: number) =>\n  smoothstep(0.03, 0, Math.abs(d - r))\n\nconst target = shader(({ x, y, px, py }) => {\n  const d = Math.hypot(x - 0.5, y - 0.5)\n  let light = 0\n  for (let i = 1; i <= 3; i++) light += ring(d, i * 0.15)\n  const speck = hash(px / TILE, py / TILE) * 0.2\n  return mix('#101a6b', '#ffffff', clamp(light + speck))\n})" },
      { h: 'The whole picture' },
      'The `filter` of a scene is a shader that colors the finished picture again, with the UI. It reads that picture with `screen(x, y)`, from 0 to 1, and `red`, `green` and `blue` take a color apart:',
      { code: "const old = shader(({ x, y, py, screen }) => {\n  const c = screen(x, y)\n  const grey = (red(c) + green(c) + blue(c)) / 3\n  const line = py % 4 < 2 ? 1 : 0.7\n  return rgb(grey * line, grey * line * 0.9, grey * line * 0.7)\n})\n\nclass Level extends Scene {\n  filter = old\n}" },
      'Set it to `null` to take it away. A filter does not move what can be clicked, so bend the picture only a little. Last Light has one that looks like an old television.',
      { h: 'What it cannot do' },
      'A pixel knows nothing about the others, and nothing about your game except the values above. To change a shader while the game runs, change the `value` or the fill of the shape. There are no lists, objects or text in shaders. If you use something that does not work, the build shows the line and says what to do instead.',
      'A shader is still a function, so you can call `stripes.paint({ … })` in a test.',
    ],
    demo: Water, hint: 'Every pixel is computed.', note: 'The shader, and a scene that uses it.', source: [water],
  },
  {
    id: 'lens', group: 'Interface', title: 'Blur and glow', headline: 'Look through a lens',
    lead: 'A `lens` changes the finished picture of the world: blur, glow around bright things, and dark corners.',
    body: [
      { code: "class Forest extends Scene {\n  lens = lens({ bloom: 0.35, vignette: 0.3 })\n\n  step() {\n    this.lens.blur = this.paused.value ? 5 : 0\n  }\n  paused = signal(false)\n}" },
      'The interface stays sharp, so a menu over a blurred game needs no other work.',
      { list: [
        ['blur', 'How far the picture is smeared, in pixels. It is a Gaussian blur, and this is its standard deviation. A large blur costs hardly more than a small one.'],
        ['focus', 'Keeps the middle sharp up to this far from it. 1 is the height of the picture. 0 blurs all of it.'],
        ['bloom', 'How much bright things shine beyond their edges, from 0 to 1.'],
        ['vignette', 'How dark the corners are, from 0 to 1.'],
        ['saturation', '0 is black and white, and 1 leaves the colors as they are.'],
      ] },
      'All of these are plain numbers that you can change in any step. While none of them does anything, the lens costs nothing.',
      'A lens comes before the `filter` of a scene, which also colors the interface. First Snow uses one to blur what is far from the middle while you aim a rifle.',
    ],
    demo: Fireflies, hint: 'Click to blur all of it, or to keep the middle sharp.', note: 'Blur, glow and dark corners in one line.', source: [fireflies],
  },
  {
    id: 'ways', group: 'Ways to write a game', title: 'Eight ways, one game', headline: 'Write it your way',
    lead: 'The engine has no opinion about how your code is organised. These pages show one small game in eight styles, so you can see which one you like to read.',
    body: [
      'Walk, collect the coins, avoid the slimes, win or lose. A test plays all eight with the same finger, and they have to be the same game in every step. Only the code is different. Here is how each of them moves the hero:',
      { h: 'With functions' },
      { code: 'interface Hero { x: number; y: number }\n\n// plain: change it\nfunction moveHero(hero: Hero, way: number, dt: number) { hero.x += way * 120 * dt }\n\n// purely functional: make a new one\nconst moved = (hero: Hero, way: number, dt: number): Hero => ({ ...hero, x: hero.x + way * 120 * dt })' },
      { h: 'With objects' },
      { code: "// closure\nfunction makeHero(scene: Scene) {\n  const body = scene.add(new Circle(8, '#ff9f43'))\n  return { walk(way: number, dt: number) { body.x += way * 120 * dt } }\n}\n\n// class\nclass Hero extends Circle {\n  walk(way: number, dt: number) { this.x += way * 120 * dt }\n}\n\n// parts\ntype Part = (me: Group, dt: number) => void\nconst steered = (way: () => number): Part => (me, dt) => { me.x += way() * 120 * dt }" },
      { h: 'With rules around them' },
      { code: "const hero = scene.add(new Circle(8, '#ff9f43'))\n\n// state machine\nconst states = {\n  stands: () => (scene.input.down('right') ? 'walks' : 'stands'),\n  walks: (dt: number) => { hero.x += 120 * dt; return scene.input.down('right') ? 'walks' : 'stands' },\n}\n\n// events\nconst listeners: ((dt: number) => void)[] = []\nlisteners.push((dt) => { hero.x += scene.input.axis('left', 'right') * 120 * dt })\n\n// ECS: everything that has both\nconst places = new Map([[1, { x: 0, y: 0 }]]), steered = new Map([[1, { speed: 120 }]])\nfunction steering(dt: number) {\n  for (const [entity, { speed }] of steered) places.get(entity)!.x += speed * dt\n}" },
      { h: 'Which one?' },
      { links: [
        ['Plain functions and data', '#plain', 'Objects with numbers, and functions that change them. Drawn by hand.'],
        ['Purely functional', '#functional', 'Nothing ever changes. A function takes a state and gives the next one.'],
        ['Functions that make things', '#closures', 'Closures: no class, no `this`, and what is inside stays inside.'],
        ['Classes that extend', '#classes', 'A hero is a picture that can walk.'],
        ['Parts put together', '#composition', 'One kind of thing, which can do what its parts can.'],
        ['State machine', '#machine-style', 'It is always in one state, and each says what comes next.'],
        ['Events and signals', '#events', 'Things tell what happens, and do not know who listens.'],
        ['ECS', '#ecs', 'Entities are numbers, components are data, systems are the rules. In 38 lines to copy.'],
      ] },
      'What a style needs, such as the small ECS or the list of events, stands in the example. None of it is part of the engine, so change it as you like, or take one from npm.',
      { h: 'Mix them' },
      'Most games are not all of one kind, and nothing keeps you from choosing for each thing. The game on this page has a class for the hero, plain data for five hundred coins, a script for the boss, and a signal for the score.',
      { h: 'Good to know' },
      '`Physics` changes the objects that you give it. In a purely functional game, keep it at the edge and copy the places out of it, or move things yourself.',
      'The other pages use the shortest code for what they explain. That is not advice.',
    ],
    demo: Mixed, hint: 'Collect the coins, and look out for the red one.', note: `Four styles in one file. ${RULES}`, source: [mixed, rules],
  },
  way('plain', 'Plain functions and data', 'Data has no functions in it, and functions say what they change.',
    'Small and middle games, and everybody who likes to read from top to bottom. Saving is easy, because the state is one object that JSON can hold.',
    'With many kinds of things that are almost the same, the functions fill up with `if`.',
    ['Nothing is added to the scene here. The data is drawn in `draw`, so there is no second place that has to agree with it.'],
    plain, 'A scene without a class, and one object that has everything.', [plainTs]),
  way('functional', 'Purely functional', 'A state goes in, and a new one comes out. Nothing is ever changed.',
    'Undo, replays and looking back come for free: keep the old states. Rules are easy to test, because they depend on nothing else.',
    'New objects in every step cost time. For some hundred things nobody notices, for many thousands it is slow. `Physics` does not fit in.',
    [
      'Each rule has the same form, so rules can be put in order, left out, or used one by one. Going back in time takes no more than this:',
      { code: 'interface State { readonly x: number }\nconst past: State[] = []\nlet state: State = { x: 0 }\n\nfunction next(change: (s: State) => State) { past.push(state); state = change(state) }\nfunction back() { state = past.pop() ?? state }' },
    ],
    functional, 'Only the last function changes something: the signal that holds the state.', [functionalTs]),
  way('closures', 'Functions that make things', 'A function makes a thing, and gives back what others may do with it.',
    'Real privacy, no `this` that gets lost, and `hero.walk(dt)` still reads well.',
    'Each thing has its own copies of its functions, and the tools cannot look inside of a closure.',
    [], closures, '`safe` and `hearts` can only be reached through what `makeHero` gives back.', [closuresTs]),
  way('classes', 'Classes that extend', 'Each kind of thing is a class that extends what it looks like.',
    'What belongs together stands together, editors know every field, and the tools show things by their names.',
    'Deep trees of classes get stiff: a slime that also flies and also shoots has no good parent. One or two levels are enough.',
    [], classes, '`Hero` is a `Circle`, so `hero.x` is where it is drawn.', [classesTs]),
  way('composition', 'Parts put together', 'There is one kind of thing. What it can do depends on the parts that you put into it.',
    'New kinds without new classes: give a slime `steered`, and you play the slime.',
    'The order of the parts matters, and parts that need each other have to find each other.',
    [{ code: "type Part = (me: Group, dt: number) => void\nconst spins = (speed: number): Part => (me, dt) => { me.rotation += speed * dt }\nconst falls: Part = (me, dt) => { me.y += 60 * dt }\n\nconst leaf = { body: scene.add(new Rect(8, 4, '#7bd88f')), parts: [spins(3), falls] }\nfor (const part of leaf.parts) part(leaf.body, 1 / 120)" }],
    composition, 'A part is a function that gets its owner. What a part has to remember stays in its closure.', [compositionTs]),
  way('machine-style', 'State machine', 'The game is always in exactly one state. Each says what happens in it, and what comes next.',
    'Heroes who run, climb and fall, bosses with phases, menus: nothing can be in two states at once by mistake.',
    'Things that go on at the same time, such as running and shooting, need a machine each.',
    [
      'A script is a state machine, too. It is written from top to bottom, and `yield` is where it waits in a state. The slimes here are such scripts. A boss could be one as well:',
      { code: 'function* boss(me: Circle, hero: Circle): Script {\n  for (;;) {\n    yield 1                        // waits\n    yield* tween(me, { radius: 30 }, 0.5)   // takes a breath\n    yield* tween(me, { x: hero.x, y: hero.y }, 0.3)\n  }\n}' },
    ],
    machineStyle, 'TypeScript checks that every state is there and that no other name is used.', [machineTs]),
  way('events', 'Events and signals', 'Things tell what happens, and do not know who listens.',
    'Add sounds, achievements or a second player without touching the rest. Signals do the same for values, and keep the interface up to date.',
    'It is harder to see what follows from what, and the order in which listeners run can matter.',
    [{ code: "const hearts = signal(3)\nconst dead = computed(() => hearts.value === 0)\n\n// follows by itself\neffect(() => { if (dead.value) console.log('Game over') })\nhearts.value--" }],
    listening, 'The list of events at the top takes eight lines. `Happens` says what exists, so a wrong name is an error.', [eventsTs]),
  way('ecs', 'Entity component system', 'An entity is a number, components are its data, and systems are functions that go through everything with certain components.',
    'Thousands of things in many combinations. Behaviour is added and removed while the game runs: here, `Safe` is there only as long as it counts.',
    'One single hero is a long way to write one object. In JavaScript it is not faster by itself, either.',
    ['The engine had an ECS of its own once. Most games did not need it, and some worked around it, so now it is an example. This one is small enough to read. For large games there are libraries on npm, and they work as well.'],
    ecs, 'The game comes first, then the ECS itself.', [ecsTs, worldTs]),
  {
    id: 'platforms', group: 'Ship it', title: 'Web, Windows and Android',
    lead: 'A game imports only `glyde`. The build adds `glyde/web` or `glyde/native`, and never both.',
    body: [
      { code: '# a folder of files for any web server\nbunx glyde build web mygame\n\n# a Windows program, from any system\nbunx glyde build native mygame\n\n# an app for Android phones, from any system\nbunx glyde build android mygame\n\n# on Windows: open it in a window right away\nbunx glyde native mygame' },
      'After bundling, the tool checks which files went in. If anything of the other platform is there, the build fails.',
      { h: 'Differences' },
      { list: [
        ['Graphics', 'WebGPU on the web. Direct3D 11 on Windows, called directly.'],
        ['Images and sounds', 'Browsers read what they know. Windows games read PNG, WAV, OGG and MP3.'],
        ['Text', 'Emoji have one color in native games.'],
        ['Window, input and sound', 'The browser on the web. SDL 3 on Windows, which is inside of the program.'],
        ['Gamepads', 'Native games know those of Xbox, PlayStation, Switch and many others. Browsers show a gamepad only after one of its buttons was pressed.'],
        ['Accessibility', 'Screen readers, search and selecting text work on the web, but not yet in native games.'],
      ], plain: true },
      { h: 'The Windows program' },
      'It is one file of about 115 MB, because it contains the Bun runtime. It is not signed, so Windows may warn about it. The first start puts a small library, `SDL3.dll`, into `%APPDATA%/glyde/lib`. F11 and Alt+Enter fill the screen. `width` and `height` in your `Window` set the size of the window.',
      { h: 'The Android app' },
      'It is the web version in an app of about 0.1 MB plus your pictures and sounds. It fills the screen, works without a network, and keeps saved values. The back button is the Escape key for your game. When nobody looks at it, it stands still and is silent. Gamepads work, and `game.quit()` too.',
      'To build it, you need Java (17 or later) and the Android SDK, which comes with Android Studio. A phone needs Android 12 or later in practice, because older ones have no WebGPU. The page is then shown by the "Android System WebView", which updates itself.',
      { code: '# a name for the system, which must stay the same for updates, and a key of your own\nGLYDE_KEY_PASSWORD=secret bunx glyde build android mygame --id com.example.mygame --key my.keystore' },
      'Without `--key` it is signed with a key for tests, which is fine for your own phone. The version comes from the `package.json` of the game. In your `Window`, `icon` is the picture for the app, and `orientation` says how to hold the phone:',
      { code: "import iconPng from './icon.png'\n\nclass Main implements Window {\n  title = 'My Game'\n  icon = iconPng\n  orientation = 'landscape' as const\n  main(game: Game) { game.go(Scene) }\n}" },
      { h: 'The window' },
      'On Windows, `width`, `height`, `minSize` and `resizable` are for the window. `icon` is a PNG file for its corner and the task bar. In a browser it is the icon of the tab. `game.screens` lists the monitors, and `game.toScreen(1)` moves the window to the second one.',
      { h: 'The full screen' },
      '`game.fullscreen` is a signal. Set it, or read it for a switch in your options. It also changes when the player uses F11 or Esc:',
      { code: "const Full = (game: Game) => when(() => game.canFullscreen, () =>\n  button({}, () => { game.fullscreen.value = !game.fullscreen.value },\n    text(() => (game.fullscreen.value ? 'Window' : 'Full screen'))))" },
      'Browsers allow it only right after a key or a click. If you set it earlier, for example from a saved option, it happens with the next one. iPhones do not allow it at all, and then `canFullscreen` is false.',
      { h: 'Without HTML' },
      'In a browser, your interface is also there as invisible HTML, in the same place as what is drawn. That is how screen readers, searching in the page and the keyboard work. If your game does not want any of it, leave it out:',
      { code: "class Main implements Window {\n  mirror = false\n  main(game: Game) { game.go(Scene) }\n}" },
      'The game then handles clicks, fingers, focus, scrolling and typing itself, as it does on Windows. Nothing can be selected or found, the menu of the right mouse button stays away, and people who need a screen reader cannot play. Links open, but have no menu. With HTML, dragging over the game does not select anything either, except for texts with `selectable()`.',
      { h: 'Starting it yourself' },
      'To put a game into a page of your own, import `launch` and give the window a `parent`.',
      { code: "import { launch } from 'glyde/web'\nimport { Scene, type Game, type Window } from 'glyde'\n\nclass Small implements Window {\n  parent = document.querySelector<HTMLElement>('#game')!\n  main(game: Game) { game.go(Scene) }\n}\nconst game = await launch(Small)\ngame.stop()" },
      { h: 'While it loads' },
      'A circle rolls aside and leaves the name of the engine behind, then fades into your first scene. In a browser it is part of the page, so there is no white screen before the scripts arrive. A key or a click skips it. Your `Window` can choose the color, or leave it out with a plain `return`:',
      { code: "class Main implements Window {\n  splash() { return '#101a6b' }   // or just: return\n  main(game: Game) { game.go(Scene) }\n}" },
      'Or return a scene, for an intro of your own. It is over when the scripts it started have ended and the first scene is loaded:',
      { code: "class Intro extends Scene {\n  background = '#101a6b' as const\n  name = this.add(new Label('My Studio', { size: 40 }))\n  enter() { this.play(this.show()) }\n  *show(): Script {\n    yield* tween(this.name, { y: -20 }, 0.6, ease.out)\n    yield 1\n  }\n}\n\nclass Main implements Window {\n  splash() { return Intro }\n  main(game: Game) { game.go(Scene) }\n}" },
      'In a browser, the usual animation is there until your scene has loaded, on the `background` of the scene. To show something of your own right away, put `@web` on its `ui()`. The build then writes that interface into the page as HTML, and the scene takes over from it:',
      { code: "import { web } from 'glyde/web'\n\nclass Intro extends Scene {\n  background = '#101a6b' as const\n  @web\n  ui() {\n    return column({ width: 'grow', height: 'grow', align: 'center', justify: 'center' }, [\n      text('My Studio', { size: 40, color: '#fff' }),\n    ])\n  }\n}" },
      'Browsers can also have an interface of their own. Give `@web` a function, which can be in another file. It gets the scene, and `ui()` is then for native builds:',
      { code: "import { web } from 'glyde/web'\n\nconst page = (scene: Intro) => text(`${scene.studio}, loading`, { size: 40 })\n\nclass Intro extends Scene {\n  studio = 'My Studio'\n  @web(page)\n  ui() { return text(this.studio, { size: 60 }) }\n}" },
      'It looks as it does when the scene starts, after `enter()`. What is in the world is not part of it, and neither are shaders and text fields. Keep images small: up to 48 kB they are part of the page. Native games load from the disk, so they ignore `@web` and start with the scene itself.',
      'The build runs `splash()` by itself, before there is a game. It can return a scene, but use nothing else from outside of the method. A scene with `@web` cannot use the browser itself in `enter()` or `ui()`, such as `document`.',
      { h: 'Without WebGPU' },
      'WebGPU is missing in some browsers. Add `failed()` to your `Window` to show something else there. This site then shows its pages as plain text.',
    ],
    demo: Swarm, hint: 'Move the pointer over it.', note: 'The same scene runs in both.', source: [swarm],
  },
  {
    id: 'reference', group: 'Ship it', title: 'Everything by name',
    lead: 'All that `glyde` exports. Your editor shows the details.',
    body: [
      { h: 'Game' },
      { list: [
        ['Window', 'What your entry class implements: `main(game)`, `title`, `description`, `width`, `height`, `minSize`, `resizable`, `icon`, `orientation`, `microphone`, `internet`, `mirror`, `parent`, `splash()`, `failed()`.'],
        ['Game', 'The running game: `scene`, `go()`, `picture()`, `cursor`, `lockPointer()`, `pointerLocked`, `feelMotion()`, `clipboard`, `screens`, `toScreen()`, `make()` and `end()` for a scene inside another, `stop()`, `quit()` and `canQuit` for programs and apps, `wake()`, `audio`, `input`, `debug`.'],
        ['web', 'From `glyde/web`. Put `@web` on the `ui()` of a splash scene, and web builds have it in the page as HTML. `@web(page)` gives browsers the interface that the function `page` returns.'],
        ['Scene, SceneSource, SceneParts, Camera, FollowOptions', 'One screen, what `go()` takes (a class, a scene or a function), what such a function gives back, and what the scene looks at.'],
        ['Input, Actions, Player, Keys', 'Keys and gamepads, names for them, one gamepad for itself, and the same keys with other names.'],
        ['Pointer, DroppedFile', 'What the mouse, fingers and dropped files bring.'],
        ['Cursor, SystemCursor, Clipboard, Screen', 'How the mouse looks, text for other programs, and the monitors.'],
        ['saved', 'A signal that is still there the next time the game starts.'],
        ['Video, VideoOptions', 'A film, which is a picture like a `Sheet`.'],
        ['files, FileInfo', 'Files that stay, and what `list` says about each.'],
        ['background', 'Makes a function that runs on another thread.'],
        ['join, JoinOptions, Room, Guest', 'Playing together over the network.'],
        ['simulate', 'Runs a scene without a screen.'],
      ] },
      { h: 'World' },
      { list: [
        ['Group, GroupOptions', 'Something with a place, that others can be in. All of the following extend it, except for physics.'],
        ['placeOf, Place, At', 'Where something really is, and any object with an `x` and a `y`.'],
        ['random, Random', 'Chance that can be repeated.'],
        ['Rect, Circle, ShapeOptions', 'Simple shapes.'],
        ['Sprite, SpriteOptions, Animation, Sheet, SheetOptions, clip, Clip', 'Pictures, and clips that play on them.'],
        ['Label, LabelOptions', 'Words in the world.'],
        ['Physics, PhysicsOptions, Body, BodyOptions, Bounds, Normal, layers, ALL', 'Things that collide, and who meets whom.'],
        ['Which, Found', 'Whom a rule of `touch` is about: a class, a function or one thing.'],
        ['Ground, GroundOptions', 'Hills: a line to roll and stand on. `physics.ground()` makes it.'],
        ['Hinge, Wheel, Rope, Spring, Weld, Slider, Pulley, Gear, Joint, AnyJoint', 'What connects bodies. `physics.hinge()` and the others make them.'],
        ['HingeOptions, WheelOptions, RopeOptions, SpringOptions, WeldOptions, SliderOptions, PulleyOptions, GearOptions, JointOptions', 'Their options.'],
        ['Mover, MoverOptions', 'A character that runs and jumps.'],
        ['TileMap, TileMapOptions, TileSign, TileKind, Slope, Tiles', 'Levels made of tiles.'],
        ['Font', 'A font from a file.'],
        ['slice, Slice, SliceOptions', 'Fills a box with a picture that keeps its corners.'],
        ['Aseprite', 'What importing a drawing gives.'],
        ['RayOptions, RayHit', 'For `physics.ray()`: what is on a straight line. `low` also stops at things that one can look over.'],
        ['path, PathOptions', 'The way around walls.'],
        ['tiled, TiledMap, TiledObject', 'Reads maps of the Tiled editor.'],
        ['Particles, ParticleOptions, Range', 'Dust, sparks and smoke. In an isometric scene also with `up`, `rise` and `fall`.'],
        ['isometric, Isometric, IsometricOptions, facing', 'A scene that is seen at an angle, and which picture shows a direction.'],
        ['Land, LandOptions, LandKind, WallFrames, Way', 'Ground, walls, houses with floors, and what they look like.'],
        ['LandThing, LandSave, LandPoint', 'What lives in a land, what is saved of it, and a place on one of its floors.'],
        ['Light, LightOptions, Sight', 'Lamps, and whose eyes count.'],
        ['Line, LineOptions, Trail, TrailOptions', 'Lines, and what fast things leave behind.'],
        ['Polygon, PolygonOptions', 'Filled shapes with any number of corners, and the ground of hills.'],
        ['Pen, Drawing, PenFill, PenImage, PenText, PenPlace, BlendMode', 'Drawing by hand, for a scene or for one thing in it, and the options for it.'],
        ['Canvas, CanvasOptions, Picture', 'A picture to draw into, and a copy of one or of the screen.'],
        ['Mesh, MeshShape, MeshOptions, grid', 'Pictures bent into any shape, and even nets for them.'],
        ['Backdrop, BackdropOptions', 'Pictures far away.'],
        ['fade, wipe, iris, transition, Transition, TransitionOptions, Stage', 'What covers the picture between two scenes.'],
        ['Script, Wait, Task, tween, ease, Ease', 'Things that happen in order.'],
        ['Audio, Sound, synth, PlayOptions, MusicOptions, Voice', 'Sound.'],
        ['Channel, ChannelOptions, Effect, echo, room, muffle, thin, crush', 'Sounds that belong together, and what to do with them.'],
        ['record', 'The microphone.'],
      ] },
      { h: 'Interface' },
      { list: [
        ['box, row, column, stack', 'Containers.'],
        ['text, heading, span, Span, TextContent', 'Words.'],
        ['button, link, input, image', 'Controls and pictures.'],
        ['when, each, swap', 'Content that comes and goes.'],
        ['UINode, Child, StyleValue', 'What these functions return and take.'],
        ['style, Style, BaseStyle, StyleInput, Size, Fill, gradient, Gradient', 'Looks.'],
        ['lens, Lens, LensOptions', 'Blur, glow and dark corners for the world of a scene.'],
        ['shader, Shader, Paint', 'A fill computed for every pixel, or the `filter` of a scene, and what it knows about the pixel.'],
      ] },
      { h: 'Values' },
      { list: [
        ['signal, Signal, computed, effect, live, Readable, Value', 'Values that others follow.'],
        ['flush, untrack, scope, onCleanup', 'Run waiting effects now, read without following, and clean up.'],
        ['color, rgb, hsl, alpha, mix, Color, ColorInput, red, green, blue', 'Colors.'],
        ['clamp, lerp, smoothstep, fract, hash, noise', 'Numbers, in shaders and elsewhere.'],
      ] },
    ],
    demo: Swarm, hint: 'Move the pointer over it.', note: 'The scene from the first page.', source: [swarm],
  },
]

const flat = (b: Block): string => (typeof b === 'string' ? b : 'h' in b ? b.h : 'code' in b ? b.code : (('links' in b) ? b.links : b.list).flat().join(' '))
export const pages: Page[] = entries.map((e) => ({ ...e, words: [e.title, e.headline ?? '', e.lead, ...e.body.map(flat)].join(' ').toLowerCase() }))
export const groups = [...new Set(pages.map((p) => p.group))]

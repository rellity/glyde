# Design

Replaces the React-like version, which stays in its own folder. What carried over is what the alignment spike proved.

## Kept from the first version
- Browser-shaped text in an atlas, and a transparent DOM mirror in the same place. `color: transparent`, never `opacity: 0`.
- Lines are `nowrap` spans joined by a normal space. Word offsets come from prefix widths. Right-to-left lines are one run.
- `writeTexture` for uploads.

## Dropped
- JSX, hooks, re-running components, the slot table and the compiler. UI functions run once and signals update single
  properties, so there is nothing left for a compiler to do.
- Vite. Bun bundles for both platforms, makes the .exe, and serves the game in development.

## Two platforms
`platform.ts` is the seam: a host gives a window or page, input, a renderer, text ink, images and sound. A build starts
from a small generated file that imports one platform and the game. Tree shaking does the rest, and the tool then reads
the list of files in the bundle and fails if one belongs to the other platform.

Native means SDL 3 for everything: the window, keys, mouse, gamepads, sound, microphone and clipboard, and also drawing (SDL_GPU), letters
(SDL_ttf) and MP3 (SDL_mixer). Until the end of 2026 these were calls to `user32`, `winmm`, XInput, Direct3D 11,
GDI and `msacm32`. They worked, but only on Windows, and each had to be learned and mended by itself. Now `native/` hardly knows on which system
it runs: development builds draw on Linux as well, which is how the pictures are compared with those of WebGPU. Three things still ask Windows:
films (Media Foundation, because SDL reads none), the compiler for shaders below, and the hook for dragging the window.

TypeScript reaches SDL through a small add-on in C++ (`native/cpp/`) that has SDL inside. For a while we called SDL's DLLs directly with `bun:ffi`. It needed no compiler,
but Bun itself says not to build on it, and it could not notice mistakes: 110 functions had their types written down a second time, structs were filled
by counting bytes, and one wrong number was a crash without a message. Now the add-on speaks Node-API, which is stable, and C++ takes every type and field from SDL's
own headers. `js.h` turns a C++ function into one for TypeScript by looking at its arguments, and checks what it is given. What belongs to SDL is a handle that knows its
kind and whether it was released. The functions are not those of SDL one by one, but what the engine needs, such as `fillQuads` or `next` for events, so that
only one side knows how SDL works. TypeScript still decides what happens.
The add-on is built once with `native/cpp/build.ts` and kept in the repository, so nobody who makes a game needs a C++ compiler. A test compares a mark in it with its code.

SDL_GPU draws with Direct3D 12 or Vulkan. It takes no shader language of its own, but finished programs: naga writes SPIR-V for Vulkan during the build.
For Direct3D 12 it can only write HLSL, and Windows has the compiler for that (`compileShader` in `cpp/media.h`). SDL wants what a program reads at fixed places, which
are different ones for the half that places corners and the half that colors pixels, so each half is translated by itself. Textures are bound with a sampler that nobody uses,
because SDL allows drawing on a texture and reading it only that way. Its own function to copy a picture into the window needs a newer kind of
shader that older drivers do not have. We draw into the window directly, and again into a picture if somebody asks for one.
Everything that is drawn on has the format of the window, so each program needs only one pipeline.

The add-on is 6 MB inside of the .exe. Windows only loads such code from real files, so Bun puts it into the folder for temporary files, by a name made from its contents,
and uses it again the next time.

Bun leaves out what a program does not use (`trim`), and can compile it to machine code before it runs (`aot`), but only on the system the program is for. Both
only work if the compiler sees what the code does. One `globalThis` that is handed on as a value, or a name that comes from outside, and all of Bun
stays in. In the physics two places had cost almost half of the speed: columns that were made in a loop over their names, and bodies out of a `WeakMap`. With both
written so that the types can be proven, machine code is as fast as the usual compiler after it is warm. `bun build --compile --aot --explain=text` lists such places.
On Linux, programs like this may not make new machine code, so software renderers such as lavapipe crash in them.

Games write shaders in TypeScript. During the build `tool/shader.ts` compiles them to WGSL, and naga translates that for native builds. The compiler reads the syntax tree, so `+`, `if` and `for` mean what they always do. The usual
alternative is to record calls such as `x.mul(2).add(1)`, which needs no compiler, but an `if` in it would silently do the wrong thing.
Only numbers, booleans and colors exist, and types follow from the values. The function also stays in the game as it is, so
`tests/shader.mjs` can compare the pixels of the GPU with what the same function gives in TypeScript.

Text is drawn by SDL_ttf at four times its size and shrunk. That gives smooth letters without hinting, with widths that
grow evenly with the size, so the layout is the same at every pixel density. SDL_ttf opens files, and games ask for names, so `native/fonts.ts` finds the files:
the usual ones of Windows by their path, and the others by reading only the names in every font. A letter that a font does not have comes from another one, which is opened when it is first needed.

A browser does hit testing, focus and typing for the web version. `ui/controls.ts` does them for Windows. It knows
only UI nodes, so it is tested without a window.

While the player drags or resizes the window, Windows does not return from its own loop, and SDL waits in there. Its hook for messages still runs, so
the game goes on from inside of it. That is `passing` in `cpp/system.cpp`.
Such a callback must return before the program can exit, so closing sets a flag that the main loop reads.

## glyde.config.ts
Settings were fields of the `Window` class first. The tool then had to guess them out of the text of `main.ts`, because it cannot run the game to ask:
`title = 'A' + 'b'` was not found, and the name of an Android app only existed on the command line. Now what is code stays in the class (`main`, `splash`, `failed`),
and everything else is in one file that the tool runs. Each setting is only there, so nobody has to know which of two wins. Unknown names are errors, because
a setting with a typing error does nothing, and nobody notices. The game gets the few that it needs, such as its title, as the second argument of `launch`.

## The Android app
The app is one Java file around a WebView, so it has everything of the web version, and there is no third renderer. It answers a made-up
https address from its own files, because WebGPU only exists on secure pages. No Gradle and no libraries: `tool/android.ts` calls
aapt2, d8 and apksigner itself, and a build takes five seconds. When the WebView loses its process, the game starts again, but not
for ever. On an emulator without a graphics card, WebView dies even with an empty page, so only a real phone can say if a game runs.

### Without a browser: Hermes
`android.native` puts the native half into an app. Bun has no version for Android with a library in it. A trial showed that its program can be entered from
inside of an app, but that made 80 MB. Hermes is made for phones, and SDL, Hermes and our C++ together are one library of 10 MB, 4 MB in the .apk.
- `system.cpp` is the same file as on Windows, because Hermes has Node-API too. `host.cpp` starts Hermes, runs `game.js`, and calls `glydeTurn` for ever.
- Everything that came from Bun is in `native/os.ts`. `os.hermes.ts` offers the same through `phone.h`, and what a game expects of any JavaScript:
  timers, `console`, `TextEncoder`. The build swaps the two files. Nothing else in `native/` may name Bun.
- SDL by default takes no graphics card without clip distances, depth clamping, first instances in indirect calls and anisotropy. Most phones lack the first,
  and the emulator has them all, so the first apps were black on real phones. We use none of them and say so in `startGpu`.
- `spirv.ts` cuts each program out of what naga makes, because drivers of phones may refuse a file with several. It also joins every texture with a sampler, as SDL binds them.
- The app always fills the screen. The picture goes behind the camera, and `layout` keeps the interface out of there (`safe`), once for all and for each
  dialog. A box that covers everything else, such as the shade behind a menu, is drawn behind the camera as well.
- What fails before the game can draw is shown in a window of the system (`complain`), also on Windows, because players see no log.
- Hermes is built with a JIT, but games count about three times longer than in Bun: 5.4 ms and not 1.7 ms for a frame of Overland, measured on a computer.
  Compiling to C with Static Hermes only helped code with types that it can prove, which ours is not.
- It is pinned to one commit, because no release has Node-API. Without ICU (`HERMES_UNICODE_LITE`) there is no `Intl`.
- The game runs in a thread of its own with 16 MB of stack. SDL's has little, and an interface goes deep.
- Newer Android tells the back gesture only to those who ask in the new way. `Native.java` does, and gives SDL the key that it was before.

The web view stays the usual one until the other has seen more phones and can use the network.

## Text from fonts
SDL_ttf can take missing letters from other fonts by itself. It puts them on the line of the other font, though, so Chinese stood lower than the
English next to it, and it draws emoji that are pictures at their one size. So `native/text.ts` cuts text into pieces, each with its own font, and shrinks emoji itself.
Android keeps all weights of Roboto in one file: `ttf.ts` lists them, and FreeType calls the one with the name number `n` `(n + 1) << 16`.
Next to an emoji the letters get their color when they are drawn, and not in the shader, which must leave the emoji alone.

## Sounds from formulas
`synth` once worked out a sound in one go. The music of Overland takes a second, or several on a phone, and nothing moved meanwhile. Now it stops every 10 ms
for a frame, and only one sound is in work at a time.

## No ECS, and no pattern of ours
Until the end of 2026 the world was an ECS: to draw anything, one needed entities, components and `entity.get(Transform).x`, and physics ran only as
a system. Our own games said that it did not fit. Five of eight defined no component or no system, and most hid their entities in
classes such as `Guard` and `Lorry`. An ECS answers a question about many similar things, and most games have few that are all different.

So the engine draws, moves, plays and listens, and has no opinion about the rest:
- What is drawn is a plain object. The engine's own fields in it have symbols for names, because games extend these classes with fields of all sorts.
- `Physics` takes any object with `x` and `y`. It does not know what is drawn.
- The engine calls only the scene, and the scene calls everything else. After looking at a scene one knows what runs, and in which order.
- A scene can be a class, an object or a function, or games without classes would still have to write one.
- The site shows one small game in eight styles, and a small ECS is one of them. The engine exports nothing for any style.

Objects are slower than arrays, and that matters in two places. The solvers of physics copy bodies into arrays for each step, so they
count as before and give the same numbers. Drawing goes through a flat list of the tree, which is made again only when something comes or goes.
Together, games are as fast as they were.

`z` counts from the parent, and at the same `z` the order of adding decides. Before, the kind of thing did, which nobody could guess.

## Hearing and shaking

The platforms only know volume and side. `Audio` works both out from places, once per drawn frame, so there is one formula
and not one for each platform. Changes are spread over a few milliseconds, or they would crackle.

An effect is computed by `sound/effects.ts` on Windows, and done by the nodes of Web Audio in browsers. The formulas are those of the
standard, so both give the same to a hundredth of a percent, and `tests/sound.mjs` compares them. A room has no node, but a browser can
repeat what the room makes out of one click, so it gets exactly that. Chrome needs one block of 128 samples more for each repeated echo.

MP3 is decoded by SDL_mixer, which takes away the silence that encoders add. `sound/vorbis.ts` reads OGG: three
minutes in a second, with a break every 12 ms so that the window stays alive.

A gamepad only shakes if it was used last. Many people have one on the desk while they use the keyboard. It also stops when the
window loses the focus or closes.

Each gamepad keeps values of its own, and the common `Input` has the most of all of them. So a game for one player does not have to
know that there can be several. When the window loses the focus, nothing is held, but nobody has left either.

A scene is made before it is shown, so `born` lends it the input of the game. Otherwise `input.with(…)` in a field would listen to nothing.

## Files

A font from a file is asked for by a name that comes from the name of the file. In browsers that is all there is to it. Windows
only knows fonts by the name inside, so `native/ttf.ts` reads that. Weights are left to the file, because browsers and Windows
make fonts bold in different ways when the file is not.

The build reads `.aseprite` files itself (`tool/aseprite.ts`), after the official description. The game gets a PNG and the
clips. What cannot be shown exactly, such as blend modes, is an error with the name of the layer, not a picture that is a little
wrong. `tests/aseprite.ts` writes such files for the tests. `glyde/test` teaches `bun test` to read them, or a scene
that imports one could not be tested.

## Time
Fixed steps, 120 per second by default, and drawing blends the last two. At most 12 steps per frame: a slow device runs
in slow motion instead of falling behind. Nothing is drawn while nothing changes.

## Collisions
Boxes do not turn unless a body `turns`. That keeps the solver in `physics.ts` small, and suits crates, platforms and tiles.
What turns is in another one, see below.

- The grid fits the usual body. Bodies more than four times as large are compared with all others, so that one huge one
  does not put thousands of small ones into the same cell (3,000 bodies and a huge one: 211 ms per step before, 3 ms now).
- A body that moves further than its own half size in a substep looks along its way and stops at the first thing.
- The edge between two tiles is not an edge, or things would stumble while they slide over flat ground.
- `touch` and `part` are called after the solver, so that they can change the world freely.
- A character is not a body that is pushed. `Mover` moves one axis after the other and stops at what it meets, so it
  goes exactly as fast as the game says.

A character on a slope is still an upright box, so its lower corner stands on the ground and its middle is a little above it.
That is what a box does, and it needs no exceptions where a slope ends at a tile. It walks in steps of at most one unit there.
Loose bodies push away from the floor of a slope at a right angle. Sides of tiles that touch other ground do not push.

`path` looks for places where the whole `size` fits. Someone two tiles wide walks on the lines between tiles, not in the middle
of one. The way is then pulled straight with the same check that the test uses: the box, moved along each piece.

## Bodies that turn
`Physics` looks at the world in each step. If a body `turns` or has `points`, or if there is a joint or a `Ground`, `turning.ts` does
the work for all bodies, and otherwise `physics.ts` as before. Both hold the same tests in `tests/world.test.ts`, and a test compares
the old one with numbers from before there was a second. Upright bodies among turning ones cannot be turned, that is all.

- Contacts are forces at up to two points of each pair. They are found in a few rounds in each of four substeps, and remembered for the
  next step, which starts with them. So a pile stands still, although one round is far from exact.
- Contacts and joints give in a little, like very stiff springs. A second round in each substep, without that, takes out the speed
  which it added.
- Contacts are found before things touch, so far ahead as they can move in a step but never further than their own size. What is
  faster looks along its way, like above.
- The ground knows what comes before and after each piece. A side of a box is only hit by a corner of the ground that sticks out, so
  nothing stumbles where two pieces meet. Tiles become such pieces too, from their open sides.
- A round body rolls from piece to piece, and takes along what it remembers. Its contact does not turn with it, or a quick
  wheel would sink in.
- Parts of polygons have a fragment program of their own (`gl_piece`), and each batch says which one it needs. As one more branch of the common program they made every game a quarter slower on a software GPU.
- A `Polygon` cuts its shape into triangles, once. A side between two of them is computed the same for both, whichever way around, so each
  pixel belongs to one. Only outer sides are smooth.

Mass is what the game says, not size times weight: a game knows better what should be heavy. Things that carry much more than
they weigh need more substeps.

## A tilted world
The game counts flat, and only `Isometric` knows that the picture is tilted. So physics, movers, rays, paths and scripts are the
same as in a game that is seen from the side, and games without a `view` do not pay for it.

- Thin walls did not need new collision code. Each floor has a hidden `TileMap` with four parts to the side of a tile, and a wall
  is a row of solid ones. Walls lie at the north and west edge of their tile, not on the line, so that no part is shared.
- `low` is a kind of tile that stops bodies, but not rays: tables, water, windows, and the edge of an upper floor.
- On stairs, a body is on floor 0.5. So it meets neither the walls below nor those above, without an exception anywhere.
- Sorting by depth alone is wrong for walls, which are long and thin: someone at the end of one is in front of it, although their
  feet are further up. Things that overlap in the picture are compared by their boxes on the ground, and only those.
- Tall things are cut at the height of each floor, or a tree would be all in front of an upper floor, or all behind it.
- Light and sight are worked out for each tile on the CPU, again only where something moved. A quad then blends four corner colors.
  A corner takes the mean of the tiles around it, but only of those that no wall separates from it, so no light leaks.
- Upstairs one sees down over the edge, but from below nobody sees onto a floor.
- A piece of land only keeps what differs from what the game made. That is small to save, and the game can change what it makes.

## Particles
Not things of their own: nobody asks for one of them, and leaving that out makes them cheap. They are not part of what repeats
with a seed.

## Mistakes
An error in a step can leave the world half changed. Going on with the next step would hide that, or throw 120 times a
second, so the scene ends and `Crash` takes its place.

## Time away
Browsers draw no frames in a hidden tab and slow its timers down, but not those of a worker, so a worker wakes scenes that
never pause. Real time becomes steps of the usual length. Those that do not fit into a frame wait for the next one, up to
a minute of them, so a long sleep does not end in a long freeze.

## Splash
It is in the HTML because everything else has to be downloaded first. Only its color is needed before the game runs, and
the build runs `splash()` of the Window for that, alone, because the
rest of a game cannot run there. 

A scene cannot be there before the engine is. `@web` on its `ui()` lets the author say what can: the build runs the scene in
a process of its own (`tool/play.ts`) and writes the interface as flex boxes (`tool/html.ts`), because the layout of the
engine was modelled on them, and they fit any screen without a script.
`@web` comes from glyde/web, where the reader expects it. In a native build that import
is `native/web.ts`, which leaves `ui()` as it is. `@web(page)` changes the live scene too, not only the page, so that
nothing jumps when one takes over from the other. Recording everything a scene does as CSS animations
works too, but is a second renderer to keep up with the first. The first scene starts when the splash was seen, so that no music or
countdown runs behind it.

## Drawing
One instanced quad with a distance function draws every shape, border, shadow and word. Custom shaders split the batch.
A lost GPU is started again and everything is uploaded from the scene.

Images are textures of their own, so a change of image also splits the batch. Pixel art is blended only across the seam
between two texels, one screen pixel wide, which keeps it even at any zoom and rotation.
Sorting by `z` and writing 10,000 sprites takes about 3.5 ms per frame on the CPU (Bun, this container).

Colors are premultiplied, so light needs no other blend mode: a pixel with color but without alpha only adds. `GLOW` is one bit
in the kind of a quad, and glowing things share draw calls with everything else.

The pieces of a line are cut where they meet. Both work out from the same numbers on which side a pixel is, because rounding
in two different ways left holes. A transition is one more quad over the interface, and below the filter.

A lens halves the picture until the blur is only a few pixels wide, blurs that across and then down, and stretches it again.
So the size of the blur hardly matters for the time. `tests/looks.mjs` compares it with an exact Gaussian edge.
Bloom takes its bright parts before the blur, because in a blurred picture small lights are no longer bright.

A blend mode, a mask or a mesh gets a GPU program of its own and starts a new batch. They could have been a few more branches in the
common shader, but every pixel of every game would have paid for those. A mask is drawn first, into a picture as large as the screen.

`Canvas` keeps a list of what was drawn since the last frame, and the renderer draws only that into its texture. So a million dots
cost nothing once they are there. Text on it waits until the atlas has the letters, and `settled` then puts them in their place.

## Scripts
A battle is a sequence, and sequences are awkward in a `step`: each one becomes a state machine with timers. A script is
a generator that the scene advances once per step. Promises would do the same, but they run in real time: they would not
pause, speed up, or run in `simulate`.

## What the battle showed
`battle` was written to see where the API strains.
- Rules, show and UI separate well: `rules.ts` knows no time or drawing, scripts play its results, the UI reads signals.
  300 games run in a fraction of a second, and whole games with animation run in tests without a browser.
- Six fighters are six objects. `Actor` is a class that draws itself, and there was never a reason for more.
- Its figures were sprites with eight frames, and are now puppets: about ten parts each, drawn once into a `Canvas`, and turned at their joints in each
  frame. A pose is a list of angles, so a figure gets from any pose into any other without drawings for the way there.
- Missing before, now in the engine: scripts, world text, `swap`, arrow keys, `Scene.assets`, padding on text.
- Parents, `overlay` and color tweens came next: a cut-in was six things placed and removed by hand, and is now one
  stage with children. Tweens still cannot take signals.
- The world is not in the mirror. The battle announces what happens through a `status` text instead.

## What Last Stop showed

A game that is mostly interface. Its rules are functions over one plain `State` that is saved as it is, so a test can play a hundred lives in a few seconds,
and the screens are only another player of the same rules.

- **Everything made by hand has to be possible.** Each kind of handiwork is an object without a screen: `down`, `move`, `up`, `step`, `score`. Tests play it at every difficulty, with hands that know how and hands that do not.
- **What decides stays in view.** Goods scroll, but the scales and the offer stand below them. On a phone they were out of sight at first.
- **The game is kept between things, never in the middle of one.** Leaving during a shift or a trip begins it again with the same luck, so that leaving is no way out.
- **People are curves, and only their faces are drawn in each frame.** Clothes, head and hat go into a `Canvas` once for each guest. Without that they took 3 ms of each frame, now under 1.
- **Items are drawn once, into a `Canvas`,** and each picture in the interface is a frame of it. Under the monocle the same functions draw them large.

## The mirror does the interaction
On the web only. Buttons, inputs and scroll areas are real elements, so hit testing, focus, keyboard and scrolling are the browser's.
Whatever misses them reaches the scene. Inputs also show their own text, because caret, selection and IME belong with it.

Scrolling moves the DOM before the canvas is redrawn. Only highlights and input text can be seen to lead, by about a
frame. The first version avoided this by moving the canvas with the page, which cannot work with a world behind the UI.

With `web.mirror` set to `false` none of this is there, and `ui/controls.ts` does it, the same code as on Windows. One hidden
input remains: only an element can call the keyboard of a phone or an IME. It edits the text, and the engine draws it.

## Sliders, lists and dialogs
- **They are made of boxes and buttons,** so there is little that has to exist twice. What they needed was given to every element: what else a screen
  reader should know, keys that an element takes for itself, being left out by Tab, and lying over everything.
- **A slider is a real one in the page,** but the engine works out where the pointer is on it. Browsers count from the middle of a knob whose size we do not know.
- **What lies over everything is laid out against the screen, not where it stands in the tree.** So the list of a dropdown is not cut off by the box that scrolls it.
  In the page the rest is `inert`, and without the page `Controls` looks for nothing outside of the top one.
- **While something is open, the scene hears no keys.** Otherwise Escape would close a dialog and pause the game at once.
- **Arrows on a slider change it, and those along a row of tabs choose.** Up and down still leave, or a gamepad could not get past.
- **They take anything with a `value`,** because many games keep their settings in one object, and would need a second copy in signals.

## New code in a running game
The usual way, one module after the other with a boundary that accepts, does not fit: a class, a table of data and a function are held by
things, by scenes and by callbacks, which would all keep the old ones. So `tool/hot.ts` makes every name at the top of a
file changeable, and after an edit all code of the game runs again next to the old. It is small and takes a few milliseconds. Then
`dev/hot.ts` points the names in the old code to the new things, and gives old prototypes the new one as their parent, so that
objects find the new methods. The engine is a file of its own that stays, or there would be two of each class.

- What was made the same way stays the same object, with what happened to it. That is found by comparing what it is made of when it
  is made, before the game changes it. Signals, sheets and plain data are changed in place, because others hold them.
- Whether the scene has to start again is decided from what its fields, constructor and `enter` use *right away*. A function that
  is only called later does not count, or drawing a wheel differently would put the truck back to the start.
- When in doubt it keeps the scene: there is a button to start it again, but none to get it back.
- The tools are a page that talks to the game through the server. So they work for a phone and for Windows, and cannot disturb the
  interface of the game. They only read private parts of the engine, and are not a reason to make any public.

## Not here yet
- Native: screen readers (UI Automation), selecting text, IME windows, color emoji, other systems than Windows
- Packing many images into one texture
- Bodies that rest and sleep, hills that move, characters that walk on tilted boxes, and turning ones in tilted worlds
- Tiles that are turned or animated, and tilesets in files of their own
- Clipping to rounded corners, animated layout, sliders and other widgets
- Hot reload: scripts that run keep their old text, and so does state in variables inside of `ui()`
- A fallback without WebGPU: a message is shown
- Exit transitions: `when` and `each` remove things at once

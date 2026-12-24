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

Native means Direct3D 11, not 12 or Vulkan. For quads they draw the same picture, and 11 needs a tenth of the code.
Everything is called through Bun's FFI. The DLLs are part of Windows, so nothing is shipped besides the .exe.
Games write shaders in TypeScript. During the build `tool/shader.ts` compiles them to WGSL, and for Windows naga translates that to HLSL,
which Windows compiles at the start. The compiler reads the syntax tree, so `+`, `if` and `for` mean what they always do. The usual
alternative is to record calls such as `x.mul(2).add(1)`, which needs no compiler, but an `if` in it would silently do the wrong thing.
Only numbers, booleans and colors exist, and types follow from the values. The function also stays in the game as it is, so
`tests/shader.mjs` can compare the pixels of the GPU with what the same function gives in TypeScript.

Text is drawn by GDI at four times its size and shrunk. That gives smooth letters without hinting, with widths that
grow evenly with the size, so the layout is the same at every pixel density.

A browser does hit testing, focus and typing for the web version. `native/controls.ts` does them for Windows. It knows
only UI nodes, so it is tested without a window.

A callback from Windows must return before the program can exit, so closing sets a flag that the main loop reads.

## ECS for the world, not for the UI
UI is a small tree of unlike things with a lot of structure, which is what an ECS is worst at.
Queries are kept up to date as entities change. Removing inside a system waits until the system ends.

Systems are written for one entity. The cursor costs about 1.1 ms per step for 50,000 entities with two components,
against 0.16 ms for a loop over the arrays (Node 22, this container). Physics uses the arrays.

Every component reserves its columns for the whole `capacity` (65,536 by default), so arrays never move.

## Hearing and shaking

The platforms only know volume and side. `Audio` works both out from places, once per drawn frame, so there is one formula
and not one for each platform. Changes are spread over a few milliseconds, or they would crackle.

A gamepad only shakes if it was used last. Many people have one on the desk while they use the keyboard. Windows lets the motors
run until somebody stops them, so `native/xinput.ts` does that also when the window loses the focus or closes.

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
Boxes do not turn. That keeps the solver small and suits crates, platforms and tiles. Turning needs contact points, and
stacks of turning boxes need much more care to rest.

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

## A tilted world
The game counts flat, and only `Isometric` knows that the picture is tilted. So physics, movers, rays, paths and scripts are the
same as in a game that is seen from the side, and games without a `view` do not pay for it.

- Thin walls did not need new collision code. Each floor has a hidden `TileMap` with four parts to the side of a tile, and a wall
  is a row of solid ones. Walls lie at the north and west edge of their tile, not on the line, so that no part is shared.
- `low` is a kind of tile that stops bodies, but not rays: tables, water, windows, and the edge of an upper floor.
- On stairs, a body is on level 0.5. So it meets neither the walls below nor those above, without an exception anywhere.
- Sorting by depth alone is wrong for walls, which are long and thin: someone at the end of one is in front of it, although their
  feet are further up. Things that overlap in the picture are compared by their boxes on the ground, and only those.
- Tall things are cut at the height of each floor, or a tree would be all in front of an upper floor, or all behind it.
- Light and sight are worked out for each tile on the CPU, again only where something moved. A quad then blends four corner colors.
  A corner takes the mean of the tiles around it, but only of those that no wall separates from it, so no light leaks.
- Upstairs one sees down over the edge, but from below nobody sees onto a floor.
- A piece of land only keeps what differs from what the game made. That is small to save, and the game can change what it makes.

## A world with depth

This is an experiment. `perspective` is a second `WorldView`, so all rules about the ground stay flat: a body is a shape on the map, and `up` is only for looks and jumps. That gives up things above each other that one can stand on, and in return nothing in physics, rays or paths had to change.

Meshes are made in code, since games here are TypeScript only. Equal meshes are drawn with one call, and the matrix of each thing is worked out on the CPU, where the parents are known. The sun has one shadow map around what the camera follows. Lamps have no shadows, so they shine through walls: up to 16 of the nearest are lit. Things that are half solid leave out pixels in a pattern, because sorting them would undo the drawing in one call.

Models come as `.glb`, because everything can write it, and one file has all. The build reads each once, to know its height and the names of its clips and to explain mistakes, and the game reads it again when it loads. All meshes of a file become one, with a part for each picture, so a model is one thing to draw. What is not on a skeleton but moves, such as a wheel, is treated as if it had a joint of its own. Poses are worked out on the CPU, where children that are held need them too, and the GPU bends the corners. So a crowd in different poses is still one call.

`Animated` keeps a list of what plays. A new clip goes on top and covers the others little by little, and what is covered is dropped. This way nothing jumps, even if the clip changes again before that is done.

The shader is WGSL inside the engine, and the build translates it for Direct3D. Quads, text and `lens` come after it and are the same as in flat games.

## Particles
Not entities: nobody asks for one of them, and leaving that out makes them cheap. They are not part of what repeats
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

## Scripts
A battle is a sequence, and sequences are awkward as systems: each one becomes a state machine with timers. A script is
a generator that the scene advances once per step. Promises would do the same, but they run in real time: they would not
pause, speed up, or run in `simulate`.

## What the battle showed
`battle` was written to see where the API strains.
- Rules, show and UI separate well: `rules.ts` knows no time or drawing, scripts play its results, the UI reads signals.
  300 games run in a fraction of a second, and whole games with animation run in tests without a browser.
- ECS suits particles. For the six fighters it adds little, so `Actor` is a class that holds an entity.
- Missing before, now in the engine: scripts, world text, `swap`, arrow keys, `Scene.assets`, padding on text.
- Parents, `overlay` and color tweens came next: a cut-in was six entities placed and removed by hand, and is now one
  stage with children. Tweens still cannot take signals.
- The world is not in the mirror. The battle announces what happens through a `status` text instead.

## The mirror does the interaction
On the web only. Buttons, inputs and scroll areas are real elements, so hit testing, focus, keyboard and scrolling are the browser's.
Whatever misses them reaches the scene. Inputs also show their own text, because caret, selection and IME belong with it.

Scrolling moves the DOM before the canvas is redrawn. Only highlights and input text can be seen to lead, by about a
frame. The first version avoided this by moving the canvas with the page, which cannot work with a world behind the UI.

## Not here yet
- Native: screen readers (UI Automation), selecting text, clipboard, IME windows, color emoji, other systems than Windows
- Packing many images into one texture
- Bodies that turn, slopes and joints
- Tiles that are turned or animated, and tilesets in files of their own
- Clipping to rounded corners, animated layout, sliders and other widgets
- Keeping state on hot reload: an edit reloads the page
- A fallback without WebGPU: a message is shown
- Exit transitions: `when` and `each` remove things at once

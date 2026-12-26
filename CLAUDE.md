# glyde

A 2D game engine for the web (WebGPU) and Windows (SDL 3). Read `README.md` for the API and `docs/DESIGN.md` for the reasons.

- `packages/glyde/src`: the engine. `web/` and `native/` are the two platforms behind `platform.ts`; `tool/` is the `glyde` command, with the shader compiler. `dev/` is only in games in development: `hot.ts` swaps code (the other half is `tool/hot.ts`), `link.ts` and `panel.ts` are the two ends of the tools.
  `demo`: sandbox and reader. `battle`: turn-based battle; `heroes.ts`, `foes.ts` and `beasts.ts` draw its figures in parts, which `puppet.ts` turns at their joints; `faces.ts` has the close-ups, `sounds.ts` the sounds.
  `lastlight`: a small game with menus. Its menu and its game are scenes of the same class. After changing its numbers, look at what `tests/lastlight.test.ts` prints.
  `platformer`: Ember, which uses collisions, actions, tiles, the camera and particles. `platformer/tools/make.mjs` draws its art with `canvas.mjs`, which Night Shift uses too, and writes `src/level.json`, a map for Tiled. `tests/platformer.test.ts` plays each part of the level.
  `nightshift`: Night Shift, a stealth game which uses rays, paths, glow, transitions, `.aseprite` files, an own font, and sounds with a place. `nightshift/tools/make.ts` draws its art, `src/floors.ts` has the maps. In `tests/nightshift.test.ts` a bot finds an unseen way through each floor: run it after changing a map or a guard.
  `firstsnow`: First Snow, a hunting game which uses `iso/` (land, light, sight, floors, pieces) and `lens`. `firstsnow/tools/make.ts` renders its art, `src/valley.ts` is the fixed map, `src/forest.ts` makes a new one from a seed. In `tests/firstsnow.test.ts` a bot has to fill the smokehouse: run it after changing numbers.
  `overland`: Overland, a truck game which uses turning bodies, `Ground`, joints and `Polygon`. `src/roads.ts` has the roads as lists of what comes next. Everything is drawn in code. In `tests/overland.test.ts` a bot drives each road at several speeds: run it after changing a road or the truck.
  `spill`: Spill, a paint game for up to four, which uses `Canvas`, masks, `Mesh`, players and channels. `src/court.ts` has the rules without a screen: what counts is its grid of cells, and the canvas only shows it. In `tests/spill.test.ts` bots play every arena: run it after changing numbers or walls.
  `laststop`: Last Stop, a trading game which is mostly interface. `src/rules.ts`, `crime.ts`, `life.ts` and `home.ts` are functions over one plain `State` and run without a screen; `items.ts`, `guilds.ts`, `people.ts` and `places.ts` are its lists. `bench/` has a kind of handiwork per file, `icons.ts` draws every item, `folk.ts` everybody who comes to the counter: only their faces move, the rest is kept in a `Canvas`. In `tests/laststop.test.ts` a careful player trades 100 lives, and hands do each kind of work at every difficulty: run it after changing a price, a recipe or a number.
  `site`: the documentation, a glyde game that runs other scenes. `.github/workflows/site.yml` checks everything and deploys it.
- A new export has to be listed on the reference page in `site/src/pages.ts`. Samples there are type-checked by `tests/site.test.ts`.
- Checks: `bun test tests`, `bun run typecheck`, `node tests/browser.mjs [dpr ...]`. `node tests/battle.mjs [menu|wide|phone ...]`, `node tests/lastlight.mjs [wide|phone]`, `node tests/platformer.mjs [wide|phone|crash]`, `node tests/nightshift.mjs [wide|phone]`, `node tests/firstsnow.mjs [wide|forest|phone]`, `node tests/overland.mjs [wide|phone]`, `node tests/spill.mjs [wide|pad|phone]`, `node tests/laststop.mjs [wide|phone]`, `node tests/web.mjs`, `node tests/hot.mjs`, `node tests/tools.mjs`, `node tests/shader.mjs`, `node tests/pen.mjs`, `node tests/splash.mjs`, `node tests/looks.mjs`, `node tests/assets.mjs`, `node tests/controls.mjs`, `node tests/sound.mjs`, `node tests/threads.mjs`, `node tests/video.mjs`, `node tests/bare.mjs`, `node tests/site.mjs [wide|phone]`.
  DPRs and parts can run in separate processes.
  Look at the screenshots in `tests/out`. Native builds have no automatic check beyond `tests/engine.test.ts`: run the .exe. On Linux, development builds run with the add-on that `bun packages/glyde/src/native/cpp/build.ts linux-x64` makes: set `GLYDE_SYSTEM` to the full path of `native/system.linux-x64.node`, which git ignores. `tests/system.test.ts` uses it too, if it is there. `GLYDE_GPU=vulkan` or `direct3d12` picks what draws, and `GLYDE_GPU_CHECKS=1` has the driver check every call.

## Rules
- Games are written in TypeScript only, shaders too. `core/math.ts` and the color functions have twins in `tool/shader.ts`: change both.
- No runtime dependencies. Build and test tools are fine. Never `bun:ffi`: everything of the system goes through the add-on in `native/cpp/` (C++, Node-API, with SDL 3, SDL_ttf and SDL_mixer inside). A new function needs C++ in `system.cpp` with an `ADD`, and its types in `native/system.ts`. After any change there, run `native/cpp/build.ts` and commit `system.win32-x64.node`, or a test fails. What SDL can do is never asked of the system directly: only `media.h` and the drag hook know Windows. Load it only through `system()`, because workers and tests import the same files.
- What a game can set without code belongs into `glyde.config.ts` (`config.ts` has the types, `tool/config.ts` reads and checks it), and only there. A new setting needs both, and a line on the configuration page of the site.
- Native builds are compiled ahead of time. Do not hand on `globalThis` or `Bun` as values, and do not read or write fields of engine objects by computed names in code that runs often: the program gets larger, and the code slower.
- Shared code imports nothing from `web/` or `native/`, and those nothing from each other.
- The engine has no pattern for games, and recommends none. It calls the scene, and the scene calls the rest. Styles are examples in `site/src/styles`: nothing in there is exported by the engine. `tests/styles.test.ts` plays all eight, and they have to stay the same game.
- Fields of the engine in `Group` and what extends it have symbols for names, so that games can use any name.
- `ui/controls.ts` does the interaction without the mirror: on Windows, and in browsers with `web.mirror: false`. A new kind of element has to work in both.
- Mirror text stays within 1px of the drawn text. Never hide it with `opacity: 0`.
- The splash exists twice, as HTML in `tool/splash.ts` and drawn in `native/splash.ts`. Both take times and sizes from `splash.ts`. `tool/html.ts` writes the interface of a scene with `@web`: a new style or element has to be added there too.
- `physics.ts` has the solver for upright bodies and picks `turning.ts` as soon as something turns, hangs on a joint or stands on `Ground`. Worlds without those have to stay the same, number for number.
- Code in `physics.ts` and `turning.ts` runs for thousands of bodies: no new objects in its loops, and look at the time that `tests/world.test.ts` prints.
- `background` in `core/background.ts` starts the whole program again in a worker, which stops in `launch`. So code at the top of a file runs there too, without `document`: `web/` may not touch it before the host is made.
- `online.ts` and `tool/relay.ts` speak the same messages: change both. What comes from others is never trusted, and everything in the relay has a limit.
- `core`, `thing.ts`, `physics.ts`, `scene.ts` and `ui/layout.ts` must run without a browser.
- TypeScript is strict. Comments explain why, not what.
- A new kind of object that games keep at the top of a file, and that others hold, needs a case in `merge` of `dev/hot.ts`. Nothing outside of `dev/` and `tool/` imports from `dev/`.

## Git
- Commit only when asked, as the user in git config. Never as Claude, and no session link or co-author line.

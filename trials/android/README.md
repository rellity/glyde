# Does Bun run inside of an Android app?

Yes. This is the smallest app that shows it: `host.c` loads Bun's program as a library and enters it, `game.js` runs in it, and
`tiny.c` is a Node-API module that opens a window with SDL and draws boxes with Vulkan. Tried in the emulator (Android 17, x86_64).

What it needs:
- **Bun is loaded with `dlopen`** under the name `libbun.so`. It has no exported `main`, so the host builds on the stack what the system
  gives a new program (arguments, environment, facts about the machine) and jumps to its first instruction.
- **It gets a thread with 64 MB of stack.** Whether SDL's own would be enough was not tried. SDL has to be told that this is its main thread.
- **A module names `libbun.so` as a library that it needs,** or it does not find the functions of Node-API. It is linked against a stand-in
  without versions, because Bun has no name as a library, and Android would look for one.
- **Libraries have to be unpacked** (`extractNativeLibs`), so that they have a path.
- `SDL_LoadFile` looks into the folder of the app before the files in the .apk.
- When Bun ends, the app ends.

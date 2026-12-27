import type { BunPlugin } from 'bun'

/** What the game itself hears of the configuration. The build puts it in. */
export interface Settings {
  title?: string
  /** Where the picture is. */
  icon?: string
  width?: number
  height?: number
  minSize?: { width: number; height: number }
  resizable?: boolean
  mirror?: boolean
  gpu?: 'direct3d12' | 'vulkan'
  fps?: boolean
}

/** Everything about a game that is not code of the game. All of it can be left out. */
export interface Config {
  /** The file with the Window class. `src/main.ts` without it. */
  main?: string
  /** On the window, the tab and the app. Without it, the name of the folder. */
  title?: string
  /** For search engines. */
  description?: string
  /** A square PNG picture for the window, the tab and the app, such as `./src/icon.png`. */
  icon?: string
  /** Such as `1.2.0`. Without it, that of the package.json. Android only updates to a higher one. */
  version?: string
  /** The folder for what is built. `dist` without it. */
  out?: string
  /** Names that the build replaces by a value: `{ API: 'https://…' }`. Declare them once: `declare const API: string`. */
  define?: Record<string, string | number | boolean | null>
  /** Plugins for Bun, which come before those of the engine. */
  plugins?: BunPlugin[]
  /** Show from the start how many frames per second there are, for trying the game on a phone. The same as `game.showFps`. */
  fps?: boolean
  /** The window of native builds. */
  window?: {
    /** Of the inside. 1280 by 720 without it. */
    width?: number
    height?: number
    /** How small the player can make it. */
    minSize?: { width: number; height: number }
    /** `false` keeps it at its size. */
    resizable?: boolean
  }
  web?: {
    /** The folder for the page. */
    out?: string
    /**
     * The interface is also there as invisible HTML in the same place, for screen readers, searching in the page and the tools
     * of the browser. `false` leaves that out, and the game does everything itself, as in native builds. Then nothing of it can be
     * read aloud, found or selected.
     */
    mirror?: boolean
  }
  native?: {
    /** The .exe file. */
    out?: string
    /** What to draw with. Without it, the first that works, and Direct3D 12 before Vulkan. */
    gpu?: 'direct3d12' | 'vulkan'
    /** Builds that are made on Windows turn the game into machine code, which makes the program smaller. `false` if that causes trouble. */
    aot?: boolean
  }
  android?: {
    /** The .apk file. */
    out?: string
    /** Name of the app for the system, such as `com.example.overland`. It must stay the same for updates. */
    id?: string
    /**
     * The game runs without a browser: SDL draws it with Vulkan, and Hermes, the small engine of React Native, runs its code. New, and not everything
     * works yet: no `fetch`, no playing online, no films. Needs Android 11.
     */
    native?: boolean
    /** A keystore of your own. Its password is in the variable GLYDE_KEY_PASSWORD, never in here. */
    key?: string
    /** How a phone has to be held. Without it, both ways are fine. */
    orientation?: 'landscape' | 'portrait'
    /** The game uses `fetch` or `WebSocket`. Apps are not allowed to without this. */
    internet?: boolean
    /** Ask for the microphone when the game wants to `record`. The other platforms ask anyway. */
    microphone?: boolean
  }
  /** Of `glyde web`, while you work on the game. */
  server?: { /** 5173 without it. */ port?: number }
  /** Of `glyde relay`, for games that are played together. */
  relay?: { /** 8080 without it. */ port?: number }
}

/** What is being done, for a configuration that depends on it. */
export interface Task {
  command: 'web' | 'native' | 'build' | 'relay'
  target: 'web' | 'native' | 'android'
  /** For working on the game, not for giving it away. */
  dev: boolean
}
export type ConfigSource = Config | ((task: Task) => Config | Promise<Config>)

/** Only helps the editor to know what there is. `glyde.config.ts` exports it: `export default defineConfig({ title: 'Overland' })` */
export const defineConfig = <T extends ConfigSource>(config: T): T => config

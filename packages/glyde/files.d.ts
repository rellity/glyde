// What importing a file gives, when `glyde` builds the game.
declare module '*.png' { const url: string; export default url }
declare module '*.jpg' { const url: string; export default url }
declare module '*.webp' { const url: string; export default url }
declare module '*.wav' { const url: string; export default url }
declare module '*.ogg' { const url: string; export default url }
declare module '*.mp3' { const url: string; export default url }
declare module '*.ttf' { const url: string; export default url }
declare module '*.otf' { const url: string; export default url }
/** A drawing of Aseprite, with its frames and tags. */
declare module '*.aseprite' { const drawing: import('glyde').Aseprite; export default drawing }
declare module '*.ase' { const drawing: import('glyde').Aseprite; export default drawing }
/** A model of Blender or others, with its animations. */
declare module '*.glb' { const model: import('glyde').Figure; export default model }
/** A map of the Tiled editor, for `tiled()`. */
declare module '*.tmj' { const map: unknown; export default map }
/** A shader of the engine, translated for Direct3D. */
declare module '*?hlsl' { const code: string; export default code }
/** The text of a file. */
declare module '*?source' { const text: string; export default text }

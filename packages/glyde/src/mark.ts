import type { Child } from './ui/node'

const marked = new WeakSet<object>()

type Method = (this: never) => Child
export interface Web {
  /** The page has the same interface as the scene. */
  <M extends Method>(method: M, context: ClassMethodDecoratorContext): M
  /** Browsers have this interface instead, in the page and in the scene. `ui()` is for native builds. */
  <S>(page: (scene: S) => Child): (method: Method, context: ClassMethodDecoratorContext<S>) => void
}

function mark<M extends Method>(method: M, context: ClassMethodDecoratorContext): M {
  if (context.name !== 'ui' || context.static) throw new Error('@web goes on ui()')
  marked.add(method)
  return method
}

/**
 * Put it on the `ui()` of a splash scene, and web builds write that interface into the page as HTML.
 * It is there before any script has loaded, as it looks when the scene starts.
 * With a function, `@web(page)`, browsers show what that returns. Native builds only know `ui()`.
 */
export const web = ((first: (scene: unknown) => Child, context?: ClassMethodDecoratorContext) => (context
  ? mark(first as Method, context)
  // The scene has to change as well, or the picture would jump when it takes over.
  : (_: Method, context: ClassMethodDecoratorContext) => mark(function (this: unknown) { return first(this) }, context))) as Web

export const isMarked = (method: object): boolean => marked.has(method)

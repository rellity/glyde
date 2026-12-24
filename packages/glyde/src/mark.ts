// What a game may import from glyde/web in a build for any platform. The build
// for Windows takes this file instead, so that nothing else of web/ gets into it.

import type { Child } from './ui/node'

const marked = new WeakSet<object>()

/**
 * Put it on the `ui()` of a splash scene, and web builds write that interface into the page as HTML.
 * It is there before any script has loaded, as it looks when the scene starts. Native builds ignore it.
 */
export function web<M extends (this: never) => Child>(method: M, context: ClassMethodDecoratorContext): M {
  if (context.name !== 'ui' || context.static) throw new Error('@web goes on ui()')
  marked.add(method)
  return method
}

export const isMarked = (method: object): boolean => marked.has(method)

// What a game gets from glyde/web in a build for Windows. There is no page, so
// the interface of a scene is always its `ui()`.

import type { Web } from '../mark'

export const web = ((method: unknown, context?: ClassMethodDecoratorContext) => (context ? method : (own: unknown) => own)) as Web

import type { Physics } from './physics'

/**
 * Every `Physics` that was used since the last step began, so that the developer tools can show what collides.
 * Physics belongs to the game, and the scene knows nothing of it.
 */
export const active = new Set<Physics>()

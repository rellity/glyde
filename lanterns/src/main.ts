import type { Game, Window } from 'glyde'
import { Walk } from './walk'

export default class Main implements Window {
  title = 'Lanterns'
  description = 'A walk through a snowy valley at night, in 3D. Light the five lanterns, and the morning comes.'
  splash() { return '#0b1226' as const }
  main(game: Game) { void game.go(Walk) }
}

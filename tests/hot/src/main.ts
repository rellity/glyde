import { type Game, type Window } from 'glyde'
import { Room } from './room'

export default class Main implements Window {
  title = 'Hot'
  splash() { return false }
  main(game: Game) { game.go(Room) }
}

import type { Window } from 'glyde'
import { Arena } from './arena'

export default class Main implements Window {
  title = 'Cinderfall: a glyde battle'
  scene = Arena
}

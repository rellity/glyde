import type { App } from 'glyde'
import { Arena } from './arena'

export default class Main implements App {
  title = 'Cinderfall: a glyde battle'
  scene = Arena
}

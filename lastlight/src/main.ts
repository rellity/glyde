import type { App } from 'glyde'
import { Menu } from './menu'

export default class Main implements App {
  title = 'Last Light'
  description = 'You keep a lighthouse. Turn its beam to burn the shades that come out of the sea, for seven nights.'
  scene = Menu
}

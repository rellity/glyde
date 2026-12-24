import type { App } from 'glyde'
import { Sandbox } from './sandbox'

export default class Main implements App {
  title = 'glyde sandbox'
  scene = Sandbox
}

import type { Window } from 'glyde'
import { Sandbox } from './sandbox'

export default class Main implements Window {
  title = 'glyde sandbox'
  scene = Sandbox
}

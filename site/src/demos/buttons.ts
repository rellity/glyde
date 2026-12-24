import { button, column, gradient, input, Scene, signal, style, text } from 'glyde'

const base = style({
  padding: [11, 20], radius: 10, weight: 700, width: 'grow', transition: 0.18,
  disabled: { opacity: 0.45 },
})
const solid = style(base, {
  color: '#101a6b', fill: '#ffd60a', shadow: { y: 4, blur: 0, color: '#a88c00' },
  hover: { fill: '#ffe45c' }, press: { shadow: { y: 1, blur: 0, color: '#a88c00' }, fill: '#f0c800' },
})
const line = style(base, {
  color: '#fff', border: { width: 2, color: '#ffffff80' },
  hover: { border: { width: 2, color: '#fff' }, fill: '#ffffff1f' },
})
const field = style({
  width: 'grow', padding: [11, 14], radius: 10, color: '#fff', fill: gradient(90, '#1428b8', '#1d34d8'),
  border: { width: 2, color: '#ffffff40' }, transition: 0.18, focus: { border: { width: 2, color: '#ffd60a' } },
})

export class Buttons extends Scene {
  private name = signal('')
  private said = signal('Type a name.')

  ui() {
    const { name, said } = this
    return column({ place: 'center', width: 250, gap: 14, color: '#fff' }, [
      input(name, field).placeholder('Your name').label('Your name'),
      button(solid, () => { said.value = `Hello, ${name.value}!` }, 'Greet').disabled(() => !name.value.trim()),
      button(line, () => { name.value = ''; said.value = 'Type a name.' }, 'Start over'),
      text(() => said.value, { width: 'grow', textAlign: 'center' }).role('status'),
    ])
  }
}

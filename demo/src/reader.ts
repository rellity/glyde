import { button, column, each, heading, input, row, Scene, signal, text } from 'glyde'
import { Sandbox } from './sandbox'
import { control, field, muted, panel, primary, title } from './theme'

const paragraphs = [
  'Press Ctrl+F and search for harbor. Every glyph here is drawn by the GPU, yet the browser finds it, because a transparent copy of the same words sits exactly on top.',
  'AVATAR, Wave and Type stress kerning; office and affine stress ligatures. The harbor light swept across the water twice before anyone noticed that a boat had slipped its mooring.',
  'Mabuhay! Ang mga bangka sa pantalan ay handa nang umalis. Dvořák and Ångström check accents, while 🚢 ⚓ check emoji. 港の灯 follows for a font fallback.',
  'Mixed direction: the sign read مرحبا بكم في الميناء in blue paint, before the English text carried on toward the harbor wall.',
]

export class Reader extends Scene {
  background = '#e9ecf4' as const
  notes = signal([{ id: 1, name: 'Check the mooring' }, { id: 2, name: 'Buy ferry tickets' }])
  draft = signal('')
  private nextId = 3

  addNote() {
    if (!this.draft.value.trim()) return
    this.notes.value = [...this.notes.value, { id: this.nextId++, name: this.draft.value.trim() }]
    this.draft.value = ''
  }
  removeNote(id: number) { this.notes.value = this.notes.value.filter((n) => n.id !== id) }

  ui() { return Page(this) }
}

const Page = (scene: Reader) =>
  column({ width: 'grow', height: 'grow', padding: 16, gap: 16, align: 'center' }, [
    row([panel, { width: 'grow', maxWidth: 720, align: 'center', justify: 'between' }], [
      heading(1, 'Reader', title),
      button(control, () => scene.game!.go(Sandbox), 'Back to the sandbox'),
    ]),
    column({
      width: 'grow', maxWidth: 720, height: 'grow', scroll: true, padding: 24, gap: 14, radius: 14, fill: '#fff', color: '#1b2430',
      shadow: { y: 4, blur: 18, color: '#1b243026' }, size: 17, lineHeight: 1.6,
    }, [
      Notes(scene),
      Array.from({ length: 12 }, (_, i) => [
        heading(2, `Section ${i + 1}: Harbor notes`, { size: 24, weight: 700, lineHeight: 1.3 }),
        paragraphs.map((p) => text(p).selectable()),
      ]),
    ]),
  ])

const Notes = (scene: Reader) =>
  column([panel, { width: 'grow', gap: 8, size: 15 }], [
    text(() => `${scene.notes.value.length} notes`, muted),
    each(() => scene.notes.value, (n) => n.id, (note) =>
      row({ width: 'grow', align: 'center', justify: 'between', gap: 8 }, [
        text(() => note.value.name),
        button(control, () => scene.removeNote(note.value.id), 'Remove').label(`Remove ${note.value.name}`),
      ])),
    row({ width: 'grow', gap: 8 }, [
      input(scene.draft, field).placeholder('New note').label('New note'),
      button(primary, () => scene.addNote(), 'Add').disabled(() => !scene.draft.value.trim()),
    ]),
  ])

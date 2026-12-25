// The sound of the software mixer and of the browser, for tests/sound.mjs.
import { Channel, crush, echo, muffle, record, room, Scene, synth, thin, type Effect, type Window } from 'glyde'
import { Mixer } from '../../../packages/glyde/src/sound/mixer'
import { readVorbis } from '../../../packages/glyde/src/sound/vorbis'
import { channelNodes, decodeSound } from '../../../packages/glyde/src/web/audio'
import ogg from './tone.ogg'

const RATE = 44_100
/** A short noisy tone, and then what an effect makes out of the silence. */
const tone = synth(0.4, (t) => (Math.sin(t * 2400) * 0.3 + Math.sin(t * 700 * 6.283) * 0.2 + (Math.sin(t * 91_234.7) * 43_758.5 % 1) * 0.1) * Math.min(1, t * 50, (0.4 - t) * 50))

async function both(effects: Effect[]): Promise<[Float32Array, Float32Array]> {
  await tone.load()
  const channel = new Channel({ volume: 0.7, effects }), frames = RATE * 1.5
  const mixer = new Mixer(RATE), soft = new Float32Array(frames * 2)
  mixer.play(tone, { volume: 1, rate: 1, pan: 0, loop: false, through: channel })
  for (let i = 0; i < soft.length; i += 882) mixer.mix(soft.subarray(i, i + 882))
  const context = new OfflineAudioContext(2, frames, RATE), source = context.createBufferSource()
  source.buffer = context.createBuffer(1, tone.channels![0].length, RATE)
  source.buffer.copyToChannel(tone.channels![0] as Float32Array<ArrayBuffer>, 0)
  source.connect(channelNodes(context, channel, context.destination))
  source.start()
  const made = await context.startRendering(), hard = new Float32Array(frames * 2)
  for (const s of [0, 1]) made.getChannelData(s).forEach((v, i) => { hard[i * 2 + s] = v })
  return [soft, hard]
}
const size = (a: Float32Array) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length)
/** How far they are apart, compared with how loud they are. */
async function apart(...effects: Effect[]) { return compare(...await both(effects)) }
/** Only how loud it is in each hundredth of a second. */
async function shape(...effects: Effect[]) {
  const [a, b] = (await both(effects)).map((all) => Float32Array.from({ length: all.length / 882 }, (_, i) => size(all.subarray(i * 882, i * 882 + 882))))
  return compare(a, b)
}
function compare(a: Float32Array, b: Float32Array) {
  return { off: size(a.map((v, i) => v - b[i])) / size(b), loud: size(b) }
}

Object.assign(globalThis, {
  effects: async () => ({
    nothing: await apart(), muffle: await apart(muffle(900)), thin: await apart(thin(800)), echo: await apart(echo({ seconds: 0.41, again: 0, mix: 0.6 })),
    // Chrome takes one block of 128 samples longer for each time around.
    'echo again and again': await shape(echo({ seconds: 0.21, again: 0.5, mix: 0.6 })),
    room: await apart(room({ seconds: 0.8, mix: 0.4 })), crush: await apart(crush(4)), together: await shape(thin(300), crush(6), echo(), room({ seconds: 0.5 })),
  }),
  oggs: async () => {
    const bytes = await (await fetch(ogg)).arrayBuffer(), mine = await readVorbis(new Uint8Array(bytes)), theirs = await decodeSound(bytes)
    // Chrome leaves out up to a block at the end.
    const [a, b] = [mine.channels[0], theirs.channels[0]]
    let off = Infinity, late = 0
    for (let d = -1200; d <= 1200; d += 1) {
      let worst = 0
      for (let i = 1200; i < 30_000 && worst < off; i++) worst = Math.max(worst, Math.abs(a[i + d] - b[i]))
      if (worst < off) { off = worst; late = d }
    }
    return { off, late, more: a.length - b.length }
  },
  synth, muffle, take: record,
})
export default class implements Window { main(game: import('glyde').Game) { game.go(Scene) } }

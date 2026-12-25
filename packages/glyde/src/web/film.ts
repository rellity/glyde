import type { Film } from '../platform'
import { decodeSound } from './audio'

/** The browser plays the pictures. The sound is ours, so that it can go through channels. */
export async function browserFilm(url: string, file: Blob): Promise<Film> {
  const el = document.createElement('video')
  const src = URL.createObjectURL(file)
  Object.assign(el, { muted: true, playsInline: true, preload: 'auto', src })
  const [, sound] = await Promise.all([
    new Promise<void>((done, failed) => {
      el.onloadeddata = () => done()
      el.onerror = () => { URL.revokeObjectURL(src); failed(new Error(`This browser cannot play ${url}. MP4 files with H.264 and AAC play everywhere.`)) }
    }),
    // Without a sound track this fails.
    file.arrayBuffer().then(decodeSound).catch(() => null),
  ])
  let film: Film
  let fresh = false, stop: ReturnType<typeof setTimeout> | undefined
  const watch = () => { fresh = true; el.requestVideoFrameCallback?.(watch) }
  el.requestVideoFrameCallback?.(watch)
  el.addEventListener('seeked', () => { fresh = true; film.late?.() })
  return (film = {
    width: el.videoWidth, height: el.videoHeight, seconds: el.duration, sound, source: el,
    show(time, on) {
      clearTimeout(stop)
      const off = time - el.currentTime
      if (on) {
        if (el.paused && !el.ended) void el.play().catch(() => {})
        // Nobody asks any more: the game stands still, or its page is hidden.
        stop = setTimeout(() => el.pause(), 300)
      } else el.pause()
      // A little too slow or too fast cannot be seen. Jumping can.
      if (!on || Math.abs(off) > 0.25) { if (Math.abs(off) > 0.02 && !el.seeking) el.currentTime = time }
      else el.playbackRate = Math.abs(off) > 0.03 ? 1 + off * 0.8 : 1
      const was = fresh || !el.requestVideoFrameCallback
      fresh = false
      return was
    },
  })
}

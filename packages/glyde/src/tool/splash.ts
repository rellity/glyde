import { inkOn, PLAYED, SIZE, TIME, WORD } from '../splash'

const half = SIZE.mark / 2
const s = (seconds: number) => `${+seconds.toFixed(3)}s`
const em = (parts: number) => `${+parts.toFixed(3)}em`

/** The interface of a scene, until the scene itself is there. */
export function scenePage(ground: `#${string}`, html: string): { style: string; body: string } {
  return {
    style: `<style id="glyde-splash-style">
html { background: ${ground}; }
#glyde-splash { position: fixed; inset: 0; z-index: 9; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); overflow: hidden; background: ${ground}; color: #000;
  font: 400 16px/1.5 system-ui, sans-serif; user-select: none; cursor: default; }
#glyde-splash * { box-sizing: border-box; }
</style>`,
    body: `<div id="glyde-splash" data-web aria-hidden="true">${html}</div>`,
  }
}

/**
 * The splash as HTML. The styles describe its end, and the animations where it
 * comes from, so without motion the finished logo is there at once. Nearly all
 * of it is transforms: those stay smooth while the scripts load. With much to
 * load, the square then pulses, to show that something still happens.
 */
export function splashPage(ground: `#${string}`): { style: string; body: string } {
  const roll = `${s(TIME.roll)} cubic-bezier(.65,0,.35,1) ${s(TIME.still)} backwards`
  return {
    style: `<style id="glyde-splash-style">
html { background: ${ground}; }
#glyde-splash { position: fixed; inset: 0; z-index: 9; display: grid; place-items: center; overflow: hidden; background: ${ground}; color: ${inkOn(ground)};
  font: ${SIZE.weight} min(${SIZE.font}px, 15vw)/1.4 system-ui, sans-serif; letter-spacing: ${em(SIZE.spacing)}; user-select: none; cursor: default; transition: opacity ${s(TIME.fade)}; }
#glyde-splash div { display: flex; align-items: baseline; animation: glyde-go ${roll}; }
#glyde-splash i { position: relative; z-index: 1; width: ${em(SIZE.mark)}; height: ${em(SIZE.mark)}; border-radius: ${SIZE.corner * 100}%; background: currentColor; box-shadow: 0 0 0 ${em(SIZE.ring)} ${ground};
  animation: glyde-roll ${roll}, glyde-square ${s(TIME.square.for)} ease-in-out ${s(TIME.square.from)} backwards, glyde-wait 1s ease-in-out ${s(PLAYED + 1.2)} infinite alternate; }
#glyde-splash b { position: absolute; left: ${50 - SIZE.dot * 50}%; top: ${50 - SIZE.dotAt * 100 - SIZE.dot * 50}%; width: ${SIZE.dot * 100}%; height: ${SIZE.dot * 100}%; border-radius: 50%; background: ${ground}; opacity: 0; animation: glyde-dot ${roll}; }
#glyde-splash span { overflow: hidden; margin-left: ${em(-half)}; }
#glyde-splash em { display: block; font-style: normal; padding-left: ${em(half + SIZE.gap)}; animation: glyde-word ${roll}; }
@keyframes glyde-go { from { transform: translateX(calc(50% - ${em(half)})); } }
@keyframes glyde-roll { from { transform: rotate(360deg); } }
@keyframes glyde-square { from { border-radius: 50%; } }
@keyframes glyde-word { from { transform: translateX(-100%); } }
@keyframes glyde-dot { 0%, 100% { opacity: 0; } 15%, 60% { opacity: 1; } }
@keyframes glyde-wait { to { opacity: .45; } }
@media (prefers-reduced-motion: reduce) { #glyde-splash * { animation: none !important; } }
</style>`,
    body: `<div id="glyde-splash" aria-hidden="true"><div><i><b></b></i><span><em>${WORD}</em></span></div></div>`,
  }
}

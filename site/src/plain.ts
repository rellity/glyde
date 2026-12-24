// For browsers that cannot run the site: the same pages, as an ordinary document.

import { pages } from './pages'

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const prose = (s: string) => escape(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*([^*]+)\*/g, '<b>$1</b>')
const pre = (s: string) => `<pre>${escape(s)}</pre>`

export function plainPages(): void {
  document.body.innerHTML = `<style>
body{font:17px/1.6 system-ui,sans-serif;max-width:700px;margin:auto;padding:24px 18px 60px;color:#15171c;background:#fff}
h1{font-size:34px;line-height:1.15;margin-top:64px}pre{background:#f3f4f8;padding:14px;border-radius:10px;overflow:auto;font-size:14px}
code{color:#1f38e0}a{color:#1f38e0}aside{background:#2340ff;color:#fff;padding:12px 16px;border-radius:10px}</style>
<aside>This browser has no WebGPU, so the live demos cannot run. Here is everything as plain text.</aside>
<nav><ul>${pages.map((p) => `<li><a href="#${p.id}">${escape(p.title)}</a></li>`).join('')}</ul></nav>
${pages.map((p) => `<section id="${p.id}"><h1>${escape(p.headline ?? p.title)}</h1><p>${prose(p.lead)}</p>${p.body.map((b) =>
    typeof b === 'string' ? `<p>${prose(b)}</p>` : 'h' in b ? `<h2>${escape(b.h)}</h2>` : 'code' in b ? pre(b.code)
      : 'links' in b ? `<ul>${b.links.map(([t, href, a]) => `<li><a href="${escape(href)}">${escape(t)}</a>: ${escape(a)}</li>`).join('')}</ul>`
      : `<dl>${b.list.map(([n, a]) => `<dt><code>${escape(n)}</code></dt><dd>${prose(a)}</dd>`).join('')}</dl>`).join('')}
${p.source.map(pre).join('')}</section>`).join('')}`
  document.getElementById(location.hash.slice(1))?.scrollIntoView()
}

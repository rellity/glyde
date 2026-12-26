import { spawn } from 'node:child_process'

/** Starts `glyde web` on a free port. Resolves to its address and a way to stop it. */
export function serve(folder, env = {}) {
  const child = spawn('bun', ['packages/glyde/src/tool/cli.ts', 'web', folder, '--port', '0'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env } })
  return new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => { const url = String(d).match(/http:\S+/); if (url) resolve({ url: url[0], close: () => child.kill() }) })
    child.on('exit', (code) => reject(new Error(`The server stopped with code ${code}`)))
  })
}

import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { background, files, Scene } from 'glyde'
import { endScene } from '../packages/glyde/src/scene'

const half = background((n: number) => { if (n < 0) throw new RangeError('too small'); return { half: n / 2, list: new Float32Array([n]) } })

describe('files', () => {
  afterEach(async () => { for (const f of await files.list()) await files.remove(f.name) })
  test('text, bytes and everything else', async () => {
    await files.write('g/a.txt', 'Grüße')
    await files.write('g/b', new Uint8Array([0, 255, 7]))
    await files.write('g/slots/1.json', { level: 3, names: ['x'] })
    expect(await files.text('g/a.txt')).toBe('Grüße')
    expect([...(await files.bytes('g/b'))!]).toEqual([0, 255, 7])
    expect(await files.json<{ level: number }>('g/slots/1.json')).toEqual({ level: 3, names: ['x'] } as any)
    expect((await files.list('g')).map((f) => [f.name, f.size])).toEqual([['g/a.txt', 7], ['g/b', 3], ['g/slots/1.json', 25]])
    expect((await files.list('g/slots')).length).toBe(1)
    await files.remove('g/b')
    await files.remove('g/b')
    expect(await files.bytes('g/b')).toBeNull()
  })
  test('what is written last wins, without waiting', async () => {
    const all = [1, 2, 3].map((n) => files.write('g/n', n))
    expect(await files.json<number>('g/n')).toBe(3)
    await Promise.all(all)
  })
  test('names that could leave the folder, or that Windows cannot have', async () => {
    for (const bad of ['../x', '/x', 'a//b', 'a/', 'a.b.c', 'a\\b', 'g/con', 'NUL.txt', '']) await expect(files.write(bad, '')).rejects.toThrow()
    await expect(files.write('g/f', undefined)).rejects.toThrow('JSON cannot hold undefined')
    await files.write('g/console', 1)
  })
  test('on a disk', async () => {
    const at = mkdtempSync(join(tmpdir(), 'glyde-files-'))
    // Where it writes is decided when it is loaded.
    const code = `const { nativeFiles: f } = await import(${JSON.stringify(join(import.meta.dir, '../packages/glyde/src/native/files.ts'))})
      const out = [await f.list(), await f.read('g/x/1.bin')]
      await f.write('g/x/1.bin', new Uint8Array([1, 2])); await f.write('g/x/1.bin', new Uint8Array([3])); await f.write('g/y', new Uint8Array(4))
      out.push([...await f.read('g/x/1.bin')], (await f.list()).map((i) => [i.name, i.size, Date.now() - i.changed < 60000]).sort())
      await f.remove('g/x/1.bin'); await f.remove('g/none'); out.push((await f.list()).length)
      console.log(JSON.stringify(out))`
    const { stdout, stderr } = Bun.spawnSync([process.execPath, '-e', code], { env: { ...process.env, APPDATA: at, XDG_DATA_HOME: at } })
    expect(String(stderr)).toBe('')
    expect(JSON.parse(String(stdout))).toEqual([[], null, [3], [['g/x/1.bin', 1, true], ['g/y', 4, true]], 1])
    expect(readdirSync(join(at, 'glyde/files/g/x'))).toEqual([])
    rmSync(at, { recursive: true })
  })
})

test('background work without other threads happens anyway', async () => {
  expect(await half(5)).toEqual({ half: 2.5, list: new Float32Array([5]) })
  await expect(half(-1)).rejects.toThrow('too small')
})
test('a scene tells when it is over', () => {
  const s = new Scene(), { untilExit } = s
  expect(untilExit.aborted).toBe(false)
  endScene(s)
  expect(untilExit.aborted).toBe(true)
  // The same scene can be shown again.
  expect(s.untilExit.aborted).toBe(false)
})

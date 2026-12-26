// Makes the add-on: `bun packages/glyde/src/native/cpp/build.ts [win32-x64] [linux-x64] …`, on Linux. It is a file that is kept in the
// repository, so nobody who makes a game needs a compiler. The first time takes minutes, because all of SDL is built.
// Needs git, cmake, ninja, g++ with the headers of FreeType and HarfBuzz, and mingw-w64 for Windows.

import { $ } from 'bun'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** With the versions that are inside. */
const SDL = { SDL: 'release-3.4.22', SDL_ttf: 'release-3.2.2', SDL_mixer: 'release-3.2.6' }
const HEADERS = '1.9.0'
export const SOURCES = ['js.h', 'media.h', 'system.cpp', 'build.ts']

/** Part of the add-on, so that a test sees when somebody changes the code and forgets to build it. */
export async function sourceMark(): Promise<string> {
  const hash = new Bun.CryptoHasher('sha256')
  for (const name of SOURCES) hash.update((await Bun.file(join(import.meta.dir, name)).text()).replaceAll('\r\n', '\n'))
  return `glyde-source-${hash.digest('hex').slice(0, 16)}`
}

const TARGETS: Record<string, { compiler: string; cmake: string[]; link: string[] }> = {
  'win32-x64': {
    compiler: 'x86_64-w64-mingw32-g++-posix',
    cmake: ['-DCMAKE_SYSTEM_NAME=Windows', '-DCMAKE_SYSTEM_PROCESSOR=x86_64', '-DCMAKE_C_COMPILER=x86_64-w64-mingw32-gcc-posix', '-DCMAKE_CXX_COMPILER=x86_64-w64-mingw32-g++-posix',
      '-DCMAKE_RC_COMPILER=x86_64-w64-mingw32-windres', '-DCMAKE_FIND_ROOT_PATH_MODE_LIBRARY=ONLY', '-DCMAKE_FIND_ROOT_PATH_MODE_INCLUDE=ONLY'],
    // All of C++ comes along as well: a player has none of it.
    link: ['-static', ...['winmm', 'imm32', 'ole32', 'oleaut32', 'version', 'uuid', 'advapi32', 'setupapi', 'shell32', 'gdi32', 'user32', 'dinput8', 'mfuuid', 'shlwapi', 'usp10', 'rpcrt4'].map((l) => `-l${l}`)],
  },
  // With FreeType of the system: the one of SDL_ttf reads no PNG, which is what the emoji of Linux are made of. Those of Windows are not.
  'linux-x64': {
    compiler: 'g++', cmake: ['-DSDL_WAYLAND=OFF', '-DSDL_X11_XTEST=OFF', '-DSDLTTF_VENDORED=OFF', '-DSDLTTF_PLUTOSVG=OFF'],
    link: ['-Wl,--exclude-libs,ALL', '-static-libstdc++', '-static-libgcc', '-lfreetype', '-lharfbuzz', '-ldl', '-lm', '-lpthread'],
  },
}
const OPTIONS: Record<keyof typeof SDL, string[]> = {
  SDL: ['-DSDL_SHARED=OFF', '-DSDL_STATIC=ON', '-DSDL_TEST_LIBRARY=OFF', '-DSDL_TESTS=OFF', '-DSDL_EXAMPLES=OFF', '-DSDL_RENDER=OFF', '-DSDL_CAMERA=OFF'],
  SDL_ttf: ['-DSDLTTF_VENDORED=ON', '-DSDLTTF_SAMPLES=OFF'],
  // MP3 and FLAC by what it has itself. WAV and OGG have readers in TypeScript.
  SDL_mixer: ['-DSDLMIXER_VENDORED=ON', '-DSDLMIXER_DEPS_SHARED=OFF', '-DSDLMIXER_TESTS=OFF', '-DSDLMIXER_EXAMPLES=OFF', '-DSDLMIXER_OPUS=OFF', '-DSDLMIXER_VORBIS_STB=OFF', '-DSDLMIXER_VORBIS_VORBISFILE=OFF',
    '-DSDLMIXER_VORBIS_TREMOR=OFF', '-DSDLMIXER_MOD=OFF', '-DSDLMIXER_MIDI=OFF', '-DSDLMIXER_GME=OFF', '-DSDLMIXER_WAVPACK=OFF', '-DSDLMIXER_MP3_MPG123=OFF', '-DSDLMIXER_FLAC_LIBFLAC=OFF'],
}

async function make(target: string): Promise<void> {
  const { compiler, cmake, link } = TARGETS[target] ?? (() => { throw new Error(`There is no target ${target}. There are ${Object.keys(TARGETS).join(', ')}`) })()
  const work = process.env.GLYDE_CPP ?? join(import.meta.dir, '../../../../../node_modules/.cache/glyde-cpp'), out = join(work, target)
  const headers = join(work, 'node-api', 'package/include')
  if (!existsSync(headers)) {
    const tarball = await (await fetch(`https://registry.npmjs.org/node-api-headers/-/node-api-headers-${HEADERS}.tgz`)).bytes()
    await $`mkdir -p ${join(work, 'node-api')} && tar xz -C ${join(work, 'node-api')} < ${tarball}`.quiet()
  }
  for (const [name, version] of Object.entries(SDL) as [keyof typeof SDL, string][]) {
    const source = join(work, `${name}-${version}`), built = join(work, `${target}-${name}`)
    if (!existsSync(source)) await $`git -c advice.detachedHead=false clone -q --depth 1 --branch ${version} ${`https://github.com/libsdl-org/${name}.git`} ${source}`
    if (name === 'SDL_ttf') await $`git -C ${source} submodule update -q --init --depth 1`
    if (existsSync(join(built, 'done'))) continue
    const small = '-ffunction-sections -fdata-sections -fvisibility=hidden'
    await $`cmake -S ${source} -B ${built} -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DCMAKE_POSITION_INDEPENDENT_CODE=ON -DCMAKE_INSTALL_PREFIX=${out} -DCMAKE_PREFIX_PATH=${out} -DCMAKE_FIND_ROOT_PATH=${out} ${`-DCMAKE_C_FLAGS=${small}`} ${`-DCMAKE_CXX_FLAGS=${small}`} ${OPTIONS[name]} ${cmake}`.quiet()
    await $`ninja -C ${built} install && touch ${join(built, 'done')}`.quiet()
    console.log(`${target}: ${name} ${version}`)
  }
  const file = join(import.meta.dir, `../system.${target}.node`), libraries = [out, join(work, `${target}-SDL_ttf/external`)].filter(existsSync).flatMap((from) => [...new Bun.Glob('**/*.a').scanSync({ cwd: from, absolute: true })])
  await $`${compiler} -shared -fPIC -std=c++20 -O2 -Wall -Wextra -Werror -fvisibility=hidden -ffunction-sections -fdata-sections ${`-DSOURCE="${await sourceMark()}"`} -I${headers} -I${join(out, 'include')} ${join(import.meta.dir, 'system.cpp')} -o ${file} -s -Wl,--gc-sections -Wl,--start-group ${libraries} -Wl,--end-group ${link}`
  console.log(`${target}: ${(Bun.file(file).size / 1e6).toFixed(1)} MB`)
}

if (import.meta.main) for (const target of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(TARGETS)) await make(target)

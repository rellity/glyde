// Makes the add-on: `bun packages/glyde/src/native/cpp/build.ts [win32-x64] [linux-x64] [android-arm64] [android-x64]`, on Linux. It is a file that is kept in the
// repository, so nobody who makes a game needs a compiler. The first time takes minutes, because all of SDL is built.
// Needs git, cmake, ninja, g++ with the headers of FreeType and HarfBuzz, and mingw-w64 for Windows. For Android it needs clang, a JDK, the
// Android SDK, and the NDK in ANDROID_NDK_HOME. There the result is a library with Hermes in it, which runs the game in the place of Bun.

import { $ } from 'bun'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/** With the versions that are inside. */
const SDL = { SDL: 'release-3.4.22', SDL_ttf: 'release-3.2.2', SDL_mixer: 'release-3.2.6' }
const HEADERS = '1.9.0'
/** The JavaScript engine for Android. It has no version with a number that has Node-API. */
const HERMES = 'a910fe2890960c113f65289d05d0cdb19c1b47ba'
/** Android draws its emoji from pictures in PNG, and FreeType needs this to read them. */
const PNG = 'v1.6.59'
export const SOURCES = ['js.h', 'media.h', 'phone.h', 'host.cpp', 'system.cpp', 'build.ts']

/** Part of the add-on, so that a test sees when somebody changes the code and forgets to build it. */
export async function sourceMark(): Promise<string> {
  const hash = new Bun.CryptoHasher('sha256')
  for (const name of SOURCES) hash.update((await Bun.file(join(import.meta.dir, name)).text()).replaceAll('\r\n', '\n'))
  return `glyde-source-${hash.digest('hex').slice(0, 16)}`
}

const NDK = process.env.ANDROID_NDK_HOME ?? '', OLDEST = 30
const android = (abi: string, name: string) => ({
  abi, compiler: `${NDK}/toolchains/llvm/prebuilt/linux-x86_64/bin/${name}-linux-android${OLDEST}-clang++`,
  cmake: [`-DCMAKE_TOOLCHAIN_FILE=${NDK}/build/cmake/android.toolchain.cmake`, `-DANDROID_ABI=${abi}`, `-DANDROID_PLATFORM=android-${OLDEST}`, '-DCMAKE_FIND_ROOT_PATH_MODE_PACKAGE=BOTH', '-DSDL_ANDROID_JAR=OFF', '-DSDL_HIDAPI=ON'],
  // Java looks for one function of SDL, and nobody else does.
  link: ['-static-libstdc++', '-Wl,-soname,libglyde.so', '-Wl,-u,JNI_OnLoad', '-Wl,-z,max-page-size=16384', '-Wl,--no-undefined', ...['z', 'log', 'android', 'EGL', 'GLESv2', 'GLESv1_CM', 'OpenSLES', 'dl', 'm'].map((l) => `-l${l}`)],
})
const TARGETS: Record<string, { compiler: string; cmake: string[]; link: string[]; abi?: string }> = {
  'android-arm64': android('arm64-v8a', 'aarch64'),
  'android-x64': android('x86_64', 'x86_64'),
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
/** Reading OGG in JavaScript takes too long without Bun, so there it is done here. */
const PHONE: Partial<Record<string, string[]>> = {
  SDL_ttf: ['-DFT_DISABLE_PNG=OFF', '-DFT_REQUIRE_PNG=ON', '-DFT_DISABLE_ZLIB=OFF', '-DSDLTTF_PLUTOSVG=OFF'], SDL_mixer: ['-DSDLMIXER_VORBIS_STB=ON'],
}
const OPTIONS: Record<keyof typeof SDL, string[]> = {
  SDL: ['-DSDL_SHARED=OFF', '-DSDL_STATIC=ON', '-DSDL_TEST_LIBRARY=OFF', '-DSDL_TESTS=OFF', '-DSDL_EXAMPLES=OFF', '-DSDL_RENDER=OFF', '-DSDL_CAMERA=OFF'],
  SDL_ttf: ['-DSDLTTF_VENDORED=ON', '-DSDLTTF_SAMPLES=OFF'],
  // MP3 and FLAC by what it has itself. WAV and OGG have readers in TypeScript.
  SDL_mixer: ['-DSDLMIXER_VENDORED=ON', '-DSDLMIXER_DEPS_SHARED=OFF', '-DSDLMIXER_TESTS=OFF', '-DSDLMIXER_EXAMPLES=OFF', '-DSDLMIXER_OPUS=OFF', '-DSDLMIXER_VORBIS_STB=OFF', '-DSDLMIXER_VORBIS_VORBISFILE=OFF',
    '-DSDLMIXER_VORBIS_TREMOR=OFF', '-DSDLMIXER_MOD=OFF', '-DSDLMIXER_MIDI=OFF', '-DSDLMIXER_GME=OFF', '-DSDLMIXER_WAVPACK=OFF', '-DSDLMIXER_MP3_MPG123=OFF', '-DSDLMIXER_FLAC_LIBFLAC=OFF'],
}

/** A copy of one version. */
async function get(url: string, at: string, version: string): Promise<void> {
  if (existsSync(at)) return
  await $`git init -q ${at} && git -C ${at} fetch -q --depth 1 ${url} ${version} && git -C ${at} -c advice.detachedHead=false checkout -q FETCH_HEAD`
}
/** Gives its libraries, and what whoever uses its insides has to be compiled with. */
async function hermes(work: string, target: string, cmake: string[]): Promise<{ libraries: string[]; flags: string[] }> {
  const source = join(work, `hermes-${HERMES}`), tools = join(work, 'hermes-tools'), built = join(work, `${target}-hermes`)
  await get('https://github.com/facebook/hermes.git', source, HERMES)
  const options = ['-G', 'Ninja', '-DCMAKE_BUILD_TYPE=Release', '-DHERMES_ENABLE_TEST_SUITE=OFF']
  // A part of Hermes is JavaScript, which its own compiler has to translate first.
  if (!existsSync(join(tools, 'done'))) await $`cmake -S ${source} -B ${tools} ${options} -DCMAKE_C_COMPILER=clang -DCMAKE_CXX_COMPILER=clang++ && ninja -C ${tools} hermesc shermes && touch ${join(tools, 'done')}`.quiet()
  if (!existsSync(join(built, 'done'))) await $`cmake -S ${source} -B ${built} ${options} ${cmake} -DIMPORT_HOST_COMPILERS=${join(tools, 'ImportHostCompilers.cmake')} -DHERMES_UNICODE_LITE=ON -DHERMESVM_ALLOW_JIT=2 && ninja -C ${built} hermesvm_a hermesNapi && touch ${join(built, 'done')}`.quiet()
  // The same as its own files with Node-API have.
  const rules = await Bun.file(join(built, 'build.ninja')).text(), ours = rules.slice(rules.search(/^build API\/napi\/\S*hermes_napi\.cpp\.o:/m))
  const flags = [/^  DEFINES = (.*)$/m, /^  INCLUDES = (.*)$/m].flatMap((r) => r.exec(ours)![1].replaceAll('\\"', '"').split(' '))
  return { flags, libraries: [...new Bun.Glob('**/*.a').scanSync({ cwd: built, absolute: true })].filter((f) => !/lean/.test(f)) }
}
/** The half of SDL that is in Java, for `tool/android.ts`. */
async function java(source: string, work: string): Promise<void> {
  const sdk = process.env.ANDROID_HOME ?? '/opt/android-sdk', platform = readdirSync(join(sdk, 'platforms')).sort().at(-1)!, classes = join(work, 'sdl-classes')
  const files = [...new Bun.Glob('**/*.java').scanSync({ cwd: join(source, 'android-project/app/src/main/java'), absolute: true })]
  await $`mkdir -p ${classes} ${join(import.meta.dir, '../android')} && javac -nowarn --release 11 -cp ${join(sdk, 'platforms', platform, 'android.jar')} -d ${classes} ${files} && jar --create --no-manifest --date=2026-01-01T00:00:00Z --file ${join(import.meta.dir, '../android/sdl.jar')} -C ${classes} .`.quiet()
}

async function make(target: string): Promise<void> {
  if (target.startsWith('android') && !NDK) throw new Error('Android needs its NDK. Say in ANDROID_NDK_HOME where it is.')
  const { compiler, cmake, link, abi } = TARGETS[target] ?? (() => { throw new Error(`There is no target ${target}. There are ${Object.keys(TARGETS).join(', ')}`) })()
  const work = process.env.GLYDE_CPP ?? join(import.meta.dir, '../../../../../node_modules/.cache/glyde-cpp'), out = join(work, target)
  const headers = join(work, 'node-api', 'package/include')
  if (!existsSync(headers)) {
    const tarball = await (await fetch(`https://registry.npmjs.org/node-api-headers/-/node-api-headers-${HEADERS}.tgz`)).bytes()
    await $`mkdir -p ${join(work, 'node-api')} && tar xz -C ${join(work, 'node-api')} < ${tarball}`.quiet()
  }
  if (abi && !existsSync(join(work, `${target}-png`, 'done'))) {
    const source = join(work, `png-${PNG}`), built = join(work, `${target}-png`)
    await get('https://github.com/pnggroup/libpng.git', source, PNG)
    await $`cmake -S ${source} -B ${built} -G Ninja -DCMAKE_BUILD_TYPE=Release -DPNG_SHARED=OFF -DPNG_TESTS=OFF -DPNG_TOOLS=OFF -DCMAKE_INSTALL_PREFIX=${out} ${cmake} && ninja -C ${built} install && touch ${join(built, 'done')}`.quiet()
  }
  for (const [name, version] of Object.entries(SDL) as [keyof typeof SDL, string][]) {
    const source = join(work, `${name}-${version}`), built = join(work, `${target}-${name}`)
    if (!existsSync(source)) await $`git -c advice.detachedHead=false clone -q --depth 1 --branch ${version} ${`https://github.com/libsdl-org/${name}.git`} ${source}`
    if (name === 'SDL_ttf') await $`git -C ${source} submodule update -q --init --depth 1`
    if (existsSync(join(built, 'done'))) continue
    const small = '-ffunction-sections -fdata-sections -fvisibility=hidden'
    await $`cmake -S ${source} -B ${built} -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DCMAKE_POSITION_INDEPENDENT_CODE=ON -DCMAKE_INSTALL_PREFIX=${out} -DCMAKE_PREFIX_PATH=${out} -DCMAKE_FIND_ROOT_PATH=${out} ${`-DCMAKE_C_FLAGS=${small}`} ${`-DCMAKE_CXX_FLAGS=${small}`} ${OPTIONS[name]} ${cmake} ${abi ? PHONE[name] ?? [] : []}`.quiet()
    await $`ninja -C ${built} install && touch ${join(built, 'done')}`.quiet()
    console.log(`${target}: ${name} ${version}`)
  }
  const file = join(import.meta.dir, abi ? `../android/${abi}/libglyde.so` : `../system.${target}.node`), libraries = [out, join(work, `${target}-SDL_ttf/external`)].filter(existsSync).flatMap((from) => [...new Bun.Glob('**/*.a').scanSync({ cwd: from, absolute: true })])
  const flags = ['-std=c++20', '-O2', '-fPIC', '-fvisibility=hidden', '-ffunction-sections', '-fdata-sections', `-DSOURCE="${await sourceMark()}"`, `-I${headers}`, `-I${join(out, 'include')}`]
  const strict = ['-Wall', '-Wextra', '-Werror'], ours = [join(import.meta.dir, 'system.cpp')]
  if (abi) {
    const engine = await hermes(work, target, cmake), objects = join(work, `${target}-ours`)
    await $`mkdir -p ${objects} ${join(file, '..')}`
    await Promise.all([$`${compiler} ${flags} ${strict} -c ${ours[0]} -o ${join(objects, 'system.o')}`, $`${compiler} ${flags} -fno-rtti -DNDEBUG -Wno-invalid-offsetof ${engine.flags} -c ${join(import.meta.dir, 'host.cpp')} -o ${join(objects, 'host.o')}`])
    ours.splice(0, 1, join(objects, 'system.o'), join(objects, 'host.o'))
    libraries.push(...engine.libraries)
    await java(join(work, `SDL-${SDL.SDL}`), work)
  }
  await $`${compiler} -shared ${flags} ${strict} ${ours} -o ${file} -s -Wl,--gc-sections -Wl,--start-group ${libraries} -Wl,--end-group ${link}`
  console.log(`${target}: ${(Bun.file(file).size / 1e6).toFixed(1)} MB`)
}

if (import.meta.main) for (const target of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(TARGETS)) await make(target)

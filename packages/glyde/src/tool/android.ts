// Packs a game into an app for Android, with the tools of Google and nothing around them. They come with the Android SDK, and need Java.
// Inside is the web build, or with `android.native` the native one, which needs no browser.

import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { cp, mkdir, rename } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, delimiter, dirname, join, resolve } from 'node:path'
import { buildPage, buildProject, escape } from './build'
import type { Project } from './config'
import { inkOn, SIZE } from '../splash'

/** Android 8. Older ones have no icons in two layers. The game itself needs WebGPU, so Android 12 in practice. */
const OLDEST = 26
/** The native half: Android 11, whose Vulkan has what SDL needs. */
const OLDEST_NATIVE = 30
const NATIVE = join(import.meta.dir, '../native/android')

/** Where the SDK usually is. */
const PLACES = [
  process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(homedir(), 'Android/Sdk'), join(homedir(), 'Library/Android/sdk'),
  process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Android/Sdk'), '/opt/android-sdk', '/usr/lib/android-sdk',
]

/** The highest version in a folder of the SDK, without previews. */
function newest(folder: string): string | null {
  if (!existsSync(folder)) return null
  const parts = (s: string) => s.replace(/^android-/, '').split('.').map(Number)
  const all = readdirSync(folder).filter((n) => /^(android-)?[\d.]+$/.test(n))
    .sort((a, b) => { const [x, y] = [parts(a), parts(b)]; return (x[0] - y[0]) || ((x[1] ?? 0) - (y[1] ?? 0)) || ((x[2] ?? 0) - (y[2] ?? 0)) })
  return all.length ? join(folder, all[all.length - 1]) : null
}

function findTools(): { tools: string; platform: string } {
  const sdk = PLACES.find((p) => p && existsSync(join(p, 'build-tools')))
  const tools = sdk && newest(join(sdk, 'build-tools')), platform = sdk && newest(join(sdk, 'platforms'))
  if (!tools || !platform) {
    throw new Error(`An Android app needs the Android SDK, with its "build-tools" and a "platform". ${sdk ? `One of them is missing in ${sdk}.` : 'It is not on this computer, or ANDROID_HOME does not say where.'}
Android Studio brings it along: https://developer.android.com/studio`)
  }
  if (!Bun.which('javac') && !javaHome('javac')) throw new Error('An Android app needs a Java Development Kit (17 or later). `javac` is not on this computer, or JAVA_HOME does not say where.')
  return { tools, platform: join(platform, 'android.jar') }
}
const exe = process.platform === 'win32' ? '.exe' : ''
const javaHome = (name: string) => { const at = process.env.JAVA_HOME && join(process.env.JAVA_HOME, 'bin', name + exe); return at && existsSync(at) ? at : null }
const java = (name: string) => javaHome(name) ?? name

async function run(command: string[], cwd?: string): Promise<void> {
  const p = Bun.spawn(command, { cwd, stdout: 'pipe', stderr: 'pipe' })
  const [code, out, err] = await Promise.all([p.exited, new Response(p.stdout).text(), new Response(p.stderr).text()])
  if (code) throw new Error(`${basename(command[0])} failed:\n${(err + out).replace(/^Picked up JAVA_TOOL.*\n/gm, '').trim()}`)
}

const word = (s: string) => s.toLowerCase().replace(/[^a-z\d]+/g, '').replace(/^\d+/, '') || 'game'
/** 1.2.3 is 1002003: every version must have a higher number than the last one. */
const versionCode = (version: string) => Math.max(1, version.split('.').reduce((n, part) => n * 1000 + (parseInt(part, 10) || 0), 0))

/** The mark of the engine: a rounded square with a dot. Android cuts everything outside of the middle two thirds off. */
function mark(ground: string): string {
  const size = 40, at = (108 - size) / 2, r = size * SIZE.corner, dot = size * SIZE.dot / 2 / SIZE.mark
  const x = 54, y = 54 - size * SIZE.dotAt
  return `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  <path android:fillColor="${inkOn(ground as `#${string}`)}" android:pathData="M${at + r},${at}h${size - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${size - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${2 * r - size}a${r},${r} 0 0 1 ${-r},${-r}v${2 * r - size}a${r},${r} 0 0 1 ${r},${-r}z"/>
  <path android:fillColor="${ground}" android:pathData="M${x - dot},${y}a${dot},${dot} 0 1 0 ${2 * dot},0a${dot},${dot} 0 1 0 ${-2 * dot},0z"/>
</vector>`
}

/** `out` is the .apk file. */
export async function buildAndroid(project: Project, out: string, dev = false): Promise<{ report: string }> {
  const { tools, platform } = findTools()
  const { root, config: { title, icon, android = {}, ...config } } = project, { orientation: turn, internet, microphone, key, native = false } = android
  const oldest = native ? OLDEST_NATIVE : OLDEST
  const pack = existsSync(join(root, 'package.json')) ? await Bun.file(join(root, 'package.json')).json() : {}
  const version = config.version ?? (/^\d/.test(pack.version ?? '') ? pack.version as string : '1.0.0')
  const id = android.id ?? `game.glyde.${word(basename(root))}`
  if (!/^[a-z]\w*(\.[a-z]\w*)+$/i.test(id)) throw new Error(`"${id}" cannot be the name of an Android app. It looks like com.example.overland.`)

  const at = mkdtempSync(join(tmpdir(), 'glyde-android-'))
  const file = (name: string, text: string) => Bun.write(join(at, name), text)
  try {
    if (native && internet) console.warn('A native app cannot use `fetch` or play online yet. `android.native: false` can.')
    const { report } = await buildProject(project, native ? 'android' : 'web', dev, native ? join(at, 'assets') : join(at, 'assets/web'))
    // SDL and Hermes want to be named wherever they go.
    if (native) await cp(join(NATIVE, '../cpp/LICENSES.txt'), join(at, 'assets/licenses.txt'))
    // The app starts in the color of the page.
    const ground = (native ? await (await buildPage(project, dev)).html.text() : await Bun.file(join(at, 'assets/web/index.html')).text()).match(/html \{ background: (#[\da-f]{6})/i)?.[1] ?? '#000000'
    await file('AndroidManifest.xml', `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${id}" android:versionCode="${versionCode(version)}" android:versionName="${escape(version)}">
  <uses-feature android:name="android.hardware.touchscreen" android:required="false"/>
  <uses-feature android:name="android.hardware.gamepad" android:required="false"/>
${native ? '  <uses-feature android:name="android.hardware.vulkan.level" android:version="1" android:required="true"/>\n' : ''}  <uses-permission android:name="android.permission.VIBRATE"/>${internet ? '\n  <uses-permission android:name="android.permission.INTERNET"/>' : ''}${microphone ? '\n  <uses-permission android:name="android.permission.RECORD_AUDIO"/>\n  <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS"/>\n  <uses-feature android:name="android.hardware.microphone" android:required="false"/>' : ''}
  <application android:label="${escape(title)}" android:icon="@drawable/icon" android:theme="@style/Game" android:appCategory="game" android:allowBackup="true"${dev ? ' android:debuggable="true"' : ''} android:hasCode="true"${native ? ' android:extractNativeLibs="true"' : ''}>
    <activity android:name="glyde.${native ? 'Native' : 'Game'}" android:exported="true" android:launchMode="singleTask"
      android:screenOrientation="${turn === 'landscape' ? 'sensorLandscape' : turn === 'portrait' ? 'sensorPortrait' : 'fullUser'}"
      android:configChanges="orientation|screenSize|smallestScreenSize|screenLayout|keyboard|keyboardHidden|navigation|uiMode|density|fontScale|layoutDirection|locale">
      <intent-filter>
        <action android:name="android.intent.action.MAIN"/>
        <category android:name="android.intent.category.LAUNCHER"/>
      </intent-filter>
    </activity>
  </application>
</manifest>`)
    // What is there before the page. Newer systems also show the icon on it.
    const style = (more = '') => `<resources><style name="Game" parent="@android:style/Theme.Material.NoActionBar.Fullscreen">
  <item name="android:windowBackground">@color/ground</item>${more}
</style></resources>`
    await file('res/values/colors.xml', `<resources><color name="ground">${ground}</color></resources>`)
    await file('res/values/styles.xml', style())
    await file('res/values-v31/styles.xml', style('\n  <item name="android:windowSplashScreenBackground">@color/ground</item>'))
    if (icon) await cp(icon, join(at, 'res/drawable-nodpi/icon_front.png'))
    else await file('res/drawable/icon_front.xml', mark(ground))
    await file('res/drawable/icon.xml', `<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/ground"/>
  <foreground>${icon ? '<inset android:drawable="@drawable/icon_front" android:inset="16.7%"/>' : '<inset android:drawable="@drawable/icon_front" android:inset="0%"/>'}</foreground>
</adaptive-icon>`)

    const jar = (name: string) => [java('java'), '-cp', join(tools, 'lib', name)]
    await mkdir(join(at, 'classes'))
    await mkdir(join(at, 'dex'))
    const sdl = join(NATIVE, 'sdl.jar')
    const code = (async () => {
      await run([java('javac'), '-nowarn', '--release', '11', '-cp', [platform, sdl].join(delimiter), '-d', join(at, 'classes'), join(import.meta.dir, `android/${native ? 'Native' : 'Game'}.java`)])
      const classes = readdirSync(join(at, 'classes/glyde')).map((n) => join(at, 'classes/glyde', n))
      await run([...jar('d8.jar'), 'com.android.tools.r8.D8', '--release', '--lib', platform, '--min-api', String(oldest), '--output', join(at, 'dex'), ...classes, ...(native ? [sdl] : [])])
    })()
    const things = (async () => {
      const aapt = join(tools, 'aapt2' + exe)
      await run([aapt, 'compile', '--dir', join(at, 'res'), '-o', join(at, 'res.zip')])
      const target = /android-(\d+)/.exec(platform)![1]
      await run([aapt, 'link', '-o', join(at, 'raw.apk'), '-I', platform, '--manifest', join(at, 'AndroidManifest.xml'), '-A', join(at, 'assets'),
        '--min-sdk-version', String(oldest), '--target-sdk-version', target, join(at, 'res.zip')])
    })()
    await Promise.all([code, things])
    await run([java('jar'), '--update', '--no-manifest', '--file', join(at, 'raw.apk'), '-C', join(at, 'dex'), 'classes.dex'])
    if (native) {
      // Those of an emulator only while developing: they are as large as those of a phone.
      for (const abi of dev ? ['arm64-v8a', 'x86_64'] : ['arm64-v8a']) await cp(join(NATIVE, abi, 'libglyde.so'), join(at, 'code/lib', abi, 'libglyde.so'))
      await run([java('jar'), '--update', '--no-manifest', '--file', join(at, 'raw.apk'), '-C', join(at, 'code'), 'lib'])
    }
    await run([join(tools, 'zipalign' + exe), '-f', '4', join(at, 'raw.apk'), join(at, 'even.apk')])
    const own = key ? { file: key, password: 'env:GLYDE_KEY_PASSWORD' } : { file: await testKey(), password: 'pass:android' }
    if (key && !process.env.GLYDE_KEY_PASSWORD) throw new Error('The password of the key has to be in GLYDE_KEY_PASSWORD')
    await run([...jar('apksigner.jar'), 'com.android.apksigner.ApkSignerTool', 'sign', '--ks', own.file, '--ks-pass', own.password, '--out', join(at, 'done.apk'), join(at, 'even.apk')])
    await mkdir(dirname(out), { recursive: true })
    // Another disk may be in between.
    await rename(join(at, 'done.apk'), out).catch(() => cp(join(at, 'done.apk'), out))
    const size = (Bun.file(out).size / 1024 / 1024).toFixed(1)
    return { report: `${report}\n  ${id} ${version}, ${size} MB${key ? '' : ', signed with a key for tests. Use `android.key` for an app that others install.'}` }
  } finally {
    rmSync(at, { recursive: true, force: true })
  }
}

/** Android only installs what is signed, and an update only with the same key. */
async function testKey(): Promise<string> {
  const path = join(homedir(), '.glyde/android-test.keystore')
  if (!existsSync(path)) {
    await mkdir(dirname(path), { recursive: true })
    await run([java('keytool'), '-genkeypair', '-keystore', path, '-storepass', 'android', '-keypass', 'android', '-alias', 'test', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=glyde test'])
  }
  return path
}

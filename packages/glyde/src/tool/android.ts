// Packs the web build of a game into an app for Android, with the tools of
// Google and nothing around them. They come with the Android SDK, and need Java.

import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { cp, mkdir, rename } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { build, escape, findProject, iconOf, field } from './build'
import { inkOn, SIZE } from '../splash'

export interface AndroidOptions {
  root: string
  /** The .apk file. */
  out: string
  dev?: boolean
  /** Name of the app for the system, such as `com.example.overland`. It must stay the same for updates. */
  id?: string
  /** A keystore of your own. Its password is in GLYDE_KEY_PASSWORD. */
  key?: string
}

/** Android 8. Older ones have no icons in two layers. The game itself needs WebGPU, so Android 12 in practice. */
const OLDEST = 26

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

export async function buildAndroid(options: AndroidOptions): Promise<{ report: string }> {
  const { tools, platform } = findTools()
  const root = findProject(options.root), out = resolve(options.out), { dev = false } = options
  const [title = basename(root), turn, icon, main] = await Promise.all([field(root, 'title'), field(root, 'orientation'), iconOf(root), Bun.file(join(root, 'src/main.ts')).text()])
  const internet = /\binternet\s*=\s*true/.test(main)
  const microphone = /\bmicrophone\s*=\s*true/.test(main)
  const pack = existsSync(join(root, 'package.json')) ? await Bun.file(join(root, 'package.json')).json() : {}
  const version = /^\d/.test(pack.version ?? '') ? pack.version as string : '1.0.0'
  const id = options.id ?? `game.glyde.${word(basename(root))}`
  if (!/^[a-z]\w*(\.[a-z]\w*)+$/i.test(id)) throw new Error(`"${id}" cannot be the name of an Android app. It looks like com.example.overland.`)

  const at = mkdtempSync(join(tmpdir(), 'glyde-android-'))
  const file = (name: string, text: string) => Bun.write(join(at, name), text)
  try {
    const { report } = await build({ root, target: 'web', out: join(at, 'assets/web'), dev })
    // The app starts in the color of the page.
    const ground = (await Bun.file(join(at, 'assets/web/index.html')).text()).match(/html \{ background: (#[\da-f]{6})/i)?.[1] ?? '#000000'
    await file('AndroidManifest.xml', `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="${id}" android:versionCode="${versionCode(version)}" android:versionName="${escape(version)}">
  <uses-feature android:name="android.hardware.touchscreen" android:required="false"/>
  <uses-feature android:name="android.hardware.gamepad" android:required="false"/>
  <uses-permission android:name="android.permission.VIBRATE"/>${internet ? '\n  <uses-permission android:name="android.permission.INTERNET"/>' : ''}${microphone ? '\n  <uses-permission android:name="android.permission.RECORD_AUDIO"/>\n  <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS"/>\n  <uses-feature android:name="android.hardware.microphone" android:required="false"/>' : ''}
  <application android:label="${escape(title)}" android:icon="@drawable/icon" android:theme="@style/Game" android:appCategory="game" android:allowBackup="true"${dev ? ' android:debuggable="true"' : ''} android:hasCode="true">
    <activity android:name="glyde.Game" android:exported="true" android:launchMode="singleTask"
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
    const code = (async () => {
      await run([java('javac'), '-nowarn', '--release', '11', '-cp', platform, '-d', join(at, 'classes'), join(import.meta.dir, 'android/Game.java')])
      const classes = readdirSync(join(at, 'classes/glyde')).map((n) => join(at, 'classes/glyde', n))
      await run([...jar('d8.jar'), 'com.android.tools.r8.D8', '--release', '--lib', platform, '--min-api', String(OLDEST), '--output', join(at, 'dex'), ...classes])
    })()
    const things = (async () => {
      const aapt = join(tools, 'aapt2' + exe)
      await run([aapt, 'compile', '--dir', join(at, 'res'), '-o', join(at, 'res.zip')])
      const target = /android-(\d+)/.exec(platform)![1]
      await run([aapt, 'link', '-o', join(at, 'raw.apk'), '-I', platform, '--manifest', join(at, 'AndroidManifest.xml'), '-A', join(at, 'assets'),
        '--min-sdk-version', String(OLDEST), '--target-sdk-version', target, join(at, 'res.zip')])
    })()
    await Promise.all([code, things])
    await run([java('jar'), '--update', '--no-manifest', '--file', join(at, 'raw.apk'), '-C', join(at, 'dex'), 'classes.dex'])
    await run([join(tools, 'zipalign' + exe), '-f', '4', join(at, 'raw.apk'), join(at, 'even.apk')])
    const own = options.key ? { file: resolve(options.key), password: 'env:GLYDE_KEY_PASSWORD' } : { file: await testKey(), password: 'pass:android' }
    if (options.key && !process.env.GLYDE_KEY_PASSWORD) throw new Error('The password of the key has to be in GLYDE_KEY_PASSWORD')
    await run([...jar('apksigner.jar'), 'com.android.apksigner.ApkSignerTool', 'sign', '--ks', own.file, '--ks-pass', own.password, '--out', join(at, 'done.apk'), join(at, 'even.apk')])
    await mkdir(dirname(out), { recursive: true })
    // Another disk may be in between.
    await rename(join(at, 'done.apk'), out).catch(() => cp(join(at, 'done.apk'), out))
    const size = (Bun.file(out).size / 1024 / 1024).toFixed(1)
    return { report: `${report}\n  ${id} ${version}, ${size} MB${options.key ? '' : ', signed with a key for tests. Use --key for an app that others install.'}` }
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

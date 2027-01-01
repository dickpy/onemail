// Small, reproducible SDK-only release build. Keep the signing key outside source control.
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, mkdtempSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve, delimiter } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import JSZip from 'jszip'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || 'E:/Android/Sdk'
const build = join(sdk, 'build-tools', process.env.ANDROID_BUILD_TOOLS || '35.0.0')
const platform = join(sdk, 'platforms/android-34/android.jar')
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' })
if (!existsSync(platform)) throw Error('Install Android SDK platform 34 and set ANDROID_HOME')
mkdirSync('out', { recursive: true })
const tmp = mkdtempSync('out/build-')
const tools = (name) => join(build, name + (process.platform === 'win32' ? '.exe' : ''))
const jars = []
const apk = new JSZip()
for (const [name, sha] of Object.entries({
  'android-mail': '12c4240aa3a4ccda37c49b4e6b880a797a21e03a4f8c7421a1b51e0db552b79c',
  'android-activation': '285713b2b549f382f26a57919ecddc4c83d9755737969fb7c006c905322bb253',
})) {
  const file = 'out/' + name + '.jar'
  const bytes = existsSync(file)
    ? readFileSync(file)
    : Buffer.from(
        await (
          await fetch(
            'https://repo.maven.apache.org/maven2/com/sun/mail/' + name + '/1.6.7/' + name + '-1.6.7.jar',
          )
        ).arrayBuffer(),
      )
  if (createHash('sha256').update(bytes).digest('hex') !== sha) throw Error('Unexpected artifact: ' + file)
  writeFileSync(file, bytes)
  jars.push(file)
  const jar = await JSZip.loadAsync(bytes)
  for (const entry of Object.values(jar.files)) {
    if (entry.dir || /\.class$|MANIFEST.MF|^META-INF\/maven/.test(entry.name)) continue
    const path = /LICENSE|NOTICE/.test(entry.name) ? entry.name + '-' + name : entry.name
    apk.file(path, await entry.async('nodebuffer'))
  }
}
run(tools('aapt2'), 'compile', '--dir', 'android/res', '-o', tmp + '/res.zip')
run(
  tools('aapt2'),
  'link',
  '-I',
  platform,
  '--manifest',
  'android/AndroidManifest.xml',
  '-o',
  tmp + '/base.apk',
  tmp + '/res.zip',
)
function addAssets(dir, prefix = 'assets/') {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (/^face\d+\.png$/.test(f.name)) continue
    if (f.isDirectory()) addAssets(join(dir, f.name), prefix + f.name + '/')
    else apk.file(prefix + f.name, readFileSync(join(dir, f.name)))
  }
}
addAssets('out/web')
apk.file('assets/links.json', readFileSync('src/links.json'))
mkdirSync(tmp + '/classes')
run(
  'javac',
  '-encoding',
  'UTF-8',
  '-source',
  '8',
  '-target',
  '8',
  '-bootclasspath',
  [platform, join(build, 'core-lambda-stubs.jar')].join(delimiter),
  '-cp',
  jars.join(delimiter),
  '-d',
  tmp + '/classes',
  ...readdirSync('android/src')
    .filter((s) => s.endsWith('.java'))
    .map((s) => 'android/src/' + s),
)
run('jar', 'cf', tmp + '/client.jar', '-C', tmp + '/classes', '.')
run(
  'java',
  '-cp',
  join(build, 'lib/d8.jar'),
  'com.android.tools.r8.D8',
  '--min-api',
  '26',
  '--lib',
  platform,
  '--output',
  tmp,
  tmp + '/client.jar',
  ...jars,
)
await apk.loadAsync(readFileSync(tmp + '/base.apk'))
apk.file('classes.dex', readFileSync(tmp + '/classes.dex'))
writeFileSync(tmp + '/unsigned.apk', await apk.generateAsync({ type: 'nodebuffer', compression: 'STORE' }))
run(tools('zipalign'), '-f', '4', tmp + '/unsigned.apk', tmp + '/aligned.apk')
const key = process.env.ONEMAIL_ANDROID_STORE
if (!key || !existsSync(key) || !process.env.ONEMAIL_ANDROID_PASSWORD)
  throw Error('Provide the Android release signing store and password')
const release = JSON.parse(readFileSync('src/release.json', 'utf8'))
const manifest = readFileSync('android/AndroidManifest.xml', 'utf8')
if (
  !manifest.includes('android:versionCode="' + release.code + '"') ||
  !manifest.includes('android:versionName="' + release.version + '"')
)
  throw Error('Release version mismatch')
const asset = 'onemail-android-' + release.version + '.apk'
const output = resolve('out', asset)
const signer = ['-jar', join(build, 'lib/apksigner.jar')]
run(
  'java',
  ...signer,
  'sign',
  '--ks',
  key,
  '--ks-pass',
  'env:ONEMAIL_ANDROID_PASSWORD',
  '--ks-key-alias',
  'onemail',
  '--out',
  output,
  tmp + '/aligned.apk',
)
run('java', ...signer, 'verify', '--verbose', output)
const bytes = readFileSync(output)
writeFileSync(
  'out/android-update.json',
  JSON.stringify(
    {
      ...release,
      package: 'chat.onemail.android',
      asset,
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    },
    null,
    2,
  ),
)
console.log(output)

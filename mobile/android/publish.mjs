// Upload a versioned APK before updating the stable manifest. Run only for a requested release.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('../out/', import.meta.url)))
const repo = 'dickpy/onemail'
const manifest = 'android-update.json'
const data = JSON.parse(readFileSync(manifest, 'utf8'))
const release = JSON.parse(readFileSync('../src/release.json', 'utf8'))
if (
  data.code !== release.code ||
  data.version !== release.version ||
  data.asset !== 'onemail-android-' + data.version + '.apk' ||
  data.package !== 'chat.onemail.android' ||
  !/^\d+\.\d+\.\d+$/.test(data.version)
)
  throw Error('Build the current version first')
const apk = readFileSync(data.asset)
if (apk.length !== data.size || createHash('sha256').update(apk).digest('hex') !== data.sha256)
  throw Error('APK mismatch')
if (!process.argv.includes('--publish')) {
  console.log('Validated locally', data.asset, data.code)
  process.exit(0)
}
const gh = (...args) => execFileSync('gh', [...args, '--repo', repo], { encoding: 'utf8' })
const tag = 'android-v' + data.version
const target = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const notes = [
  '## Android ' + release.version,
  release.notes,
  '适用于 Android 8.0 及以上。首次使用请添加真实邮箱。Alpha 测试版与正式版可并存，账号和草稿不会自动迁移。',
  '[手机端下载与使用说明](https://onemail.chat/mobile)',
  'SHA-256 `' + data.sha256 + '`',
].join('\n\n')
console.log(
  gh(
    'release',
    'create',
    tag,
    '--latest=false',
    '--target',
    target,
    '--title',
    'onemail Android ' + release.version,
    '--notes',
    notes,
    data.asset,
    manifest,
  ),
)

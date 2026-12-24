const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const release = path.join(root, 'release')
const names = [
  `onemail-Setup-${pkg.version}-x64.exe`,
  `onemail-Portable-${pkg.version}-x64.exe`,
  `onemail-Setup-${pkg.version}-x64.exe.blockmap`,
  'latest.yml'
]
const lines = []
for (const name of names) {
  const file = path.join(release, name)
  if (!fs.existsSync(file)) continue
  const hash = crypto.createHash('sha256')
  fs.createReadStream(file).on('data', chunk => hash.update(chunk)).on('end', () => {
    lines.push(`${hash.digest('hex')}  ${name}`)
    if (lines.length === names.filter(item => fs.existsSync(path.join(release, item))).length) {
      lines.sort()
      fs.writeFileSync(path.join(release, 'SHA256SUMS.txt'), `${lines.join('\n')}\n`)
      console.log(lines.join('\n'))
    }
  })
}

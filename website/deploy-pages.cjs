// Publish website/ to the gh-pages branch via GitHub Git Data API (no main/tags/releases changes).
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const root = __dirname
const repo = 'dickpy/onemail'
const domain = 'onemail.chat'
const branch = 'gh-pages'

function gh(args, input) {
  return execFileSync('gh', ['api', ...args], {
    encoding: 'utf8',
    input,
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120000,
  }).trim()
}

function listFiles(dir, prefix = '') {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['deploy-pages.cjs', '.git', 'onemail.mp4'].includes(entry.name)) continue
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (rel === 'assets') {
        const referenced = new Set()
        for (const html of fs.readdirSync(root).filter(n => /\.(html|css|js)$/.test(n))) {
          const text = fs.readFileSync(path.join(root, html), 'utf8')
          for (const m of text.matchAll(/assets\/[A-Za-z0-9_./-]+\.(?:webp|png|svg|jpg|woff2|mp4)/g)) {
            if (m[0] !== 'assets/onemail.mp4') referenced.add(m[0])
          }
        }
        for (const key of ['demo-mist','demo-pure','demo-stationery','demo-paper','demo-carbon','demo-forest','demo-iris','demo-sand','demo-codex','demo-claude','coast-light','enoden-light','liquid-light','orbit-light','today','hub','chat','agent','tab-0','tab-1','tab-2','found','market','tasks','detail','demo-box0','demo-box1','demo-box2','demo-box3','demo-box4']) {
          referenced.add(`assets/webp/${key}.webp`)
        }
        for (const name of ['coast','enoden','liquid','orbit']) referenced.add('assets/art-'+name+'.png')
        for (const name of ['sky','tabby','nightline']) referenced.add('assets/post-'+name+'.png')
        for (const name of ['great-vibes','cormorant-garamond']) referenced.add('assets/'+name+'-LICENSE.txt')
        referenced.add('assets/detail.png')
        for (const item of listFiles(full, rel)) {
          if (referenced.has(item.path)) out.push(item)
        }
      } else {
        out.push(...listFiles(full, rel))
      }
    } else out.push({ path: rel, full })
  }
  return out
}

const files = listFiles(root)
files.push({ path: '.nojekyll', content: '' })
files.push({ path: 'CNAME', content: domain + '\n' })
console.log(`Publishing ${files.length} files`)

let parentSha = null
let baseTreeSha = null
try {
  const ref = JSON.parse(gh([`repos/${repo}/git/ref/heads/${branch}`]))
  parentSha = ref.object.sha
  baseTreeSha = JSON.parse(gh([`repos/${repo}/git/commits/${parentSha}`])).tree.sha
} catch {}

const existingBlobs = new Map()
if (baseTreeSha) {
  const tree = JSON.parse(gh([`repos/${repo}/git/trees/${baseTreeSha}?recursive=1`]))
  for (const item of tree.tree || []) {
    if (item.type === 'blob') existingBlobs.set(item.path, item.sha)
  }
}

// Keep the Android feed across desktop-only website deployments.
const treeItems = []
if (!baseTreeSha) throw Error('Unable to read the current Pages tree')
if (process.argv.includes('--android')) {
  const mobile=path.resolve(root,'../mobile')
  execFileSync(process.execPath,[path.join(mobile,'android/publish.mjs')],{stdio:'inherit'})
  const file=path.join(mobile,'out/android-update.json')
  const release=JSON.parse(fs.readFileSync(file,'utf8'))
  if(!fs.readFileSync(path.join(root,'mobile.html'),'utf8').includes('/android/'+release.asset))throw Error('Update mobile download links')
  if(existingBlobs.has('android/android-update.json')){
    const current=JSON.parse(gh(['repos/'+repo+'/git/blobs/'+existingBlobs.get('android/android-update.json')]))
    const old=JSON.parse(Buffer.from(current.content,'base64').toString('utf8'))
    if(old.code>=release.code)throw Error('Increase Android version code')
  }
  files.push({path:'android/android-update.json',full:file},{path:'android/'+release.asset,full:path.join(mobile,'out',release.asset)})
}
for(const [name,sha] of existingBlobs) {
  if(/^android\/(android-update\.json|onemail-android-\d+\.\d+\.\d+\.apk)$/.test(name)&&!files.some(f=>f.path===name)){
    treeItems.push({path:name,mode:'100644',type:'blob',sha})
  }
}
let uploaded = 0
for (const file of files) {
  const buf = file.content !== undefined ? Buffer.from(file.content) : fs.readFileSync(file.full)
  const crypto = require('node:crypto')
  const header = Buffer.from(`blob ${buf.length}\0`)
  const localSha = crypto.createHash('sha1').update(Buffer.concat([header, buf])).digest('hex')
  let sha = existingBlobs.get(file.path)
  if (sha !== localSha) {
    const created = JSON.parse(gh([`repos/${repo}/git/blobs`, '-X', 'POST', '--input', '-'], JSON.stringify({ content: buf.toString('base64'), encoding: 'base64' })))
    sha = created.sha
    if (buf.length > 512 * 1024) console.log(`Uploaded blob ${file.path} (${(buf.length / 1048576).toFixed(2)}MB)`)
  }
  uploaded++
  treeItems.push({ path: file.path, mode: '100644', type: 'blob', sha })
}

const treePayload = { tree: treeItems }
// Start clean on gh-pages so unreferenced legacy assets are pruned.
const newTree = JSON.parse(gh([`repos/${repo}/git/trees`, '-X', 'POST', '--input', '-'], JSON.stringify(treePayload)))

if (parentSha && newTree.sha === baseTreeSha) {
  console.log('gh-pages already up to date')
  process.exit(0)
}

const commitPayload = { message: 'Publish onemail website and preserve Android updates', tree: newTree.sha, parents: parentSha ? [parentSha] : [] }
const commit = JSON.parse(gh([`repos/${repo}/git/commits`, '-X', 'POST', '--input', '-'], JSON.stringify(commitPayload)))

if (parentSha) {
  gh([`repos/${repo}/git/refs/heads/${branch}`, '-X', 'PATCH', '--input', '-'], JSON.stringify({ sha: commit.sha, force: false }))
} else {
  gh([`repos/${repo}/git/refs`, '-X', 'POST', '--input', '-'], JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }))
}
console.log(`Published ${branch} at ${commit.sha}`)

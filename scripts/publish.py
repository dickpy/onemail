"""python scripts/publish.py [--publish]   Requires requests and cos-python-sdk-v5."""
import hashlib, json, os, subprocess, sys
from pathlib import Path
import requests

root = Path(__file__).resolve().parents[1]
os.chdir(root)
version = json.loads(Path('package.json').read_text('utf8'))['version']
tag = 'v' + version
folder = Path('release') / tag
setup = f'onemail-Setup-{version}-x64.exe'
portable = f'onemail-Portable-{version}-x64.exe'
names = [setup, portable, setup+'.blockmap', setup+'.sha256', portable+'.sha256',
         'SHA256SUMS.txt', 'latest.yml']
bucket = 'onemail-files-1259342303'
origin = f'https://{bucket}.cos.ap-shanghai.myqcloud.com/files/'
repo = 'https://api.github.com/repos/dickpy/onemail'
keys = ['GITHUB_TOKEN','TENCENT_SECRET_ID','TENCENT_SECRET_KEY']
cfg = dict(os.environ)
if Path('.env.release').exists():
    for line in Path('.env.release').read_text('utf-8-sig').splitlines():
        key, _, value = line.partition('=')
        if key.strip() in keys:
            cfg[key.strip()] = value.strip().strip(chr(34)).strip(chr(39))

def require(condition, message):
    if not condition:
        raise SystemExit(message)

def git(*args):
    return subprocess.check_output(['git',*args],text=True).strip()

def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream,'sha256').hexdigest()

hashes = {n:digest(folder/n) for n in names}
for manifest in ['SHA256SUMS.txt',setup+'.sha256',portable+'.sha256']:
    for line in (folder/manifest).read_text().splitlines():
        checksum, name = line.split()
        require(hashes[name] == checksum, name+' checksum mismatch')
require('path: '+setup in (folder/'latest.yml').read_text(), 'Wrong installer')
pages = ['index.html','changelog.html']
for page in pages:
    require(origin+setup in Path('website',page).read_text('utf8'),page+' missing installer')
print(tag, 'verified', len(names), 'files')
missing = [k for k in keys if cfg.get(k,'') in ('','-')]
if missing:
    print('Missing:', ', '.join(missing))
if sys.argv[1:] not in (['--publish'],['--cos']):
    sys.exit(0)
require(not missing, 'Configure .env.release first')


def gh(method, path, **kwargs):
    url = repo+path if not path or path.startswith('/') else path
    require(url == repo or url.startswith((repo+'/', 'https://uploads.github.com/repos/dickpy/onemail/')), 'Unexpected host')
    headers = {'Authorization':'Bearer '+cfg[keys[0]]}
    if 'data' in kwargs:
        headers['Content-Type']='application/octet-stream'
    res = requests.request(method,url,headers=headers,timeout=600,allow_redirects=False,**kwargs)
    if not res.ok and 'json' in res.headers.get('Content-Type',''): print(res.json().get('message'),res.headers.get('X-Accepted-GitHub-Permissions'))
    require(200 <= res.status_code < 300, method+' '+path+' HTTP '+str(res.status_code))
    return res.json()

def publish_cos():
    from qcloud_cos import CosConfig, CosS3Client
    cos = CosS3Client(CosConfig(Region='ap-shanghai',SecretId=cfg[keys[1]],SecretKey=cfg[keys[2]],Scheme='https'))
    for name in names:
        if requests.head(origin+name,timeout=25).status_code != 200 or name in ('latest.yml','SHA256SUMS.txt'):
            print('Uploading',name)
            cos.upload_file(Bucket=bucket,Key='files/'+name,LocalFilePath=str(folder/name),PartSize=8,MAXThread=4,EnableMD5=True)
        with requests.get(origin+name,stream=True,timeout=180) as response:
            response.raise_for_status()
            check = hashlib.sha256()
            for block in response.iter_content(1048576):
                check.update(block)
            require(check.hexdigest()==hashes[name],name+' COS digest mismatch')
        print('COS verified',name)
def publish():
    head = git('rev-parse','HEAD')
    require(gh('GET','/git/ref/heads/main')['object']['sha']==head,'main changed')
    require(gh('GET','')['permissions']['push'],'Missing GitHub write permission')
    body = ('修复应用内「重启安装」点击后应用退出但安装器没有启动的问题，并完善安装过程反馈。\n\n'
            '- 修复旧版外部等待脚本提前退出导致安装器从未被调用的问题，改用内置原生安装引导窗口\n'
            '- 安装期间置顶显示「正在安装」窗口直至安装完成，完成后自动重新打开新版；失败时提供「重试安装」\n'
            '- 新增更新日志（data/update.log 与 data/update-helper.log），记录启动与退出码\n\n'
            '从 0.1.11 / 0.1.12 / 0.1.13 / 0.1.14 升级：旧版本的「重启安装」本身存在此缺陷，请下载并手动运行一次 `onemail-Setup-0.1.15-x64.exe` 覆盖安装；升级到 0.1.15 后，后续版本可在应用内正常更新。')
    release = next((r for r in gh('GET','/releases?per_page=100') if r['tag_name']==tag), None)
    if not release:
        release = gh('POST','/releases',json=dict(tag_name=tag,name='onemail '+tag,
            target_commitish=head,draft=True,body=body))
    elif release.get('body','').strip() != body:
        release = gh('PATCH','/releases/'+str(release['id']),json={'body':body})
    # A draft prepared before the website commit points at an ancestor of main.
    require(subprocess.run(['git','merge-base','--is-ancestor',release['target_commitish'],head],cwd=str(root)).returncode==0,'Check release target')
    assets = {a['name']:a for a in release['assets']}
    for name in names:
        if name not in assets:
            require(release['draft'],'Incomplete published release')
            with (folder/name).open('rb') as stream:
                assets[name] = gh('POST',release['upload_url'].split('{')[0],params={'name':name},data=stream)
        require(assets[name].get('digest')=='sha256:'+hashes[name],name+' GitHub digest mismatch')
        print('GitHub verified',name)
    publish_cos()
    if release['draft']:
        gh('PATCH','/releases/'+str(release['id']),json={'draft':False,'make_latest':'true'})
    require(gh('GET','/releases/latest')['tag_name']==tag,'Verify latest release')
    # Publish the complete website tree (HTML, language.js, site.js and referenced assets).
    subprocess.run(['node','website/deploy-pages.cjs'],check=True,cwd=str(root))
    print('Published',tag)

try:
    publish_cos() if sys.argv[1:] == ['--cos'] else publish()
except Exception as err:
    print(type(err).__name__,getattr(err,'get_error_code',lambda: '')())
    sys.exit(1)

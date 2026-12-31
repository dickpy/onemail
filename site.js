const siteHeader = document.querySelector('body > header')
if (siteHeader) {
  const syncHeader = () => document.documentElement.style.setProperty('--nav-height', siteHeader.offsetHeight + 'px')
  syncHeader()
  new ResizeObserver(syncHeader).observe(siteHeader)
}
const by = selector => document.querySelector(selector)
const asset = key => key === 'detail' || key.startsWith('post-') ? 'assets/' + key + '.png' : 'assets/webp/' + key + '.webp'
const film = by('dialog')
const video = film.querySelector('video')
function playFilm() {
  film.showModal()
  video.play().catch(() => {})
}
by('#film')?.addEventListener('click', playFilm)
film.querySelector('button').onclick = () => film.close()
film.onclick = event => { if (event.target === film) film.close() }
film.onclose = () => video.pause()
if (location.hash === '#watch') playFilm()

// Commit the screenshot and its interactive regions together, even on a slow connection.
function makePreview(image) {
  let request = 0
  return async (key, label, ready) => {
    const serial = ++request
    const src = asset(key)
    if (src !== image.getAttribute('src')) {
      const next = new Image()
      next.src = src
      try { await next.decode() } catch { return }
    }
    if (serial !== request) return
    if (src !== image.getAttribute('src')) image.src = src
    image.alt = translate(label)
    ready()
  }
}

const accounts = ['Gmail','QQ 邮箱','网易邮箱','飞书邮箱','Outlook']
const labels = {
  detail:'下午好，陈安。今日收件箱和待办在左侧，右侧已打开发布会主视觉定稿确认邮件。',
  today:'今日邮件和待办', hub:'助手首页', chat:'查看知夏邮件的 AI 问答',
  agent:'AI 起草的回复，未发送', 'tab-0':'发布会主视觉定稿确认', 'tab-1':'周末见', 'tab-2':'评审改期'
}
const todayTab = [93,0,93,25,'today','今日']
const sidebar = [[37,73,105,26,'today','今日'],[37,99,105,19,'tab-0','收件箱']]
const mailTabs = [
  ...sidebar,[97,0,79,25,'tab-0','发布会'],[177,0,100,25,'tab-1','周末见'],[278,0,119,25,'tab-2','评审时间'],
  [398,0,54,26,'hub','AI 助手'],[146,88,159,39,'tab-0','第一封邮件'],[146,128,159,40,'tab-2','评审改期']
]
// Coordinates use the 740 × 460 reference frame (half the native screenshot).
const regions = {
  detail:[todayTab,[425,55,310,225,'tab-0','阅读原信'],[427,419,62,39,'agent','起草回复'],
    [662,419,74,39,'chat','加入对话'],[700,26,38,28,'hub','关闭原信'],[80,135,330,78,'chat','询问助手'],
    [77,275,167,36,'tab-0','查看邮件'],[77,311,167,32,'tab-2','评审改期'],[261,275,146,36,'tab-0','关联待办'],
    [261,311,146,32,'tab-2','查看评审待办']],
  'tab-0':[...mailTabs,[540,426,74,32,'agent','起草回复']],
  'tab-1':mailTabs, 'tab-2':mailTabs,
  agent:[todayTab,[42,45,119,29,'hub','新对话'],[188,124,74,24,'detail','来源邮件'],
    [700,26,38,26,'chat','关闭草稿'],[177,370,134,31,'detail','预览邮件']],
  hub:[todayTab,[230,270,226,41,'detail','发布会主视觉定稿确认'],[465,265,197,43,'detail','关联待办'],
    [230,311,226,33,'tab-2','评审改期'],[228,136,444,78,'chat','查看 AI 问答']],
  chat:[todayTab,[40,40,120,34,'hub','新对话'],[245,121,410,30,'detail','查看来源'],
    [264,155,106,29,'agent','转为邮件草稿'],[249,362,163,34,'detail','查看原信']],
  today:[[39,97,101,23,'tab-0','收件箱'],[201,0,63,25,'hub','AI 助手'],[198,177,479,26,'detail','发布会定稿确认'],
    [200,328,475,21,'detail','待办原信'],[199,202,471,22,'tab-2','评审时间'],[200,350,475,20,'tab-2','评审待办']]
}
const mailbox = by('#mailbox')
if (mailbox) {
  const display = makePreview(mailbox.querySelector('img'))
  const links = mailbox.querySelector('.targets')
  const rail = [[0,26,35,29,'hub','助手首页'],[0,56,35,28,'tab-0','全部收件箱']]
  accounts.forEach((account,i) => {
    const key = 'demo-box' + i
    labels[key] = translate(account) + ' ' + translate('收件箱')
    regions[key] = [...sidebar,[204,0,64,25,'hub','AI 助手']]
    rail.push([0,84+24*i,37,24,key,account])
  })
  function openScreen(key) {
    display(key,labels[key],() => {
      const focus = links.contains(document.activeElement) && document.activeElement.matches(':focus-visible')
      links.replaceChildren()
      for (const [x,y,width,height,target,label] of [...rail,...regions[key]]) {
        const hit = document.createElement('button')
        hit.setAttribute('aria-label',translate(label))
        hit.style.cssText = 'left:'+x/7.4+'%;top:'+y/4.6+'%;width:'+width/7.4+'%;height:'+height/4.6+'%'
        hit.onclick = () => openScreen(target)
        links.append(hit)
      }
      if (focus) links.firstChild.focus({preventScroll:true})
    })
  }
  openScreen('detail')
  mailbox.onkeydown = event => { if (event.key === 'Escape') openScreen('detail') }
  by('nav [aria-current]').onclick = event => {
    event.preventDefault()
    openScreen('detail')
    window.scrollTo(0,0)
  }
}

const scenarios = document.querySelectorAll('.examples button')
for (const option of scenarios) {
  option.addEventListener('click', () => {
    for (const button of scenarios) {
      button.setAttribute('aria-pressed', String(button === option))
      document.getElementById(button.getAttribute('aria-controls')).hidden = button !== option
    }
  })
}

// This illustration never connects to an account or sends a message.
for (const button of document.querySelectorAll('.demo-confirm')) {
  button.addEventListener('click', () => {
    button.disabled = true
    button.textContent = translate('✓ 已发送')
    button.setAttribute('aria-label', translate('模拟发送完成'))
    setTimeout(() => {
      button.textContent = translate('确认发送')
      button.setAttribute('aria-label', translate('演示确认发送，不会实际发信'))
      button.disabled = false
    }, 2800)
  })
}

const editions = [...document.querySelectorAll('.archive aside a')]
if (editions.length) {
  const markEdition = () => {
    const current = editions.filter(a => document.querySelector(a.hash).getBoundingClientRect().top <= 140).pop() || editions[0]
    editions.forEach(a => {
      if (a === current) a.setAttribute('aria-current', 'location')
      else a.removeAttribute('aria-current')
    })
  }
  window.addEventListener('scroll', markEdition, { passive: true })
  markEdition()
}
const jumps = document.createElement('div')
jumps.className = 'page-jumps'
for (const [label, bottom] of [['回到顶部', false], ['直达底部', true]]) {
  const button = document.createElement('button')
  button.title = translate(label)
  button.setAttribute('aria-label', translate(label))
  button.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14M6 14l6-6 6 6M12 8v13"/></svg>'
  button.onclick = () => window.scrollTo({top: bottom ? document.documentElement.scrollHeight : 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'})
  jumps.append(button)
}
document.body.append(jumps)
function refreshJumps() {
  const distance = document.documentElement.scrollHeight - innerHeight
  jumps.hidden = distance < 4
  jumps.firstChild.disabled = scrollY < 2
  jumps.lastChild.disabled = scrollY >= distance - 2
}
window.addEventListener('scroll', refreshJumps, {passive:true})
window.addEventListener('resize', refreshJumps)
new ResizeObserver(refreshJumps).observe(document.body)
refreshJumps()

const themeDemo = by('.themes-demo')
if (themeDemo) {
  const catalog = [
    ['雾光','demo-mist','#bad9f1','#19191b'],['Pure','demo-pure','#e9edf3','#245ba1'],
    ['Paper','demo-stationery','#e6daca','#924429'],['朱砂信笺','demo-paper','#f3efe7','#af392d'],
    ['石墨青柠','demo-carbon','#e4ebe2','#42632c'],['松间','demo-forest','#dce9e0','#216759'],
    ['鸢尾','demo-iris','#e6e4f6','#6147b3'],['琥珀','demo-sand','#efe4d0','#895720'],
    ['Codex','demo-codex','#f2f4f7','#20242b'],['Claude','demo-claude','#efede6','#b65331'],
    ['海岸画报','coast-light'],['镰仓日暮','enoden-light'],
    ['液态玻璃','liquid-light'],['星轨来信','orbit-light'],
    ['云端邮局','post-sky','#c9e8ff','#086adb'],['橘猫值班中','post-tabby','#ffedcb','#ffd06a'],
    ['像素夜航','post-nightline','#111630','#70d7c4']
  ]
  const display = makePreview(by('.show-window img'))
  const menu = by('.all-themes')
  const featured = [0,14,15,16,11]
  const order = featured.concat(catalog.map((_,i) => i).filter(i => !featured.includes(i)))
  let current = 0
  function closeMenu() {
    if (menu.open) {
      menu.open = false
      menu.querySelector('summary').focus({preventScroll:true})
    }
  }
  function select(index) {
    closeMenu()
    current = index
    const [name,key,,tone] = catalog[index]
    display(key,name,() => {
      by('.themes-demo h1').textContent = translate(index === 2 ? '纸笺' : name)
      themeDemo.querySelectorAll('[data-index]').forEach(item => {
        item.setAttribute('aria-pressed', String(Number(item.dataset.index) === index))
      })
      if (key.startsWith('post-')) {
        by('.instructions p').textContent = english
          ? 'In onemail 0.1.18 or later, choose ' + translate(name) + ' under Settings → Appearance.'
          : '使用 onemail 0.1.18 或更高版本，在「设置 → 外观」中选择' + name + '。'
        return
      }
      by('.instructions p').textContent = english
        ? (tone ? 'Choose ' + translate(name) + ' in Settings → Appearance → Desktop theme.'
                : 'Install ' + translate(name) + ' from Plugins, then enable it in Settings → Appearance.')
        : tone
        ? '在客户端「设置 → 外观 → 桌面主题」中选择' + name + '。'
        : '在客户端「插件市场」安装' + name + '，再前往「设置 → 外观」启用。'
    })
  }
  function addOption(index, parent, art) {
    const [name,key,wash,tone] = catalog[index]
    const option = document.createElement('button')
    option.dataset.index = index
    option.onclick = () => select(index)
    if (art) {
      const chip = document.createElement('i')
      chip.style.background = tone ? 'linear-gradient(110deg,'+tone+' 32%,'+wash+' 33% 65%,white 66%)'
        : 'url(assets/art-'+key.split('-')[0]+'.png) center / cover'
      option.append(chip)
    }
    option.append(translate(index === 2 ? '纸笺' : name))
    parent.append(option)
  }
  featured.forEach(i => addOption(i,by('.favorites'),false))
  catalog.forEach((_,i) => addOption(i,by('.choices'),true))
  select(0)
  function step(delta) {
    select(order[(order.indexOf(current)+delta+order.length)%order.length])
  }
  for (const button of themeDemo.querySelectorAll('[data-step]')) {
    button.onclick = () => step(Number(button.dataset.step))
  }
  document.addEventListener('click', e => {if (!menu.contains(e.target)) menu.open = false})
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeMenu()
    if (e.altKey || e.metaKey || e.ctrlKey || menu.open || film.open || themeDemo.getBoundingClientRect().bottom < innerHeight/3) return
    if (e.key === 'ArrowLeft') step(-1)
    if (e.key === 'ArrowRight') step(1)
  })
  const preview = by('.show-window img')
  let start
  preview.ontouchstart = e => {start = e.touches.length === 1 ? e.touches[0] : null}
  preview.ontouchend = e => {
    if (!start) return
    const dx = e.changedTouches[0].clientX-start.clientX
    const dy = e.changedTouches[0].clientY-start.clientY
    if (Math.abs(dx)>50 && Math.abs(dx)>Math.abs(dy)*1.5) step(dx<0 ? 1 : -1)
    start = null
  }
}

const follow = by('#follow')
if (follow) {
  const tryTool = by('.try-tool')
  const rail = by('.rail-tool')
  const form = follow.querySelector('form')
  const input = form.querySelector('input')
  const show = open => {
    follow.hidden = !open
    rail.setAttribute('aria-expanded',String(open))
    if (!open) form.hidden = true
    if (open && follow.getBoundingClientRect().bottom > innerHeight-15) follow.scrollIntoView({block:'center'})
  }
  tryTool.onclick = () => {
    if (!rail.classList.contains('added')) {
      rail.classList.add('added')
      rail.textContent = '✓'
      rail.setAttribute('aria-label',translate('打开或收起已添加的跟进工具'))
      tryTool.textContent = translate('＋ 新建跟进事项')
    }
    form.hidden = false
    show(true)
    input.focus({preventScroll:true})
  }
  form.onsubmit = e => {
    e.preventDefault()
    if (!input.value.trim()) return
    const item = follow.querySelector('label').cloneNode(true)
    item.querySelector('span').textContent = input.value.trim()
    item.querySelector('input').checked = false
    form.before(item)
    form.hidden = true
    input.value = ''
    item.querySelector('input').focus()
  }
  rail.onclick = () => show(follow.hidden)
  by('.dismiss').onclick = () => {show(false);rail.focus({preventScroll:true})}
  by('.to-mail').onclick = () => {
    show(false)
    const image = by('.show-window img')
    makePreview(image)('tab-0',labels['tab-0'],()=>image.scrollIntoView({block:'center'}))
    rail.focus({preventScroll:true})
  }
  document.addEventListener('keydown',e=>{if(e.key==='Escape' && !follow.hidden) by('.dismiss').click()})
}

// No private GitHub token in the browser. Cache successful public totals for 15 minutes.
function showTotal(selector, number) {
  const badge = by(selector)
  if (!badge || !Number.isSafeInteger(number) || number < 0) return
  badge.querySelector('b').textContent = number.toLocaleString('zh-CN')
  badge.hidden = false
}
async function githubTotal(selector, load) {
  const key = 'onemail-cache:'+selector
  try {
    const cached = JSON.parse(localStorage.getItem(key))
    if (cached && Number.isSafeInteger(cached.value)) {
      showTotal(selector,cached.value)
      if (Date.now()-cached.time < 900000) return
    }
  } catch {}
  try {
    const value = await load()
    showTotal(selector,value)
    localStorage.setItem(key,JSON.stringify({value,time:Date.now()}))
  } catch {} // Keep the last good figure on network errors.
}
async function publicRepo(path) {
  const res = await fetch('https://api.github.com/repos/dickpy/onemail'+path,{signal:AbortSignal.timeout(8000)})
  if (!res.ok) throw Error('GitHub '+res.status)
  return res.json()
}
if (by('.site-stats')) {
  githubTotal('#stars',async () => (await publicRepo('')).stargazers_count)
  void (async () => {
  // 下载量 = GitHub Releases 资产下载次数 + 官网安装包/便携版下载点击次数。
  // 官网是纯静态页面，点击计数使用无需登录的公共计数器；请求失败时保留缓存数字。
  const SITE_COUNTER = 'https://abacus.jasoncameron.dev'
  const SITE_COUNTER_KEY = 'dickpy-onemail-site/downloads'
  const DOWNLOAD_CACHE = 'onemail-cache:#downloads'
  let github = 0, site = 0, hasGithub = false, hasSite = false
  const paint = () => {
    if (hasGithub || hasSite) showTotal('#downloads', (hasGithub ? github : 0) + (hasSite ? site : 0))
  }
  const save = () => { try { localStorage.setItem(DOWNLOAD_CACHE, JSON.stringify({github, site, time: Date.now()})) } catch {} }
  try {
    const cached = JSON.parse(localStorage.getItem(DOWNLOAD_CACHE))
    if (cached && Number.isSafeInteger(cached.github) && Number.isSafeInteger(cached.site)) {
      github = cached.github; site = cached.site; hasGithub = hasSite = true
      paint()
    }
  } catch {}
  try {
    let total = 0
    for (let page = 1; ; page++) {
      const releases = await publicRepo('/releases?per_page=100&page='+page)
      for (const release of releases) {
        for (const file of release.assets) {
          if (/\.exe$/i.test(file.name)) total += file.download_count
        }
      }
      if (releases.length < 100) break
    }
    github = total
    hasGithub = true
    paint()
  } catch {} // Keep the cached GitHub figure.
  try {
    const res = await fetch(SITE_COUNTER+'/get/'+SITE_COUNTER_KEY,{signal:AbortSignal.timeout(8000),cache:'no-store',credentials:'omit'})
    if (res.status === 404) site = 0
    else if (res.ok) {
      const value = (await res.json()).value
      if (!Number.isSafeInteger(value) || value < 0) throw Error('Bad site counter')
      site = value
    } else throw Error('Site counter '+res.status)
    hasSite = true
    paint()
  } catch {} // Keep the cached site figure.
  if (hasGithub && hasSite) save()
  // Count clicks on the official installer and portable download links.
  async function countSiteDownload() {
    try {
      const res = await fetch(SITE_COUNTER+'/hit/'+SITE_COUNTER_KEY,{keepalive:true,cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)})
      if (!res.ok) return
      const value = (await res.json()).value
      if (!Number.isSafeInteger(value) || value < 0) return
      site = value
      hasSite = true
      paint()
      save()
    } catch {}
  }
  for (const link of document.querySelectorAll('a[href$=".exe"]')) {
    link.addEventListener('click',countSiteDownload)
    link.addEventListener('auxclick',e=>{if (e.button===1) countSiteDownload()})
  }
  })()
}

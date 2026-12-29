const by = selector => document.querySelector(selector)
const asset = key => key === 'detail' ? 'assets/detail.png' : 'assets/webp/' + key + '.webp'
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
    image.alt = label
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
    labels[key] = account + ' 收件箱'
    regions[key] = [...sidebar,[204,0,64,25,'hub','AI 助手']]
    rail.push([0,84+24*i,37,24,key,account])
  })
  function openScreen(key) {
    display(key,labels[key],() => {
      const focus = links.contains(document.activeElement) && document.activeElement.matches(':focus-visible')
      links.replaceChildren()
      for (const [x,y,width,height,target,label] of [...rail,...regions[key]]) {
        const hit = document.createElement('button')
        hit.setAttribute('aria-label',label)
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

const steps = by('.steps')
if (steps) {
  const display = makePreview(by('.story img.screen'))
  const buttons = steps.querySelectorAll('button')
  buttons.forEach(button => {
    button.onclick = () => display(button.dataset.image,button.firstChild.textContent,() => {
      buttons.forEach(item => item.setAttribute('aria-pressed',String(item === button)))
    })
  })
}

const themes = by('.themes')
if (themes) {
  const display = makePreview(by('.theme-stage img'))
  const catalog = [
    ['雾光','demo-mist','#bad9f1','#19191b'],['Pure','demo-pure','#e9edf3','#245ba1'],
    ['Paper','demo-stationery','#e6daca','#924429'],['朱砂信笺','demo-paper','#f3efe7','#af392d'],
    ['石墨青柠','demo-carbon','#e4ebe2','#42632c'],['松间','demo-forest','#dce9e0','#216759'],
    ['鸢尾','demo-iris','#e6e4f6','#6147b3'],['琥珀','demo-sand','#efe4d0','#895720'],
    ['Codex','demo-codex','#f2f4f7','#20242b'],['Claude','demo-claude','#efede6','#b65331'],
    ['海岸画报','coast-light','#dddedc'],['镰仓日暮','enoden-light','#f4cfad'],
    ['液态玻璃','liquid-light','#cce7f8'],['星轨来信','orbit-light','#d5cdea']
  ]
  const buttons = catalog.map(([name,key,wash,tone]) => {
    const button = document.createElement('button')
    const sample = document.createElement('i')
    sample.style.background = tone ? 'linear-gradient(110deg,'+tone+' 32%,'+wash+' 33% 62%,white 63%)' : 'url('+asset(key)+') center 6% / cover'
    button.append(sample,name)
    button.setAttribute('aria-pressed',String(key === 'demo-mist'))
    button.onclick = () => display(key,name,() => {
      buttons.forEach(item => item.setAttribute('aria-pressed',String(item === button)))
      themes.style.setProperty('--wash',wash)
      by('.theme-stage h2').textContent = name
    })
    by(tone ? '.swatches' : '.plugins').append(button)
    return button
  })
  if (!navigator.connection?.saveData) {
    const warm = async () => {
      for (const [,key] of catalog) {
        const image = new Image()
        image.fetchPriority = 'low'
        image.src = asset(key)
        await image.decode().catch(() => {})
      }
    }
    window.addEventListener('load',warm,{once:true})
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
    button.textContent = '✓ 已发送'
    button.setAttribute('aria-label', '模拟发送完成')
    setTimeout(() => {
      button.textContent = '确认发送'
      button.setAttribute('aria-label', '演示确认发送，不会实际发信')
      button.disabled = false
    }, 2800)
  })
}

// Keep downloads on the same port, including the 8443 endpoint.
for (const link of document.querySelectorAll('a[href^="downloads/"]')) {
  if (location.protocol === 'file:') link.href = 'https://onemail.chat:8443/' + link.getAttribute('href')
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
  button.title = label
  button.setAttribute('aria-label', label)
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
if (themes) {
  const choices = [...themes.querySelectorAll('.swatches button')]
  let current = 0
  choices.forEach((item, index) => item.addEventListener('click', () => {current = index}))
  for (const step of themes.querySelectorAll('[data-step]')) {
    step.onclick = () => choices[(current + Number(step.dataset.step) + choices.length) % choices.length].click()
  }
  const preview = by('.paper-preview')
  const status = by('#studio-status')
  let photo
  by('.ink input').oninput = event => {
    preview.style.setProperty('--ink',event.target.value)
    status.textContent = '强调色 ' + event.target.value.toUpperCase()
  }
  by('.pick-photo input').onchange = async event => {
    const file = event.target.files[0]
    if (!file) return
    if (!['image/png','image/webp','image/jpeg'].includes(file.type) || file.size > 16*1024*1024) {
      status.textContent = '请选择不超过 16 MB 的 JPG、PNG 或 WebP 图片。'
      return
    }
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.src = url
    try {
      await image.decode()
      if (photo) URL.revokeObjectURL(photo)
      photo = url
      preview.style.backgroundImage = 'url("' + url + '")'
      status.textContent = '已应用 ' + file.name
    } catch {
      URL.revokeObjectURL(url)
      status.textContent = '无法读取这张照片，请换一张重试。'
    }
  }
}

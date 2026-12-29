// Run from the repository root on Windows. Requires @napi-rs/canvas 1.2.1 and FFmpeg.
// node scripts/film/render.cjs [--4k] renders the silent 60 fps picture track.
const { createCanvas, GlobalFonts, loadImage } = require('@napi-rs/canvas'),
  fs = require('fs'),
  { spawn } = require('child_process')
GlobalFonts.registerFromPath('C:/Windows/Fonts/msyh.ttc', 'Ya')
GlobalFonts.registerFromPath('website/assets/great-vibes-latin-400-normal.woff2', 'Ink')
GlobalFonts.registerFromPath('website/assets/cormorant-garamond-latin-600-normal.woff2', 'Book')
const scale = process.argv.includes('--4k') ? 2 : 1
const W = 1920,
  H = 1080,
  c = createCanvas(W * scale, H * scale),
  g = c.getContext('2d'),
  I = {},
  green = '#103d30',
  red = '#bb3021',
  grey = '#656558'
const ease = (x) => 1 - (1 - Math.max(0, Math.min(x, 1))) ** 4
function txt(s, x, y, z, color = green, font = 'Ya', align = 'center') {
  g.fillStyle = color
  g.font = z + 'px ' + font
  g.textAlign = align
  g.fillText(s, x, y)
}
function box(x, y, w, h, r = 28, color = '#fffefa', shadow = 0) {
  g.save()
  g.shadowColor = '#39261432'
  g.shadowBlur = shadow
  g.shadowOffsetY = shadow / 3
  g.fillStyle = color
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill()
  g.restore()
}
function pic(k, x, y, w, h = (w * I[k].height) / I[k].width, r = 0) {
  g.save()
  if (r) {
    box(x, y, w, h, r, 'white', 36)
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    g.clip()
  }
  g.drawImage(I[k], x, y, w, h)
  g.restore()
}
function group(x, y, scale, angle, f) {
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  g.scale(scale, scale)
  f()
  g.restore()
}
function brand(y, u) {
  group(960, y, 0.94 + 0.06 * ease(u), 0, () => {
    txt('One mail is', -68, 0, 155, green, 'Book', 'right')
    txt('all', 35, 0, 183, red, 'Ink')
    txt('email', 151, 0, 155, green, 'Book', 'left')
    g.strokeStyle = red
    g.lineWidth = 7
    g.beginPath()
    g.moveTo(-52, 42)
    g.quadraticCurveTo(50, 10, 142, 23)
    g.stroke()
  })
}
function frame(t) {
  g.setTransform(scale, 0, 0, scale, 0, 0)
  let a = [0, 5, 11, 18, 26, 34, 41, 51, 55, 60],
    i = a.findIndex((n) => n > t) - 1,
    u = t - a[i],
    v = u / (a[i + 1] - a[i]),
    e = ease(u / 1.4)
  g.fillStyle = '#fffbf2'
  g.fillRect(0, 0, W, H)
  g.save()
  g.globalAlpha = i === 8 ? 1 : 0.2
  pic('sea-gallery', 0, 0, W, H)
  g.restore()
  if (i === 0) {
    let m = ease((u - 1.25) / 2.25)
    for (let j = 0; j < 6; j++) {
      let r = (j / 6) * Math.PI * 2 + u * 0.32,
        l = ease(u * 1.6 - j * 0.1) * (1 - m)
      group(960 + Math.cos(r) * 665 * l, 475 + Math.sin(r) * 340 * l, l, r * 0.05, () => {
        box(-96, -96, 192, 192, 45, 'white', 40)
        pic(
          ['gmail', 'outlook-official', 'qqmail', 'aliyun', 'netease-mail', 'feishu'][j],
          -68,
          -68,
          136,
          136,
        )
      })
    }
    group(960, 475, 0.35 + 0.65 * e + 0.18 * m, 0, () => pic('logo', -120, -120, 240, 240, 54))
    g.globalAlpha = ease((u - 2.1) / 1.2)
    txt('onemail', 960, 785, 105, green, 'Georgia')
    g.globalAlpha = 1
  } else if (i === 1 || i === 2) {
    let k = i === 1 ? 'detail' : 'today'
    txt(i === 1 ? '所有邮箱，一个入口。' : '今天，谁还在等我回复？', 960, 151 - 30 * e, 66)
    group(960, 672 + 250 * (1 - e), 0.91 + 0.1 * v, i === 1 ? -0.025 * (1 - v) : 0, () =>
      pic(k, -761, -473, 1522, 946, 26),
    )
    if (i === 2) {
      let h = ease((u - 1.6) / 0.85)
      g.globalAlpha = h
      box(0, 0, W, H, 0, '#192a224d')
      group(960, 540 + 180 * (1 - h), 0.85 + 0.15 * h + 0.04 * v, 0, () => {
        box(-710, -184, 1420, 368, 42, '#fffdf8', 56)
        pic('logo', -646, -105, 75, 75)
        txt(
          '今天，谁还在等我回复？'.slice(0, Math.max(0, Math.floor((u - 2.3) * 5))) +
            (u % 1 < 0.55 ? '│' : ''),
          -526,
          -49,
          56,
          green,
          'Ya',
          'left',
        )
        txt('全部邮箱     /     今日来信', -630, 100, 31, grey, 'Ya', 'left')
        box(555, 40, 88, 88, 44, green)
        txt('↑', 599, 103, 51, 'white')
      })
      g.globalAlpha = 1
    }
  } else if (i === 3 || i === 4) {
    txt(i === 3 ? '问一句，找回整段往来。' : '对照原件，写好回复。', 960, 140, 65)
    group(580, 618, 0.93 + 0.06 * v, -0.035 + 0.018 * v, () =>
      pic(i === 3 ? 'found' : 'chat', -860, -473, 1522, 946, 28),
    )
    group(1370 + 300 * (1 - e), 565, 1 + 0.035 * v, 0.012 * (1 - v), () => {
      box(-437, -335, 874, 670, 35, '#fffdf8', 55)
      pic('logo', -373, -267, 68, 68)
      txt(i === 3 ? 'onemail  AI' : '回复草稿', -280, -216, 42, green, 'Ya', 'left')
      let lines =
        i === 3
          ? [
              '知夏在等你确认发布会主视觉。',
              'A 版保留产品标签，',
              'B 版使用团队合照。',
              '请在今天 16:00 前确认。',
            ]
          : ['知夏，你好！', '主视觉选 A 版，保留产品标签。', '请按附件中的尺寸安排印刷。', '谢谢，辛苦了。']
      lines.forEach((l, j) => {
        let q = ease((u - 0.65 - j * 0.74) / 0.85)
        g.globalAlpha = q
        if (j === 1) box(-375, -64, 615 * q, 57, 8, '#ffe59d')
        txt(l, -363, -93 + j * 72 + 22 * (1 - q), 38, green, 'Ya', 'left')
      })
      g.globalAlpha = ease((u - 4) / 1.25)
      box(-370, 190, 734, 92, 18, '#f1eee5')
      txt(
        i === 3 ? '查看原信   ·   发布会主视觉定稿确认' : '已引用   ·   印刷规格.pdf',
        -333,
        249,
        32,
        grey,
        'Ya',
        'left',
      )
    })
  } else if (i === 5) {
    txt('交代一次，持续跟进。', 960, 205, 78)
    ;['新邮件', '匹配规则', '飞书提醒'].forEach((s, j) => {
      let q = ease((u - j * 1.15) / 1.1),
        x = 410 + 550 * j
      g.globalAlpha = q
      if (j) txt('→', x - 275, 571, 76, green)
      group(x, 545 + 110 * (1 - q), q, 0, () => {
        box(-205, -177, 410, 354, 40, '#fffefa', 48)
        pic(['gmail', 'logo', 'feishu'][j], -70, -116, 140, 140)
        txt(s, 0, 110, 44)
      })
    })
    g.globalAlpha = ease((u - 3.4) / 1.4)
    txt('收到知夏的印刷确认邮件时，提醒我。', 960, 878, 46)
  } else if (i === 6) {
    pic('logo', 225, 245, 98, 98)
    txt('重要的邮件，', 220, 485, 93, green, 'Ya', 'left')
    txt('主动来找你。', 220, 626, 93, green, 'Ya', 'left')
    ;['feishu', 'wecom', 'qq'].forEach((k, j) => {
      box(223 + j * 141, 727, 108, 108, 24, '#fff', 20)
      pic(k, 241 + j * 141, 745, 72, 72)
    })
    group(1400 + 350 * (1 - e), 539, 0.92 + 0.065 * v, 0.064 - 0.08 * v, () => {
      box(-323, -520, 646, 1040, 73, '#1b201e', 52)
      box(-308, -505, 616, 1010, 61, '#f3f4f6')
      box(-83, -485, 166, 39, 21, '#111')
      txt('飞书   ·   onemail', 0, -374, 36)
      ;[
        ['知夏发来邮件', '印刷文件已就绪，请确认。'],
        ['帮我起草回复'],
        ['回复草稿', '文件已核对，可以印刷。'],
      ].forEach((ls, j) => {
        let q = ease((u - 0.8 - j * 1.8) / 0.88),
          y = [-307, -87, 62][j] + 70 * (1 - q)
        g.globalAlpha = q
        box(
          j === 1 ? -28 : -262,
          y,
          j === 1 ? 286 : 524,
          j === 1 ? 102 : 172,
          24,
          j === 1 ? '#c8ead9' : 'white',
        )
        ls.forEach((l, k) => txt(l, j === 1 ? 0 : -232, y + 63 + k * 61, 34, green, 'Ya', 'left'))
      })
      g.globalAlpha = ease((u - 5.2) / 0.85)
      let press = ease((u - 6.8) / 0.58)
      box(-262, 283, 524, 104, 25, press > 0.6 ? green : '#216ae2')
      txt(press > 0.6 ? '✓   已发送' : '确认发送', 0, 350, 38, 'white')
      g.globalAlpha = Math.max(0, 1 - Math.abs(u - 6.87) * 3)
      box(77, 286, 95, 95, 48, '#ffffff77')
    })
  } else if (i === 7) {
    txt('你的邮箱，当然要像你。', 960, 148, 68)
    ;['demo-forest', 'demo-iris', 'demo-paper'].forEach((k, j) => {
      let q = ease((u - j * 0.49) / 0.98)
      group(960 + (j - 1) * 365 * q, 620 + 820 * (1 - q), 0.87, (j - 1) * 0.085, () =>
        pic(k, -585, -364, 1170, 728, 24),
      )
    })
  } else {
    let glow = g.createRadialGradient(962, 415, 190, 962, 415, 880)
    glow.addColorStop(0, '#fff5e3')
    glow.addColorStop(0.62, '#fff5e3ef')
    glow.addColorStop(1, '#fff5e300')
    g.fillStyle = glow
    g.fillRect(0, 0, W, H)
    brand(416, u)
    txt('onemail.chat', 960, 600, 64, green, 'Georgia')
  }
  g.globalAlpha = 1
  let fade = Math.max(1 - u * 4, 1 - (a[i + 1] - t) * 4, 0)
  g.globalAlpha = fade
  g.fillStyle = '#fffaf1'
  g.fillRect(0, 0, W, H)
  g.globalAlpha = 1
}
;(async () => {
  for (let k of 'logo gmail outlook-official qqmail aliyun netease-mail feishu detail today found chat wecom qq demo-forest demo-iris demo-paper sea-gallery'.split(
    ' ',
  ))
    I[k] = await loadImage(
      'website/assets/' +
        (k === 'detail'
          ? 'detail.png'
          : ['gmail', 'qq', 'wecom'].includes(k)
            ? k + '.svg'
            : 'webp/' + k + '.webp'),
    )
  fs.mkdirSync('release/film', { recursive: true })
  const target = scale === 2 ? '4K' : '1080p'
  const ff = spawn(
    process.env.FFMPEG || 'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      W * scale + 'x' + H * scale,
      '-r',
      '60',
      '-i',
      '-',
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-threads',
      '7',
      '-preset',
      scale === 2 ? 'ultrafast' : 'veryfast',
      '-crf',
      scale === 2 ? '17' : '19',
      '-movflags',
      '+faststart',
      'release/film/' + target + '-silent.mp4',
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )
  ff.on('exit', (code) => {
    if (code) process.exitCode = 1
  })
  for (let f = 0; f < 3600; f++) {
    frame(f / 60)
    if (!ff.stdin.write(c.data())) await require('events').once(ff.stdin, 'drain')
    if (f % 300 === 0) console.log(f)
  }
  ff.stdin.end()
})()

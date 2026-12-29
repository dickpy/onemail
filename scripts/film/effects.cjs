const fs = require('fs'),
  rate = 48000
fs.mkdirSync('release/film', { recursive: true })
let seed = 17
function noise() {
  seed = (seed * 16807) % 2147483647
  return seed / 1073741824 - 1
}
for (let duration of [15, 60]) {
  const mix = new Float32Array(rate * duration)
  function add(start, seconds, fn) {
    for (let i = 0; i < seconds * rate; i++) {
      let j = Math.floor(start * rate) + i
      if (j < mix.length) mix[j] += fn(i / rate, i / seconds / rate)
    }
  }
  function swipe(start) {
    let x = 0,
      y = 0
    add(start, 0.55, (t, p) => {
      x = 0.92 * x + 0.08 * noise()
      y = 0.98 * y + 0.02 * x
      return (x - y) * Math.pow(Math.sin(p * Math.PI), 3) * 0.145
    })
  }
  function tap(start, v) {
    let f = 420 + Math.abs(noise()) * 170
    add(
      start,
      0.092,
      (t) =>
        (0.45 * noise() * Math.exp(-270 * t) +
          0.52 * Math.sin(t * f * 6.283) * Math.exp(-75 * t) +
          0.17 * Math.sin(t * 12020) * Math.exp(-155 * t)) *
        v,
    )
  }
  function bubble(start) {
    add(
      start,
      0.16,
      (t) => 0.1 * Math.sin(6.28 * (t * 470 + 1720 * t * t)) * Math.exp(-26 * t) * Math.min(1, 500 * t),
    )
  }
  if (duration === 60) {
    for (let t of [1.4, 4.93, 10.94, 12.53, 18.05, 26.02, 33.96, 40.98, 51, 51.51, 52.01, 54.95]) swipe(t)
    for (let j = 0; j < 11; j++) tap(13.5 + j * 0.2, 0.105)
    for (let t of [21.12, 27.4, 30.12, 34.2, 35.35, 36.5, 47.87]) tap(t, 0.18)
    for (let t of [41.9, 43.7, 45.5, 48.08]) bubble(t)
  } else {
    for (let t of [1.32, 2.36, 4.32, 6.34, 7.87, 10.82]) swipe(t)
    for (let j = 0; j < 7; j++) tap(4.52 + 0.19 * j, 0.11)
    tap(9.87, 0.2)
    bubble(10.08)
  }
  fs.writeFileSync('release/film/' + duration + '.f32', Buffer.from(mix.buffer))
}

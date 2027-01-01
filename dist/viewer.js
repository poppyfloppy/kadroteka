// Просмотр использует только картинку карточки. Подпись и ответ остаются на поле.
'use strict'

const inspectFrame = setupViewer()

function setupViewer() {
  const dialog = document.querySelector('#viewer')
  const stage = dialog.querySelector('#stage')
  const scale = dialog.querySelector('#scale')
  const plus = dialog.querySelector('#zoom-in')
  const minus = dialog.querySelector('#zoom-out')
  const prev = dialog.querySelector('#prev')
  const next = dialog.querySelector('#next')
  const pointers = new Map()
  const MAX_ZOOM = 5
  const STEP = 1.5
  const WHEEL_STEP = 1.15
  let index, art
  let zoom = 1
  let x = 0
  let y = 0

  function show(i) {
    const frames = document.querySelectorAll('.frame .art')
    index = (i + frames.length) % frames.length
    prev.disabled = next.disabled = frames.length < 2
    dialog.querySelector('#viewer-title').textContent = 'Кадр ' + (index + 1) + ' из ' + frames.length
    const source = frames[index]
    art = source.cloneNode()
    // Ячейки квадратного атласа имеют соотношение сторон 5:3.
    const ratio = source.naturalWidth ? source.naturalWidth / source.naturalHeight : 5 / 3
    art.style.setProperty('--ratio', ratio)
    if (source instanceof HTMLImageElement && !source.complete) {
      art.onload = function () {
        this.style.setProperty('--ratio', this.naturalWidth / this.naturalHeight)
        if (this === art) move(zoom)
      }
    }
    stage.replaceChildren(art)
    if (!dialog.open) dialog.showModal()
    pointers.clear()
    move(1)
  }

  // Не даём увести увеличенную фотографию за пределы окна.
  function bound(offset, image, viewport) {
    const limit = Math.max(0, (image * zoom - viewport) / 2)
    return Math.min(limit, Math.max(-limit, offset))
  }

  function move(value, from = { x: 0, y: 0 }, to = from) {
    const old = zoom
    zoom = Math.min(MAX_ZOOM, Math.max(1, value))
    x = bound(to.x + (x - from.x) * zoom / old, art.offsetWidth, stage.clientWidth)
    y = bound(to.y + (y - from.y) * zoom / old, art.offsetHeight, stage.clientHeight)
    art.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')'
    stage.classList.toggle('enlarged', zoom > 1)
    scale.textContent = Math.round(zoom * 100) + '%'
    minus.disabled = zoom === 1
    plus.disabled = zoom === MAX_ZOOM
  }

  function point(event) {
    const box = stage.getBoundingClientRect()
    return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 }
  }

  function gesture() {
    const [a, b = a] = pointers.values()
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) || 1 }
  }

  stage.onpointerdown = event => {
    if (event.button !== 0) return
    stage.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, point(event))
  }
  stage.onpointermove = event => {
    if (!pointers.has(event.pointerId)) return
    const from = gesture()
    pointers.set(event.pointerId, point(event))
    const to = gesture()
    move(zoom * to.distance / from.distance, from, to)
  }
  stage.onlostpointercapture = event => pointers.delete(event.pointerId)
  stage.onwheel = event => {
    if (!event.deltaY) return
    event.preventDefault()
    move(zoom * (event.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP), point(event))
  }
  plus.onclick = () => move(zoom * STEP)
  minus.onclick = () => move(zoom / STEP)
  scale.onclick = () => move(1)
  prev.onclick = () => show(index - 1)
  next.onclick = () => show(index + 1)
  dialog.onkeydown = event => {
    const button = { ArrowLeft: prev, ArrowRight: next, '+': plus, '=': plus, '-': minus, '0': scale }[event.key]
    if (!button || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    button.click()
  }
  dialog.onclose = () => {
    if (dialog.open) return
    stage.replaceChildren()
    art = null
    pointers.clear()
  }
  window.addEventListener('resize', () => {
    if (dialog.open) move(zoom)
  })
  return show
}

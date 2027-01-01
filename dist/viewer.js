// В просмотре берём исходный файл или ячейку атласа. Подпись и ответ остаются на поле.
'use strict'

const inspectFrame = setupViewer()

function setupViewer() {
  const dialog = document.querySelector('#viewer')
  const stage = dialog.querySelector('#stage')
  const scale = dialog.querySelector('#scale')
  const actual = dialog.querySelector('#actual-size')
  const dimensions = dialog.querySelector('#dimensions')
  const atlas = new Image()
  const plus = dialog.querySelector('#zoom-in')
  const minus = dialog.querySelector('#zoom-out')
  const prev = dialog.querySelector('#prev')
  const next = dialog.querySelector('#next')
  const pointers = new Map()
  const MAX_ZOOM = 5
  const STEP = 1.5
  const WHEEL_STEP = 1.15
  let index, art, photo
  let fit = 1
  let nativeZoom = 1
  let zoom = 1
  let lockNative = false
  let x = 0
  let y = 0

  async function show(i) {
    const frames = document.querySelectorAll('.frame .art')
    index = (i + frames.length) % frames.length
    prev.disabled = next.disabled = frames.length < 2
    dialog.querySelector('#viewer-title').textContent = 'Кадр ' + (index + 1) + ' из ' + frames.length
    const source = frames[index]
    const current = source.cloneNode()
    art = current
    photo = null
    stage.replaceChildren()
    dimensions.textContent = ''
    scale.textContent = '…'
    plus.disabled = minus.disabled = actual.disabled = true
    pointers.clear()
    if (!dialog.open) dialog.showModal()
    const image = source instanceof HTMLImageElement ? source : atlas
    try {
      if (image === atlas && !atlas.src) {
        // В автономном HTML фон содержит встроенный PNG.
        const url = getComputedStyle(source).backgroundImage.match(/^url\("(.+)"\)$/)
        if (!url) throw new Error('Нет атласа')
        atlas.src = url[1]
      }
      await image.decode()
    } catch {
      if (art === current) stage.textContent = 'Не удалось открыть кадр'
      return
    }
    // За время декодирования игрок мог перелистнуть кадр или закрыть окно.
    if (art !== current || !dialog.open) return
    photo = {
      width: Math.round(image.naturalWidth / (image === atlas ? COLUMNS : 1)),
      height: Math.round(image.naturalHeight / (image === atlas ? ROWS : 1)),
      vector: source.hasAttribute('data-vector'),
      tile: image === atlas,
    }
    displayPhoto()
  }

  function displayPhoto() {
    const { width, height, vector } = photo
    dimensions.textContent = vector ? 'SVG' : width + ' × ' + height
    dialog.style.setProperty('--photo-width', vector ? '' : width + 'px')
    dialog.style.setProperty('--photo-height', vector ? '' : height + 'px')
    actual.hidden = vector
    actual.disabled = false
    stage.replaceChildren(art)
    measure()
    resetView()
  }

  function measure() {
    const box = stage.getBoundingClientRect()
    fit = Math.min(box.width / photo.width, box.height / photo.height)
    if (!photo.vector) fit = Math.min(fit, 1)
    nativeZoom = photo.vector ? 1 : 1 / (fit * devicePixelRatio)
  }

  function resetView() {
    x = y = 0
    lockNative = false
    move(1)
  }

  function showNative() {
    move(nativeZoom)
    lockNative = true
  }

  function bound(offset, image, viewport) {
    const limit = Math.max(0, (image - viewport) / 2)
    return Math.min(limit, Math.max(-limit, offset))
  }

  function move(value, from = { x: 0, y: 0 }, to = from) {
    if (!photo) return
    const old = zoom
    const min = Math.min(1, nativeZoom)
    const max = Math.max(MAX_ZOOM, nativeZoom)
    zoom = Math.min(max, Math.max(min, value))
    if (zoom !== old) lockNative = false
    // Задаём размер оригинала сразу в конечных пикселях, без растягивания слоя.
    const snap = n => Math.round(n * devicePixelRatio) / devicePixelRatio
    const width = snap(photo.width * fit * zoom)
    const height = snap(photo.height * fit * zoom)
    const box = stage.getBoundingClientRect()
    x = bound(to.x + (x - from.x) * zoom / old, width, box.width)
    y = bound(to.y + (y - from.y) * zoom / old, height, box.height)
    art.style.width = width + 'px'
    art.style.height = height + 'px'
    // Высота атласа не делится на пять. Масштабируем его до округления высоты ячейки.
    if (photo.tile) art.style.backgroundSize = snap(atlas.naturalWidth * fit * zoom) + 'px ' +
      snap(atlas.naturalHeight * fit * zoom) + 'px'
    art.style.left = snap(box.left + (box.width - width) / 2 + x) - box.left + 'px'
    art.style.top = snap(box.top + (box.height - height) / 2 + y) - box.top + 'px'
    stage.classList.toggle('enlarged', width > box.width || height > box.height)
    scale.textContent = Math.round(zoom / nativeZoom * 100) + '%'
    actual.setAttribute('aria-pressed', zoom === nativeZoom)
    minus.disabled = zoom === min
    plus.disabled = zoom === max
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
  actual.onclick = showNative
  scale.onclick = resetView
  prev.onclick = () => show(index - 1)
  next.onclick = () => show(index + 1)
  document.addEventListener('keydown', event => {
    if (!dialog.open || event.ctrlKey || event.metaKey) return
    const button = { ArrowLeft: prev, ArrowRight: next, '+': plus, '=': plus, '-': minus, '0': scale }[event.key]
    if (!button) return
    event.preventDefault()
    button.click()
  })
  dialog.onclose = () => {
    if (dialog.open) return
    stage.replaceChildren()
    art = null
    photo = null
    pointers.clear()
  }
  window.addEventListener('resize', () => {
    if (!dialog.open || !photo) return
    measure()
    if (lockNative) showNative()
    else move(zoom)
  })
  return show
}

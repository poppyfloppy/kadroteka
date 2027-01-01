// Игра из распакованной папки и автономный HTML в Chrome без сети.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { demo } from '../dist/films.js'

async function openGame(t, entry = '../kadroteka.html', deviceScaleFactor = 1) {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const context = await browser.newContext({ offline: true, deviceScaleFactor })
  context.setDefaultTimeout(5000)
  const page = await context.newPage()
  await page.goto(new URL(entry, import.meta.url).href)
  await page.locator('.frame').first().waitFor()
  return page
}

test('Двойной клик по index.html в распакованной папке запускает раунд без сервера', async t => {
  const page = await openGame(t, '../index.html')
  const frames = page.locator('.frame')
  assert.equal(await frames.count(), demo.frames.length)
  await frames.nth(demo.frames.findIndex(frame => frame.film === 0)).click()
  assert.equal(await page.locator('#points').textContent(), '1')
})

function picture(width) {
  return {
    name: width + '.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="50"/>`),
  }
}

async function startCustom(page) {
  await page.click('#custom')
  await fillTest(page)
  await page.locator('#sets-dialog').waitFor({ state: 'hidden' })
}

async function fillTest(page, first = 'Море', last = 'Горы', twoFrames = false) {
  const names = page.locator('#groups .name')
  const inputs = page.locator('#groups input[type=file]')
  await names.first().fill(first)
  await names.last().fill(last)
  await inputs.first().setInputFiles(twoFrames ? picture(100) : [picture(100), picture(110)])
  await inputs.last().setInputFiles(picture(120))
  await page.click('#sets-form [type=submit]')
}

// Различаем тестовые файлы после перемешивания по их исходной ширине.
function frameWidths(page) {
  return page.locator('.frame img').evaluateAll(images =>
    Promise.all(images.map(async img => {
      await img.decode()
      return img.naturalWidth
    }))
  )
}

async function checkCustom(page, titles = ['Море', 'Горы']) {
  assert.deepEqual(await page.locator('.film-title').allTextContents(), titles)
  assert.deepEqual(await page.locator('.counter').allTextContents(), ['0/2', '0/1'])
  assert.equal(await page.locator('.frame').count(), 3)
  const widths = await frameWidths(page)
  assert.deepEqual(widths.toSorted((a, b) => a - b), [100, 110, 120])
  return widths
}

async function photoFolder(t) {
  const root = await mkdtemp(join(tmpdir(), 'Мои фильмы '))
  t.after(() => rm(root, { recursive: true, force: true }))
  for (const [path, width] of [
    ['Море/1.svg', 100], ['Море/Ещё/2.svg', 110], ['Горы/1.svg', 120],
    ['В корне.svg', 130], ['.Скрытая/1.svg', 140], ['Пустая/брак.jpg', 0],
  ]) {
    const file = join(root, path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, width ? picture(width).buffer : 'broken')
  }
  return root
}

async function importFolder(page, dir) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#choose-folder')])
  await chooser.setFiles(dir)
  await page.locator('#sets-dialog:not([inert]) #folder-status:not(:empty)').waitFor()
}

test('Папка даёт редактируемые названия и только пригодные кадры, пустой импорт сохраняет черновик', async t => {
  const page = await openGame(t, '../index.html')
  const root = await photoFolder(t)
  await page.click('#custom')
  await importFolder(page, root)
  const titles = page.locator('.name')
  assert.deepEqual(await titles.evaluateAll(inputs => inputs.map(i => i.value)), ['Горы', 'Море'])
  assert.equal(await page.locator('.thumbnail').count(), 3)
  await titles.first().fill('Вершины')
  await importFolder(page, join(root, 'Пустая'))
  await page.getByText(/нет подходящих/i).waitFor()
  await page.click('#sets-form [type=submit]')
  await page.locator('#sets-dialog').waitFor({ state: 'hidden' })
  await page.reload()
  await page.locator('.frame').first().waitFor()
  assert.deepEqual(await page.locator('.film-title').allTextContents(), ['Вершины', 'Море'])
  assert.deepEqual(await page.locator('.counter').allTextContents(), ['0/1', '0/2'])
  assert.deepEqual((await frameWidths(page)).toSorted((a, b) => a - b), [100, 110, 120])
})

test('Свои названия и кадры полностью заменяют демо до и после повторной игры', async t => {
  const page = await openGame(t, '../index.html')
  await startCustom(page)
  const widths = await checkCustom(page)
  const frames = page.locator('.frame')
  for (const width of [100, 110, 120]) await frames.nth(widths.indexOf(width)).click()
  await page.click('#results')
  assert.equal(await page.locator('#final-score').textContent(), '7')
  await page.click('#again')
  await checkCustom(page)
})

test('После перезагрузки открывается последний запущенный набор до явного возврата демо', async t => {
  const page = await openGame(t)
  await startCustom(page)
  await page.click('#custom')
  await page.locator('.name').first().fill('Лес')
  await page.click('#sets-form [type=submit]')
  await page.locator('#sets-dialog').waitFor({ state: 'hidden' })
  await page.reload()
  await page.locator('.frame').first().waitFor()
  await checkCustom(page, ['Лес', 'Горы'])
  await page.click('#custom')
  await page.locator('.thumbnail').nth(2).waitFor()
  assert.equal(await page.locator('.thumbnail').count(), 3)
  await page.click('#demo')
  await page.locator('#sets-dialog').waitFor({ state: 'hidden' })
  await page.reload()
  await page.locator('.frame').first().waitFor()
  assert.deepEqual(await page.locator('.film-title').allTextContents(), demo.titles)
  assert.equal(await page.locator('.thumbnail').count(), 0)
})

test('При временном запрете хранилища можно сыграть и удалить прежний набор после снятия запрета', async t => {
  const page = await openGame(t)
  await startCustom(page)
  await page.addInitScript(() => {
    const db = window.indexedDB
    Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true })
    window.allowStorage = () => Object.defineProperty(window, 'indexedDB', { value: db })
  })
  await page.reload()
  await startCustom(page)
  await checkCustom(page)
  assert.match(await page.locator('#storage-warning').innerText(), /до перезагрузки/)
  await page.evaluate(() => { window.allowStorage() })
  await page.click('#custom')
  await page.click('#demo')
  await page.locator('#sets-dialog').waitFor({ state: 'hidden' })
  const reopened = await page.context().newPage()
  await reopened.goto(page.url())
  await reopened.locator('.frame').first().waitFor()
  assert.deepEqual(await reopened.locator('.film-title').allTextContents(), demo.titles)
})

test('Лупа показывает отдельный кадр атласа, меняет масштаб и не отправляет ответ', async t => {
  const page = await openGame(t)
  const positions = await page.locator('.frame .art').evaluateAll(arts => arts.map(a => getComputedStyle(a).backgroundPosition))
  await page.locator('.inspect').first().click()
  const art = page.locator('#stage .art')
  assert.equal(await art.evaluate(el => getComputedStyle(el).backgroundPosition), positions[0])
  const normal = await art.boundingBox()
  assert.equal(normal.width, 418)
  assert.equal(await page.locator('#dimensions').textContent(), '418 × 251')
  for (let i = 0; i < 4; i++) await page.click('#zoom-in')
  assert.ok((await art.boundingBox()).width > normal.width)
  assert.ok(await page.isDisabled('#zoom-in'))
  // Когда кнопка выключается, браузер может снять фокус до следующей клавиши.
  await page.locator('#zoom-in').blur()
  await page.keyboard.press('ArrowRight')
  assert.equal(await art.evaluate(el => getComputedStyle(el).backgroundPosition), positions[1])
  assert.equal(await page.locator('#scale').innerText(), '100%')
  await page.keyboard.press('ArrowRight')
  assert.equal(await art.evaluate(el => getComputedStyle(el).backgroundPosition), positions[2])
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('#points').innerText(), '0')
  assert.equal(await page.locator('#matched').innerText(), '0')
  await page.locator('.frame').first().click()
  await page.locator('.inspect').first().click()
  await page.click('#viewer [data-close]')
  assert.equal(await page.locator('#points').innerText(), '1')
})

async function openStripes(page, width, height) {
  const png = await page.evaluate(([width, height]) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = 'black'
    for (let x = 0; x < canvas.width; x += 2) ctx.fillRect(x, 0, 1, canvas.height)
    return canvas.toDataURL().split(',')[1]
  }, [width, height])
  await page.click('#custom')
  await page.locator('.remove-group').last().click()
  await page.fill('.name', 'Полосы')
  await page.locator('#groups input[type=file]').setInputFiles({
    name: 'stripes.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
  })
  await page.click('#sets-form [type=submit]')
  await page.locator('img.art').waitFor()
  await page.click('.inspect')
  const photo = page.locator('#stage img')
  await photo.waitFor()
  return photo
}

test('Если фото помещается целиком, рамка лупы не уменьшает его', async t => {
  const page = await openGame(t)
  const photo = await openStripes(page, 800, 500)
  assert.equal((await photo.boundingBox()).width, 800)
  assert.equal(await page.locator('#scale').textContent(), '100%')
})

test('На экране 2× лупа показывает пиксели оригинала 1:1, включая фотографии крупнее пяти окон', async t => {
  const page = await openGame(t, '../kadroteka.html', 2)
  await page.setViewportSize({ width: 390, height: 844 })
  const photo = await openStripes(page, 4096, 1024)
  assert.equal(await page.locator('#scale').textContent(), '18%')
  await page.click('#actual-size')
  assert.equal((await photo.boundingBox()).width, 2048)
  assert.equal(await page.locator('#scale').textContent(), '100%')
  const shot = await page.locator('#stage').screenshot()
  const samples = await page.evaluate(async data => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image, -Math.floor(image.width / 2), -Math.floor(image.height / 2))
    return [...ctx.getImageData(0, 0, 64, 1).data].filter((_, i) => i % 4 === 0)
  }, shot.toString('base64'))
  assert.ok(samples.slice(1).every((value, i) => Math.abs(value - samples[i]) > 245))
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForFunction(() => {
    const box = document.querySelector('#stage img').getBoundingClientRect()
    return Math.abs(box.left + box.width / 2 - innerWidth / 2) < 1
  })
  assert.equal((await photo.boundingBox()).width, 2048)
  await page.click('#scale')
  assert.ok((await photo.boundingBox()).width < page.viewportSize().width)
})

test('В просмотре своей фотографии доступны приближение, перетаскивание и сброс', async t => {
  const page = await openGame(t, '../index.html')
  await startCustom(page)
  const src = await page.locator('.frame img').first().getAttribute('src')
  await page.locator('.inspect').first().click()
  const art = page.locator('#stage img')
  assert.equal(await art.getAttribute('src'), src)
  assert.equal(await page.locator('#actual-size').isVisible(), false)
  assert.equal(await page.locator('#dimensions').innerText(), 'SVG')
  await page.click('#zoom-in')
  const box = await art.boundingBox()
  await page.locator('#stage').dispatchEvent('wheel', { deltaX: 40, deltaY: 0 })
  assert.equal((await art.boundingBox()).width, box.width)
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y)
  await page.mouse.up()
  assert.ok((await art.boundingBox()).x > box.x)
  await page.click('#scale')
  assert.equal(await page.locator('#scale').innerText(), '100%')
})

async function beginPair(page) {
  await page.click('#pair')
  await page.fill('#first-player', 'Лера')
  await page.fill('#second-player', 'Илья')
  await page.click('#pair-form [type=submit]')
}

async function solve(page, order) {
  await page.click('#play-test')
  assert.equal(await page.locator('#custom').isVisible(), false)
  assert.equal(await page.locator('#reset').isVisible(), false)
  assert.equal(await page.locator('.thumbnail').count(), 0)
  const cards = page.locator('.frame')
  const widths = await frameWidths(page)
  for (const width of order) {
    assert.ok(widths.includes(width))
    await cards.nth(widths.indexOf(width)).click()
  }
  await page.click('#results')
}

test('Два своих теста, смена ролей и победа по точности с сохранением одиночного набора', async t => {
  const page = await openGame(t)
  await startCustom(page)
  await beginPair(page)
  const root = await photoFolder(t)
  await importFolder(page, root)
  await page.click('#sets-form [type=submit]')
  assert.match(await page.locator('#handoff-title').innerText(), /Илья/)
  await solve(page, [100, 120, 100, 110])
  assert.match(await page.locator('#score-list').innerText(), /75%/)
  await page.click('#pair-next')
  assert.equal(await page.locator('.thumbnail').count(), 0)
  await fillTest(page, 'Луна', 'Солнце', true)
  assert.match(await page.locator('#handoff-title').innerText(), /Лера/)
  await solve(page, [100, 120])
  assert.match(await page.locator('#pair-outcome').innerText(), /Лера/)
  assert.deepEqual(await page.locator('#score-list strong').allTextContents(), ['75%', '100%'])
  await page.click('#pair-next')
  await checkCustom(page)
  await page.reload()
  await page.locator('.frame').first().waitFor()
  await checkCustom(page)
})

test('При одинаковой точности наборы разного размера дают ничью', async t => {
  const page = await openGame(t, '../index.html')
  await beginPair(page)
  await fillTest(page)
  await solve(page, [100, 110, 120])
  await page.click('#pair-next')
  await fillTest(page, 'День', 'Ночь', true)
  await solve(page, [100, 120])
  assert.equal(await page.locator('#pair-outcome').innerText(), 'Ничья')
})

test('Первый угадывающий выигрывает при большей точности, даже если у него меньше баллов', async t => {
  const page = await openGame(t)
  await beginPair(page)
  await fillTest(page, 'День', 'Ночь', true)
  await solve(page, [100, 120])
  await page.click('#pair-next')
  const root = await photoFolder(t)
  await writeFile(join(root, 'Море', '3.svg'), picture(150).buffer)
  await importFolder(page, root)
  await page.click('#sets-form [type=submit]')
  await solve(page, [100, 120, 100, 110, 150])
  assert.match(await page.locator('#pair-outcome').innerText(), /Илья/)
})

test('На узком экране передача теста видна сразу, отмена матча возвращает начатый раунд', async t => {
  const page = await openGame(t)
  await page.setViewportSize({ width: 375, height: 660 })
  await page.locator('.frame').first().click()
  await beginPair(page)
  await importFolder(page, await photoFolder(t))
  const send = await page.locator('#sets-form [type=submit]').boundingBox()
  assert.ok(send.y + send.height <= page.viewportSize().height)
  await page.keyboard.press('Escape')
  await page.click('#quit-pair')
  assert.equal(await page.locator('#points').textContent(), '1')
  assert.equal(await page.locator('.frame:disabled').count(), 1)
  assert.equal(await page.locator('#custom').isVisible(), true)
})

test('Кадротека открывается без сети и показывает все разные участки атласа', async t => {
  const page = await openGame(t)
  assert.equal(await page.locator('.brand').textContent(), 'Кадротека')
  assert.match(await page.title(), /^Кадротека/)

  const tiles = page.locator('.frame .art')
  assert.equal(await tiles.count(), demo.frames.length)
  const atlas = await tiles.evaluateAll(async elements => {
    const styles = elements.map(element => getComputedStyle(element))
    const backgrounds = new Set(styles.map(style => style.backgroundImage))
    const positions = new Set(styles.map(style => style.backgroundPosition))
    const image = new Image()
    const url = styles[0].backgroundImage.match(/^url\("(.+)"\)$/)
    if (!url) throw new Error('У карточек отсутствует фоновая картинка')
    image.src = url[1]
    await image.decode()
    return { loaded: image.naturalWidth > 0, images: backgrounds.size, tiles: positions.size }
  })
  assert.deepEqual(atlas, { loaded: true, images: 1, tiles: demo.frames.length })
})

test('Закрытые вручную итоги не появляются повторно по таймеру', async t => {
  const page = await openGame(t)
  await page.clock.install()
  const order = demo.frames.map((_, i) => i).sort((i, j) => demo.frames[i].film - demo.frames[j].film)
  await page.evaluate(indices => {
    const cards = document.querySelectorAll('.frame')
    for (const i of indices) cards[i].click()
    document.querySelector('#results').click()
    document.querySelector('#end-dialog [data-close]').click()
  }, order)
  assert.equal(await page.locator('#final-score').textContent(), '25')
  await page.clock.fastForward(2000)
  assert.equal(await page.locator('#end-dialog').isVisible(), false)
})

test('Параллельная загрузка кадров не стирает предупреждение о повреждённом файле', async t => {
  const page = await openGame(t)
  await page.click('#custom')
  // Задерживаем первый файл, чтобы порядок завершения не зависел от скорости компьютера.
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode
    const wait = new Promise(resolve => { window.finishFirst = resolve })
    HTMLImageElement.prototype.decode = function () {
      HTMLImageElement.prototype.decode = decode
      return decode.call(this).then(() => wait)
    }
  })
  const inputs = page.locator('#groups input[type=file]')
  await inputs.first().setInputFiles('dist/images/mark.svg')
  await inputs.last().setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('bad') })
  await page.getByText(/bad\.png/).waitFor()
  await page.evaluate(() => window.finishFirst())
  await page.locator('.thumbnail').waitFor()
  assert.match(await page.locator('#set-message').textContent(), /bad\.png/)
})

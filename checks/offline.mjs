// Игра из распакованной папки и автономный HTML в Chrome без сети.
import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { demo } from '../dist/films.js'

async function openGame(t, entry = '../kadroteka.html') {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const context = await browser.newContext({ offline: true })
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

async function startCustom(page) {
  await page.click('#custom')
  const names = page.locator('#groups .name')
  const inputs = page.locator('#groups input[type=file]')
  const picture = width => ({
    name: width + '.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="50"/>`),
  })
  await names.first().fill('Море')
  await names.last().fill('Горы')
  await inputs.first().setInputFiles([picture(100), picture(110)])
  await inputs.last().setInputFiles(picture(120))
  await page.click('#sets-form [type=submit]')
  await page.locator('#sets-dialog').waitFor({ state: 'hidden' })
}

async function checkCustom(page, titles = ['Море', 'Горы']) {
  assert.deepEqual(await page.locator('.film-title').allTextContents(), titles)
  assert.deepEqual(await page.locator('.counter').allTextContents(), ['0/2', '0/1'])
  assert.equal(await page.locator('.frame').count(), 3)
  const widths = await page.locator('.frame img').evaluateAll(images =>
    Promise.all(images.map(async img => {
      await img.decode()
      return img.naturalWidth
    }))
  )
  assert.deepEqual(widths.toSorted((a, b) => a - b), [100, 110, 120])
  return widths
}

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

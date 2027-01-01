// Проверяем именно отрисованные стили автономной игры в Chrome без сети.
import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { demo } from '../dist/films.mjs'

async function openGame(t) {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true })
  page.setDefaultTimeout(5000)
  await page.goto(new URL('../kadroteka.html', import.meta.url).href)
  return page
}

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

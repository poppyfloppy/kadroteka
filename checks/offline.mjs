// Проверяем именно отрисованные стили автономной игры в Chrome без сети.
import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium } from 'playwright-core'
import { demo } from '../dist/films.mjs'

test('Кадротека открывается без сети и показывает все разные участки атласа', async t => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true })
  await page.goto(new URL('../kadroteka.html', import.meta.url).href)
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

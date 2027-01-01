// Экран раунда, обратная связь и результаты (SPEC.md).
'use strict'

const $ = selector => document.querySelector(selector)
const clone = selector => $(selector).content.firstElementChild.cloneNode(true)
const board = $('#board')
const films = $('#films')
const allIn = $('#all-in')
const plural = new Intl.PluralRules('ru')
const units = { one: 'балл', few: 'балла', many: 'баллов' }
const number = n => String(n).replace('-', '−')
const signed = n => n > 0 ? '+' + n : number(n)
const percent = accuracy => Number((accuracy * 100).toFixed(2)).toLocaleString('ru') + '%'
const answers = result => result.hits + ' из ' + result.attempts + ' с учётом ставок'
// Размеры встроенного атласа в ячейках.
const COLUMNS = 3
const ROWS = 5
// Более длинную полосу фильмов можно прокручивать.
const MAX_TABS = 5
const MAX_TITLE_LENGTH = 18
// При бонусе оставляем время прочесть вторую строку.
const FEEDBACK_MS = 800
const BONUS_MS = 1250
let game
let showResultTimer

function showStorageWarning(text) {
  const warning = $('#storage-warning')
  warning.hidden = !text
  warning.textContent = text
}

function start(set, shuffle = true) {
  const frames = shuffle ? shuffled(set.frames) : set.frames
  showRound(new Round({ titles: set.titles, frames }))
}

function showRound(set) {
  clearTimeout(showResultTimer)
  game = set
  const scrollable = set.titles.length > MAX_TABS || set.titles.some(title => title.length > MAX_TITLE_LENGTH)
  $('.chooser').classList.toggle('scrollable', scrollable)
  films.classList.toggle('five', !scrollable && set.titles.length === MAX_TABS)
  films.style.gridTemplateColumns = set.titles.length < MAX_TABS ? 'repeat(' + set.titles.length + ', minmax(0, 1fr))' : ''
  films.replaceChildren(...game.titles.map(createFilm))
  board.replaceChildren(...game.frames.map(createFrame))
  $('#total').textContent = game.frames.length
  $('#reset').disabled = false
  $('#announce').textContent = ''
  render()
  window.scrollTo(0, 0)
}

function createFilm(title, i) {
  const button = clone('#film-template')
  button.querySelector('.film-title').textContent = title
  button.onclick = () => {
    game.select(i)
    render()
    $('#announce').textContent = 'Выбран фильм «' + title + '»'
  }
  return button
}

function createFrame(frame, index) {
  const tile = clone('#frame-template')
  const button = tile.querySelector('.frame')
  const inspect = tile.querySelector('.inspect')
  inspect.setAttribute('aria-label', 'Рассмотреть кадр ' + (index + 1))
  inspect.onclick = () => inspectFrame(index)
  const art = button.querySelector('.art')
  if (frame.src) {
    const img = new Image()
    img.className = 'art'
    img.alt = ''
    img.src = frame.src
    art.replaceWith(img)
  } else {
    const x = 100 * (frame.tile % COLUMNS) / (COLUMNS - 1)
    const y = 100 * Math.floor(frame.tile / COLUMNS) / (ROWS - 1)
    art.style.setProperty('--position', x + '% ' + y + '%')
  }
  button.setAttribute('aria-label', frame.alt || 'Кадр ' + (index + 1))
  if (game.found.has(index)) markFound(button, game.titles[frame.film])
  button.onclick = () => choose(button, index)
  return tile
}

function showRates(selector, rates) {
  for (const badge of document.querySelectorAll(selector)) {
    badge.textContent = signed(rates[badge.dataset.rule])
  }
}

function renderBet() {
  allIn.hidden = game.finished
  allIn.setAttribute('aria-pressed', game.allIn)
  allIn.title = game.allIn ? 'Отменить ставку' : 'Следующий ответ учитывается дважды'
  const rates = game.rates
  showRates('.legend [data-rule]', rates)
  let instruction = 'Выбери фильм и отметь его кадры.'
  if (game.finished) instruction = 'Все кадры на своих местах.'
  else if (game.allIn) instruction = 'За кадр ' + signed(rates.hit) + ' или ' + signed(rates.miss) + '. Ответ идёт за два.'
  $('#instruction').textContent = instruction
}

function render() {
  $('#points').textContent = number(game.score)
  $('#unit').textContent = units[plural.select(game.score)]
  $('#matched').textContent = game.found.size
  $('#results').hidden = !game.finished
  renderBet()
  game.titles.forEach((title, i) => {
    const button = films.children[i]
    button.disabled = game.complete(i)
    button.setAttribute('aria-pressed', !game.finished && i === game.active)
    button.querySelector('.counter').textContent = game.counts[i] + '/' + game.totals[i]
    button.setAttribute('aria-label', title + ', найдено ' + game.counts[i] + ' из ' + game.totals[i])
  })
  if (!game.finished && films.scrollWidth > films.clientWidth) revealActive()
}

function revealActive() {
  const button = films.children[game.active]
  const left = button.offsetLeft - films.offsetLeft
  const right = left + button.offsetWidth
  if (left < films.scrollLeft) films.scrollLeft = left
  if (right > films.scrollLeft + films.clientWidth) films.scrollLeft = right - films.clientWidth
}

function markFound(button, title) {
  button.disabled = true
  button.querySelector('.caption span').textContent = title
  button.setAttribute('aria-label', 'Найдено. ' + title)
}

function choose(button, index) {
  const change = game.pick(index)
  if (!change) return
  const title = game.titles[change.film]
  if (change.points > 0) markFound(button, title)
  feedback(button, change)
  render()
  const next = change.bonus && !game.finished ? ' Теперь «' + game.titles[game.active] + '».' : ''
  const outcome = change.points < 0 ? 'Ошибка.' : change.bonus ? 'Фильм собран!' : 'Верно!'
  $('#announce').textContent = outcome + ' ' + signed(change.points) + '. Счёт ' + game.score + '.' + next
  if (game.finished) showResultTimer = setTimeout(showResult, BONUS_MS)
}

function feedback(button, { points, bonus }) {
  const wrong = points < 0
  const duration = bonus ? BONUS_MS : FEEDBACK_MS
  button.querySelector('.flash')?.remove()
  button.classList.toggle('wrong', wrong)
  const flash = document.createElement('span')
  flash.style.setProperty('--duration', duration + 'ms')
  flash.className = 'flash ' + (wrong ? 'miss' : 'hit')
  flash.setAttribute('aria-hidden', 'true')
  flash.textContent = signed(points - bonus)
  if (bonus) {
    const label = document.createElement('small')
    label.className = 'bonus'
    label.textContent = signed(bonus) + ' за весь фильм'
    flash.append(label)
  }
  button.append(flash)
  setTimeout(() => {
    if (!flash.isConnected) return
    button.classList.remove('wrong')
    flash.remove()
  }, duration)
}

function showResult() {
  if (!game.finished || $('dialog[open]')) return
  clearTimeout(showResultTimer)
  if (pairMatch) return showPairResult()
  $('#final-score').textContent = number(game.score)
  $('#max-score').textContent = game.maxScore
  $('#final-accuracy').textContent = 'Точность ' + percent(game.accuracy) + ' · ' + answers(game)
  $('#earned').textContent = signed(game.earned)
  $('#lost').textContent = signed(game.lost)
  $('#bonuses').textContent = signed(game.bonus)
  $('#end-dialog').showModal()
}

function replay() {
  $('dialog[open]')?.close()
  start(game)
}

for (const close of document.querySelectorAll('[data-close]')) {
  close.onclick = () => close.closest('dialog').close()
}
showRates('.rules [data-rule]', POINTS)
allIn.onclick = () => {
  game.toggleAllIn()
  renderBet()
}
$('#reset').onclick = () => {
  if (game.finished || (!game.found.size && !game.errors)) replay()
  else $('#reset-dialog').showModal()
}
$('#confirm-reset').onclick = replay
$('#again').onclick = replay
$('#results').onclick = showResult
$('#help').onclick = () => $('#help-dialog').showModal()
setupSets(start, demo).then(setupPair)

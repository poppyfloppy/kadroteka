// Два встречных теста на одном устройстве. Одиночная игра ждёт в памяти.
'use strict'

let pairMatch = null

function setupPair() {
  const pair = $('#pair')
  pair.disabled = decoding > 0
  pair.onclick = () => pairMatch ? askToQuit() : $('#pair-dialog').showModal()
  $('#pair-form').onsubmit = beginMatch
  $('#pair-form').oninput = () => $('#second-player').setCustomValidity('')
  $('#play-test').onclick = () => {
    $('#handoff').close()
    $('#turn').textContent = roundLabel() + ' · ' + pairMatch.player
    start(pairMatch.test)
  }
  for (const button of document.querySelectorAll('.leave')) button.onclick = askToQuit
  for (const dialog of [$('#handoff'), $('#pair-results')]) {
    dialog.oncancel = event => {
      event.preventDefault()
      if (pairMatch.scores.length === 2) endMatch()
      else askToQuit()
    }
  }
  $('#quit-pair').onclick = endMatch
}

function askToQuit() {
  $('#quit-dialog').showModal()
}

function beginMatch(event) {
  event.preventDefault()
  const names = [...event.target.querySelectorAll('input')].map(input => input.value.trim() || input.placeholder)
  if (names[0].toLowerCase() === names[1].toLowerCase()) {
    $('#second-player').setCustomValidity('Укажите разные имена.')
    $('#second-player').reportValidity()
    return
  }
  clearTimeout(showResultTimer)
  pairMatch = { author: names[0], player: names[1], scores: [], solo: game, draft: editorCollection() }
  $('#pair-dialog').close()
  document.body.classList.add('in-pair')
  $('#pair span').textContent = 'Выйти'
  form.querySelector('[type=submit]').textContent = 'Передать тест'
  prepareTest()
}

function roundLabel() {
  return 'Раунд ' + (pairMatch.scores.length + 1) + ' из 2'
}

function prepareTest() {
  resetEditor()
  $('#sets-title').textContent = roundLabel()
  $('#pair-prompt').textContent = pairMatch.author + ', подготовь тест. Угадывать будет ' + pairMatch.player + '.'
  panel.showModal()
  panel.scrollTop = 0
}

function passTest(collection) {
  pairMatch.test = createSet(collection)
  panel.close()
  clearEditor()
  $('#handoff-number').textContent = roundLabel()
  $('#handoff-title').textContent = 'Играет ' + pairMatch.player
  $('#handoff').showModal()
}

function releaseTest() {
  if (!pairMatch.test) return
  for (const frame of pairMatch.test.frames) URL.revokeObjectURL(frame.src)
  pairMatch.test = null
}

function swapRoles() {
  $('#pair-results').close()
  releaseTest()
  const first = pairMatch.author
  pairMatch.author = pairMatch.player
  pairMatch.player = first
  prepareTest()
}

function scoreRow(result) {
  const row = clone('#score-template')
  row.querySelector('b').textContent = result.player
  row.querySelector('strong').textContent = percent(result.accuracy)
  row.querySelector('.fineprint').textContent = number(result.score) + ' ' + units[plural.select(result.score)] +
    ' · Кадров ' + result.found + ' · Ошибок ' + result.errors + '\nВерно ' + answers(result)
  return row
}

function showPairResult() {
  const { player, scores } = pairMatch
  const { score, accuracy, hits, errors, attempts } = game
  scores.push({ player, score, accuracy, hits, errors, attempts, found: game.found.size })
  const [first, second] = scores
  let title = 'Первый раунд пройден'
  if (second) {
    const best = first.accuracy > second.accuracy ? first : second
    title = first.accuracy === second.accuracy ? 'Ничья' : 'Выигрывает ' + best.player
  }
  $('#pair-outcome').textContent = title
  $('#score-list').replaceChildren(...scores.map(scoreRow))
  $('#pair-summary').textContent = second
    ? 'При подсчёте точности «Ва-банк» идёт за два ответа. Бонусы за фильмы дают только баллы.'
    : player + ', теперь твоя очередь подготовить тест.'
  $('#pair-next').textContent = second ? 'К одиночной игре' : 'Подготовить ответный тест'
  $('#pair-next').onclick = second ? endMatch : swapRoles
  $('#pair-results .leave').hidden = Boolean(second)
  $('#pair-results').showModal()
}

function endMatch() {
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close()
  releaseTest()
  document.body.classList.remove('in-pair')
  $('#pair span').textContent = 'На двоих'
  $('#sets-title').textContent = 'Свой набор'
  form.querySelector('[type=submit]').textContent = 'Начать игру'
  clearEditor()
  for (const { title, files } of pairMatch.draft) addFilm(title, files)
  showRound(pairMatch.solo)
  pairMatch = null
}

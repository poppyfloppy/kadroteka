// Редактор своего набора. Картинки остаются на устройстве игрока.
'use strict'
const panel = document.querySelector('#sets-dialog')
const groups = panel.querySelector('#groups')
const message = panel.querySelector('#set-message')
const form = panel.querySelector('form')
const demoButton = panel.querySelector('#demo')
const warning = document.querySelector('#storage-warning')
const rows = new Map()
const skipped = []
let activeURLs = []
let decoding = 0
let hasSavedSet = false

async function setupSets(start, demo) {
  const custom = document.querySelector('#custom')
  custom.onclick = () => {
    panel.querySelector('#remove-hint').hidden = !hasSavedSet
    panel.showModal()
  }
  panel.oncancel = event => {
    if (panel.inert) event.preventDefault()
  }
  panel.querySelector('#add-film').onclick = () => addFilm().focus()
  demoButton.onclick = () => returnToDemo(start, demo)
  form.onsubmit = event => {
    event.preventDefault()
    if (!decoding) startFromEditor(start)
  }

  let saved
  try {
    saved = await localSet.load()
  } catch {
    warn('Браузер не дал прочитать сохранённый набор.')
  }
  if (saved) {
    hasSavedSet = true
    for (const { title, files } of saved) addFilm(title, files)
    playCustom(saved, start)
  } else {
    resetEditor()
    start(demo, false)
  }
  custom.disabled = false
}

function resetEditor() {
  for (const row of rows.keys()) removeFilm(row)
  addFilm()
  addFilm()
}

async function returnToDemo(start, demo) {
  try {
    if (hasSavedSet) await saveChanges(localSet.remove)
  } catch {
    message.textContent = 'Не удалось удалить набор. Попробуй ещё раз.'
    return
  }
  hasSavedSet = false
  cleanup()
  warn('')
  resetEditor()
  panel.close()
  start(demo)
}

async function startFromEditor(start) {
  const collection = [...rows].map(([row, files]) => ({
    title: row.querySelector('.name').value.trim(),
    files: [...files.values()],
  }))
  const problem = validate(collection)
  if (problem) {
    message.textContent = problem
    return
  }
  try {
    await saveChanges(() => localSet.save(collection))
    hasSavedSet = true
    warn('')
  } catch {
    warn('Не удалось сохранить набор. Эти кадры доступны только до перезагрузки.')
  }
  panel.close()
  playCustom(collection, start)
}

function warn(text) {
  warning.hidden = !text
  warning.textContent = text
}

async function saveChanges(operation) {
  panel.inert = true
  message.textContent = 'Сохранение…'
  try {
    await operation()
  } finally {
    panel.inert = false
    message.textContent = ''
  }
}

function playCustom(collection, start) {
  cleanup()
  const titles = collection.map(group => group.title)
  const frames = collection.flatMap(({ files }, film) =>
    files.map(file => ({ film, src: URL.createObjectURL(file) }))
  )
  activeURLs = frames.map(frame => frame.src)
  demoButton.hidden = false
  start({ titles, frames })
}

function validate(collection) {
  const titles = collection.map(group => group.title)
  if (titles.includes('')) return 'Впиши названия всех фильмов.'
  const names = new Set(titles.map(title => title.toLocaleLowerCase('ru')))
  if (names.size !== titles.length) return 'Названия фильмов должны отличаться.'
  const empty = collection.find(group => !group.files.length)
  if (empty) return 'Добавь кадры для фильма «' + empty.title + '».'
}

// Файлы черновика и раунда имеют отдельные URL, чтобы правка не меняла текущую игру.
function cleanup() {
  activeURLs.forEach(url => URL.revokeObjectURL(url))
  activeURLs = []
  demoButton.hidden = true
  message.textContent = ''
}

function addFilm(title = '', savedFiles = []) {
  const row = document.querySelector('#group-template').content.firstElementChild.cloneNode(true)
  const picker = row.querySelector('[type=file]')
  rows.set(row, new Map())
  row.querySelector('.name').value = title
  row.querySelector('.files').onclick = () => picker.click()
  picker.onchange = () => {
    const files = [...picker.files]
    picker.value = ''
    addPictures(row, files)
  }
  row.querySelector('.remove-group').onclick = () => removeFilm(row)
  groups.append(row)
  refreshGroups()
  if (savedFiles.length) addPictures(row, savedFiles)
  return row.querySelector('.name')
}

function removeFilm(row) {
  for (const url of rows.get(row).keys()) URL.revokeObjectURL(url)
  rows.delete(row)
  row.remove()
  refreshGroups()
}

function refreshGroups() {
  message.textContent = ''
  for (const row of rows.keys()) {
    row.querySelector('.remove-group').disabled = rows.size === 1
  }
}

async function addPictures(row, files) {
  // Предупреждения для пересекающихся загрузок выводим вместе.
  if (!decoding) {
    skipped.length = 0
    message.textContent = 'Загрузка кадров…'
  }
  decoding++
  form.querySelector('[type=submit]').disabled = true
  for (const file of files) {
    if (!rows.has(row)) break
    if (!await addPicture(row, file)) skipped.push(file.name)
  }
  decoding--
  if (skipped.length) message.textContent = 'Не удалось открыть файлы — ' + skipped.join(', ')
  else if (!decoding) message.textContent = ''
  form.querySelector('[type=submit]').disabled = decoding > 0
}

async function addPicture(row, file) {
  // Для decode() ещё не вставленная миниатюра должна принадлежать активному документу.
  const template = document.querySelector('#thumb-template')
  const button = document.importNode(template.content.firstElementChild, true)
  const img = button.querySelector('img')
  const url = URL.createObjectURL(file)
  img.src = url
  try {
    await img.decode()
  } catch {
    URL.revokeObjectURL(url)
    return false
  }
  if (!rows.has(row)) {
    URL.revokeObjectURL(url)
    return true
  }
  rows.get(row).set(url, file)
  button.setAttribute('aria-label', 'Убрать ' + file.name)
  button.onclick = () => {
    rows.get(row).delete(url)
    URL.revokeObjectURL(url)
    button.remove()
  }
  row.querySelector('.previews').append(button)
  return true
}

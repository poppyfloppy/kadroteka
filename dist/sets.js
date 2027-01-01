// Редактор своего набора. Картинки остаются на устройстве игрока.
'use strict'
const panel = document.querySelector('#sets-dialog')
const groups = panel.querySelector('#groups')
const message = panel.querySelector('#set-message')
const form = panel.querySelector('form')
const demoButton = panel.querySelector('#demo')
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
    if (panel.inert || pairMatch) event.preventDefault()
    if (pairMatch && !panel.inert) askToQuit()
  }
  panel.querySelector('[data-close]').onclick = () => pairMatch ? askToQuit() : panel.close()
  panel.querySelector('#add-film').onclick = () => addFilm().querySelector('.name').focus()
  setupFolder()
  demoButton.onclick = () => returnToDemo(start, demo)
  form.onsubmit = event => {
    event.preventDefault()
    if (!decoding) startFromEditor(start)
  }

  let saved
  try {
    saved = await localSet.load()
  } catch {
    showStorageWarning('Не удалось прочитать сохранённый набор.')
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

function clearEditor() {
  for (const row of rows.keys()) removeFilm(row)
  panel.querySelector('#folder-status').textContent = ''
}

function resetEditor() {
  clearEditor()
  addFilm()
  addFilm()
}

async function returnToDemo(start, demo) {
  try {
    await saveChanges(localSet.remove)
  } catch {
    if (hasSavedSet) {
      message.textContent = 'Не удалось удалить набор. Попробуй ещё раз.'
      return
    }
    showStorageWarning('После перезагрузки может вернуться старый набор.')
  }
  hasSavedSet = false
  cleanup()
  resetEditor()
  panel.close()
  start(demo)
}

function editorCollection() {
  return [...rows].map(([row, files]) => ({
    title: row.querySelector('.name').value.trim(),
    files: [...files.values()],
  }))
}

async function startFromEditor(start) {
  const collection = editorCollection()
  const problem = validate(collection)
  if (problem) {
    message.textContent = problem
    return
  }
  if (pairMatch) return passTest(collection)
  try {
    await saveChanges(() => localSet.save(collection))
    hasSavedSet = true
  } catch {
    showStorageWarning('Не удалось сохранить набор. Эти кадры доступны только до перезагрузки.')
  }
  panel.close()
  playCustom(collection, start)
}

async function saveChanges(operation) {
  panel.inert = true
  message.textContent = 'Сохранение…'
  try {
    await operation()
    showStorageWarning('')
  } finally {
    panel.inert = false
    message.textContent = ''
  }
}

function createSet(collection) {
  const titles = collection.map(group => group.title)
  const frames = collection.flatMap(({ files }, film) =>
    files.map(file => ({ film, src: URL.createObjectURL(file), vector: file.type === 'image/svg+xml' }))
  )
  return { titles, frames }
}

function playCustom(collection, start) {
  cleanup()
  const set = createSet(collection)
  activeURLs = set.frames.map(frame => frame.src)
  demoButton.hidden = false
  start(set)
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
  return row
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
  setLoading(true)
  for (const file of files) {
    if (!rows.has(row)) break
    const preview = await readPicture(file)
    if (!preview) skipped.push(file.name)
    else if (rows.has(row)) addPicture(row, preview)
    else URL.revokeObjectURL(preview.url)
  }
  decoding--
  if (skipped.length) message.textContent = 'Не удалось открыть файлы — ' + skipped.join(', ')
  else if (!decoding) message.textContent = ''
  setLoading(decoding > 0)
}

function setLoading(busy) {
  form.querySelector('[type=submit]').disabled = busy
  panel.querySelector('#choose-folder').disabled = busy
  document.querySelector('#pair').disabled = busy
}

async function readPicture(file) {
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
    return null
  }
  return { button, file, url }
}

function addPicture(row, { button, file, url }) {
  rows.get(row).set(url, file)
  button.setAttribute('aria-label', 'Убрать ' + file.name)
  button.onclick = () => {
    rows.get(row).delete(url)
    URL.revokeObjectURL(url)
    button.remove()
  }
  row.querySelector('.previews').append(button)
}

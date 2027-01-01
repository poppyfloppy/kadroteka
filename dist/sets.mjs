// Редактор временного набора. Выбранные файлы не покидают вкладку.
const panel = document.querySelector('#sets-dialog')
const groups = panel.querySelector('#groups')
const message = panel.querySelector('#set-message')
const form = panel.querySelector('form')
const demoButton = panel.querySelector('#demo')
const rows = new Map()
const skipped = []
let activeURLs = []
let decoding = 0

export function setupSets(start, demo) {
  document.querySelector('#custom').onclick = () => panel.showModal()
  panel.querySelector('#add-film').onclick = () => addFilm().focus()
  demoButton.onclick = () => {
    cleanup()
    panel.close()
    start(demo)
  }
  form.onsubmit = event => {
    event.preventDefault()
    if (decoding) return
    const titles = [...rows.keys()].map(row => row.querySelector('.name').value.trim())
    const problem = validate(titles)
    if (problem) {
      message.textContent = problem
      return
    }
    cleanup()
    const frames = [...rows.values()].flatMap((files, film) =>
      [...files.values()].map(file => ({ film, src: URL.createObjectURL(file) }))
    )
    activeURLs = frames.map(frame => frame.src)
    demoButton.hidden = false
    panel.close()
    start({ titles, frames })
  }
  addFilm()
  addFilm()
}

function validate(titles) {
  if (titles.includes('')) return 'Впиши названия всех фильмов.'
  const names = new Set(titles.map(title => title.toLocaleLowerCase('ru')))
  if (names.size !== titles.length) return 'Названия фильмов должны отличаться.'
  const emptyIndex = [...rows.values()].findIndex(files => !files.size)
  if (emptyIndex >= 0) return 'Добавь кадры для фильма «' + titles[emptyIndex] + '».'
}

// Файлы черновика и раунда имеют отдельные URL, чтобы правка не меняла текущую игру.
function cleanup() {
  activeURLs.forEach(url => URL.revokeObjectURL(url))
  activeURLs = []
  demoButton.hidden = true
  message.textContent = ''
}

function addFilm() {
  const row = document.querySelector('#group-template').content.firstElementChild.cloneNode(true)
  const picker = row.querySelector('[type=file]')
  rows.set(row, new Map())
  row.querySelector('.files').onclick = () => picker.click()
  picker.onchange = () => {
    const files = [...picker.files]
    picker.value = ''
    addPictures(row, files)
  }
  row.querySelector('.remove-group').onclick = () => {
    for (const url of rows.get(row).keys()) URL.revokeObjectURL(url)
    rows.delete(row)
    row.remove()
    refreshGroups()
  }
  groups.append(row)
  refreshGroups()
  return row.querySelector('.name')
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

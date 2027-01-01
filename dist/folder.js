// Импорт теста из папки. До проверки снимков сохраняем текущий черновик.
'use strict'

function setupFolder() {
  const input = panel.querySelector('#folder-input')
  panel.querySelector('#folder-import').hidden = !('webkitdirectory' in input)
  panel.querySelector('#choose-folder').onclick = () => input.click()
  input.onchange = async () => {
    const files = [...input.files]
    input.value = ''
    if (!files.length) return
    const status = panel.querySelector('#folder-status')
    status.classList.remove('problem')
    status.textContent = 'Читаю папку…'
    panel.inert = true
    try {
      const { movies, count } = await readFolder(files)
      status.classList.toggle('problem', !movies.size)
      if (!movies.size) {
        status.textContent = 'Нет подходящих кадров. Выбери общую папку с подпапками фильмов.'
        return
      }
      clearEditor()
      for (const [title, previews] of movies) {
        const row = addFilm(title)
        for (const preview of previews) addPicture(row, preview)
      }
      status.textContent = 'Фильмов ' + movies.size + ' · Кадров ' + count
      if (files.length > count) status.textContent += ' · Пропущено ' + (files.length - count)
    } finally {
      panel.inert = false
      message.textContent = ''
    }
  }
}

async function readFolder(files) {
  const movies = new Map()
  let count = 0
  files.sort((a, b) => a.webkitRelativePath.localeCompare(b.webkitRelativePath, 'ru', { numeric: true }))
  for (const file of files) {
    const parts = file.webkitRelativePath.split('/')
    // Первый уровень под корнем определяет фильм и для более глубоких подпапок.
    if (parts.length < 3 || parts.slice(1).some(part => part.startsWith('.') || part === '__MACOSX')) continue
    if (file.type && !file.type.startsWith('image/')) continue
    const title = parts[1].trim()
    if (!title) continue
    const preview = await readPicture(file)
    if (!preview) continue
    if (!movies.has(title)) movies.set(title, [])
    movies.get(title).push(preview)
    count++
  }
  return { movies, count }
}

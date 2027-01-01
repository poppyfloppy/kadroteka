// IndexedDB хранит сами файлы. Адреса blob: перестают работать при перезагрузке.
'use strict'

// У разных распакованных копий игры в одном браузере должны быть свои наборы.
const setKey = location.pathname.replace(/\/index\.html$/, '/')
const localSet = {
  load: () => withSets('readonly', store => store.get(setKey)),
  save: films => withSets('readwrite', store => store.put(films, setKey)),
  remove: () => withSets('readwrite', store => store.delete(setKey)),
}

function withSets(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('kadroteka')
    open.onupgradeneeded = () => open.result.createObjectStore('sets')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('sets', mode)
        const request = run(tx.objectStore('sets'))
        // Успех отдельного запроса ещё не гарантирует запись на диск.
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

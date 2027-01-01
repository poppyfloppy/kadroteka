// Локальный запуск готового сайта из dist, только на этом компьютере.
import { createReadStream, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const host = '127.0.0.1'
const port = 8080
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
}

// Запросы могут выбирать только файлы из каталога игры.
const files = new Map()
for (const name of readdirSync(root, { recursive: true })) {
  const type = types[extname(name).toLowerCase()]
  if (!type) continue
  const url = '/' + name.split(sep).map(encodeURIComponent).join('/')
  files.set(url, { path: join(root, name), type })
}

const server = createServer((request, response) => {
  const url = request.url.split('?')[0]
  const file = files.get(url === '/' ? '/index.html' : url)
  if (!file) return response.writeHead(404).end()
  response.setHeader('Content-Type', file.type)
  const stream = createReadStream(file.path)
  stream.on('error', () => response.destroy())
  stream.pipe(response)
})

server.on('listening', () => console.log('Кадротека открывается по адресу http://' + host + ':' + server.address().port + '/'))
server.once('error', error => {
  if (error.code !== 'EADDRINUSE') throw error
  server.listen(0, host)
})
server.listen(port, host)

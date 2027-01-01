// Объединяет статические файлы игры с демонстрационным набором в один HTML.
import { readFileSync, writeFileSync } from 'node:fs'

const source = new URL('../dist/', import.meta.url)
const output = new URL('../kadroteka.html', import.meta.url)
const modules = ['round.mjs', 'films.mjs', 'sets.mjs', 'main.mjs']
const types = { woff2: 'font/woff2', png: 'image/png', svg: 'image/svg+xml' }

function text(path) {
  return readFileSync(new URL(path, source), 'utf8')
}

function embedded(path) {
  const mime = types[path.split('.').pop()]
  if (!mime) throw new Error('Неизвестный тип файла ' + path)
  return 'data:' + mime + ';base64,' + readFileSync(new URL(path, source), 'base64')
}

// В автономной версии все модули выполняются в общей области видимости.
function inlineModule(path) {
  return text(path).replace(/^import .*$/gm, '').replace(/^export /gm, '')
}

const js = modules.map(inlineModule).join('\n')
const css = text('style.css').replace(/url\(([^)]+)\)/g, (_, path) => 'url(' + embedded(path) + ')')
const html = text('index.html')
  .replaceAll('images/mark.svg', embedded('images/mark.svg'))
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>\n' + css + '\n</style>')
  .replace('<script type="module" src="main.mjs"></script>', () => '<script type="module">\n' + js + '\n</script>')
  .replace('</html>', () => '<!--\n' + text('fonts/Manrope-LICENSE.txt') + '\n-->\n</html>')

writeFileSync(output, html)

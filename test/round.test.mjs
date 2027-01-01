import test from 'node:test'
import assert from 'node:assert/strict'
import { Round, shuffled } from '../dist/round.js'
import { demo } from '../dist/films.js'

const set = {
  titles: ['А', 'Б', 'В'],
  frames: [0, 1, 0, 2, 2, 2].map(film => ({ film })),
}

test('У фильма может быть своё число кадров', () => {
  const game = new Round(set)
  assert.deepEqual(game.totals, [2, 1, 3])
  assert.equal(game.active, 0)
  assert.equal(game.maxScore, 18)
})

test('Правильный кадр даёт балл только один раз', () => {
  const game = new Round(set)
  assert.equal(game.pick(0).points, 1)
  assert.equal(game.pick(0), null)
  game.select(1)
  assert.equal(game.pick(0), null)
  assert.deepEqual(game.counts, [1, 0, 0])
  assert.equal(game.score, 1)
})

test('Ошибка даёт −1, тот же кадр остаётся доступным для правильного фильма', () => {
  const game = new Round(set)
  assert.equal(game.pick(1).points, -1)
  assert.equal(game.score, -1)
  assert.equal(game.found.size, 0)
  assert.equal(game.errors, 1)
  game.select(1)
  assert.equal(game.pick(1).points, 3)
  assert.equal(game.score, 2)
})

test('Ва-банк удваивает вес одного ответа, найденный кадр не тратит ставку', () => {
  const game = new Round(set)
  game.toggleAllIn()
  assert.equal(game.pick(1).points, -2)
  assert.equal(game.pick(1).points, -1)
  assert.equal(game.errors, 3)
  assert.equal(game.lost, -3)
  assert.equal(game.score, -3)

  assert.equal(game.pick(0).points, 1)
  game.toggleAllIn()
  assert.equal(game.pick(0), null)
  game.select(2)
  assert.equal(game.pick(3).points, 2)
  assert.equal(game.pick(4).points, 1)
  assert.equal(game.earned, 4)
  assert.equal(game.score, 1)
  assert.equal(game.found.size, 3)
  assert.equal(game.accuracy, 4 / 7)
})

test('Ва-банк удваивает баллы за кадр и сохраняет один бонус за фильм', () => {
  const game = new Round(set)
  for (const index of [0, 2, 1, 3, 4, 5]) {
    game.toggleAllIn()
    const change = game.pick(index)
    assert.equal(change.points, change.bonus ? 4 : 2)
  }
  assert.equal(game.bonus, 6)
  assert.equal(game.score, game.maxScore)
  game.toggleAllIn()
  assert.equal(game.allIn, false)
})

test('Прогресс частично собранного фильма сохраняется, завершённый пропускается', () => {
  const game = new Round(set)
  game.pick(0)
  game.select(1)
  game.pick(1)
  assert.equal(game.active, 2)
  game.select(0)
  assert.equal(game.pick(2).points, 3)
  assert.equal(game.active, 2)
  game.select(1)
  assert.equal(game.active, 2)
  assert.equal(game.score, 7)
})

test('Точность учитывает ошибки, но не бонусы и не повторные нажатия на найденное', () => {
  const game = new Round(set)
  assert.equal(game.accuracy, 0)
  game.pick(1)
  game.pick(0)
  game.pick(0)
  game.pick(2)
  assert.equal(game.accuracy, 2 / 3)
  const other = new Round(set)
  other.pick(2)
  other.pick(0)
  other.pick(1)
  other.pick(3)
  other.pick(3)
  assert.equal(other.accuracy, 1)
})

test('Переход от последнего фильма к первому и единственный бонус за каждый', () => {
  const game = new Round(set)
  game.select(2)
  for (const frame of [3, 4, 5]) game.pick(frame)
  assert.equal(game.active, 0)
  for (const frame of [0, 2, 1]) game.pick(frame)
  assert.equal(game.finished, true)
  assert.equal(game.pick(1), null)
  assert.equal(game.score, 12)
})

test('В демонстрации ровно 15 разных кадров и 5 бонусов', () => {
  const game = new Round(demo)
  assert.equal(new Set(demo.frames.map(frame => frame.tile)).size, 15)
  assert.deepEqual(game.totals, [3, 3, 3, 3, 3])
  demo.frames.forEach(({ film }, i) => {
    game.select(film)
    game.pick(i)
  })
  assert.equal(game.finished, true)
  assert.equal(game.score, 25)
  assert.equal(game.maxScore, 40)
})

test('Перемешивание сохраняет все связи и оставляет исходный массив без изменений', () => {
  const original = structuredClone(demo.frames)
  const mixed = shuffled(demo.frames)
  assert.deepEqual(new Set(mixed), new Set(demo.frames))
  assert.notDeepEqual(mixed, demo.frames)
  assert.deepEqual(demo.frames, original)
  assert.deepEqual(shuffled([1]), [1])
})

test('Нельзя запустить набор без кадров, с пустым фильмом или лишним кадром', () => {
  assert.throws(() => new Round({ titles: [], frames: [] }))
  assert.throws(() => new Round({ titles: set.titles, frames: [{ film: 1 }] }))
  assert.throws(() => new Round({ ...set, frames: [...set.frames, { film: 3 }] }))
})

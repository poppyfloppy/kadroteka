// Правила раунда и подсчёт очков. См. SPEC.md.
'use strict'
const POINTS = Object.freeze({ hit: 1, miss: -1, bonus: 2 })

class Round {
  constructor({ titles, frames }) {
    this.titles = titles
    this.frames = frames
    this.totals = titles.map(() => 0)
    this.counts = titles.map(() => 0)
    this.active = 0
    this.found = new Set()
    this.errors = 0

    for (const { film } of frames) {
      if (!Number.isInteger(film) || film < 0 || film >= titles.length) {
        throw new Error('У каждого кадра должен быть фильм.')
      }
      this.totals[film]++
    }
    if (!titles.length || this.totals.includes(0)) {
      throw new Error('Добавьте хотя бы один кадр к каждому фильму.')
    }
  }

  complete(film) {
    return this.counts[film] === this.totals[film]
  }

  get finished() {
    return this.found.size === this.frames.length
  }

  get bonus() {
    return this.counts.filter((_, film) => this.complete(film)).length * POINTS.bonus
  }

  get maxScore() {
    return this.frames.length * POINTS.hit + this.titles.length * POINTS.bonus
  }

  get score() {
    return this.found.size * POINTS.hit + this.errors * POINTS.miss + this.bonus
  }

  get accuracy() {
    const attempts = this.found.size + this.errors
    return attempts ? this.found.size / attempts : 0
  }

  select(film) {
    if (!this.complete(film)) this.active = film
  }

  pick(index) {
    if (!this.frames[index] || this.found.has(index)) return null
    const film = this.active
    if (this.frames[index].film !== film) {
      this.errors++
      return { film, points: POINTS.miss, bonus: 0 }
    }

    this.found.add(index)
    this.counts[film]++
    const bonus = this.complete(film) ? POINTS.bonus : 0
    if (bonus && !this.finished) this.advance()
    return { film, points: POINTS.hit + bonus, bonus }
  }

  advance() {
    do {
      this.active = (this.active + 1) % this.titles.length
    } while (this.complete(this.active))
  }
}

function shuffled(frames) {
  const mix = frames.slice()
  for (let i = mix.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[mix[i], mix[j]] = [mix[j], mix[i]]
  }
  // Даже для маленького набора при повторе меняем раскладку.
  if (mix.length > 1 && mix.every((frame, i) => frame === frames[i])) {
    mix.push(mix.shift())
  }
  return mix
}

if (typeof module !== 'undefined') module.exports = { Round, shuffled, POINTS }

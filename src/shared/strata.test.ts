import assert from 'node:assert/strict'
import {test} from 'node:test'
import {
  dayNumber,
  dayStartMs,
  flairForDigs,
  gradeFor,
  isDayKey,
  prevDayKey,
  SHARDS,
  volunteerShards,
} from './strata.ts'

test('dig numbering starts at the epoch', () => {
  assert.equal(dayNumber('2026-11-11'), 1)
  assert.equal(dayNumber('2026-12-08'), 28)
  assert.equal(prevDayKey('2026-12-01'), '2026-11-30')
})

test('day key validation', () => {
  assert.equal(isDayKey('2026-11-11'), true)
  assert.equal(isDayKey('2026-13-40'), false)
  assert.equal(isDayKey(undefined), false)
})

test('grades and flair tiers', () => {
  assert.equal(gradeFor(0.95), 'Museum piece')
  assert.equal(gradeFor(0.5), 'Study collection')
  assert.equal(gradeFor(0.1), 'Fragmentary')
  assert.equal(flairForDigs(0), undefined)
  assert.equal(flairForDigs(1), 'Field Hand')
  assert.equal(flairForDigs(7), 'Surveyor')
  assert.equal(flairForDigs(20), 'Curator')
})

test('volunteers ramp 0 to ~40%, deterministic, never claim own shard', () => {
  const day = '2026-11-20'
  const start = dayStartMs(day)
  assert.equal(volunteerShards(day, start).length, 0)
  const end = volunteerShards(day, start + 86400000)
  assert.ok(end.length >= 4 && end.length <= 5)
  assert.deepEqual(end, volunteerShards(day, start + 86400000))
  const mid = volunteerShards(day, start + 43200000)
  assert.ok(mid.length <= end.length)
  for (let mine = 0; mine < SHARDS; mine++) {
    assert.ok(!volunteerShards(day, start + 86400000, mine).includes(mine))
  }
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { accountToday, goalChangeDate, monday, scheduled, stats, type Goal, type Habit, type Log } from '../src/domain.ts'

const date = '2026-12-08'
const daily: Goal = { effective: '2026-12-01', mode: 'build', measure: 'check', target: 1, unit: 'times', cadence: 'daily', days: [] }
const habit = (fields: Partial<Goal> = {}): Habit => ({ id: 'reading', name: 'Reading', color: 'sage', archived: null, goals: [{ ...daily, ...fields }] })
const log = (day: string, value: number): Log => ({ habit: 'reading', day, value, revision: 1 })

test('today uses the account time zone around midnight', () => {
  const clock = new Date('2026-12-08T16:00:00Z')
  assert.equal(accountToday('Asia/Singapore', clock), '2026-12-09')
  assert.equal(accountToday('America/Los_Angeles', clock), date)
})
test('weekday goals and archives preserve only eligible history', () => {
  const reading = { ...habit({ cadence: 'days', days: [1], measure: 'duration', unit: 'min', target: 20 }), archived: '2026-12-09' }
  assert.equal(scheduled(reading, date), true)
  assert.equal(scheduled(reading, '2026-12-07'), false)
  assert.equal(scheduled(reading, '2026-12-15'), false)
  assert.equal(stats(reading, date, '2026-12-09', [log(date, 20)])?.met, true)
})
test('weekly check-offs combine distinct dates and roll over on Monday', () => {
  const weekly = habit({ cadence: 'weekly', target: 3 })
  const sunday = '2026-12-13'
  const nextMonday = '2026-12-14'
  const entries = [log('2026-12-06', 1), log('2026-12-07', 1), log(date, 1), log(sunday, 1)]
  assert.equal(monday(sunday), '2026-12-07')
  assert.equal(stats(weekly, sunday, nextMonday, entries)?.total, 3)
  assert.equal(stats(weekly, sunday, nextMonday, entries)?.met, true)
  assert.equal(stats(weekly, nextMonday, nextMonday, entries)?.total, 0)
  assert.equal(goalChangeDate(date, daily, weekly.goals[0]), nextMonday)
})
test('zero is explicit and an open limit can be exceeded', () => {
  const quit = habit({ mode: 'quit', target: 0, measure: 'count' })
  const limit = habit({ mode: 'limit', target: 30, measure: 'duration', unit: 'min' })
  assert.equal(stats(quit, date, '2026-12-09', [])?.state, 'Unlogged')
  assert.equal(stats(quit, date, '2026-12-09', [log(date, 0)])?.met, true)
  assert.equal(stats(limit, date, date, [log(date, 31)])?.state, 'Exceeded')
  assert.equal(stats(quit, date, date, [log(date, 0)])?.met, false)
})
test('backfilled dates use their original target', () => {
  const reading = habit({ measure: 'custom', unit: 'pages', target: 20 })
  reading.goals.push({ ...reading.goals[0], effective: '2026-12-09', target: 30 })
  const entries = [log(date, 25), log('2026-12-09', 25)]
  assert.equal(stats(reading, date, '2026-12-10', entries)?.state, 'Met')
  assert.equal(stats(reading, '2026-12-09', '2026-12-10', entries)?.state, 'Missed')
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { accountToday, activitySummary, goalChangeDate, monday, reviewRange, reviewSummary, scheduled, stats, weeklyQuest, type Goal, type Habit, type Log } from '../src/domain.ts'

const date = '2026-12-08'
const daily: Goal = { effective: '2026-12-01', mode: 'build', measure: 'check', target: 1, unit: 'times', cadence: 'daily', days: [] }
const habit = (fields: Partial<Goal> = {}): Habit => ({ id: 'reading', name: 'Reading', color: 'sage', archived: null, goals: [{ ...daily, ...fields }] })
const log = (day: string, value: number): Log => ({ habit: 'reading', day, value, revision: 1 })

test('reviews respect calendar boundaries, scheduled days, and explicit zeroes', () => {
  assert.deepEqual(reviewRange('2027-01-03', 'week', false), { start: '2026-12-28', end: '2027-01-03' })
  assert.deepEqual(reviewRange('2027-01-03', 'month', true), { start: '2026-12-01', end: '2026-12-31' })
  assert.deepEqual(reviewRange('2024-03-01', 'month', true), { start: '2024-02-01', end: '2024-02-29' })
  const reading = habit({ cadence: 'days', days: [0, 1] })
  const result = reviewSummary([reading], [log('2026-12-07', 0), { ...log(date, 1), value: null }, log('2026-12-09', 1), log('2026-12-14', 1)], '2026-12-07', '2026-12-13')
  assert.deepEqual(result, { checkIns: 1, activeDays: 1, trackedHabits: 1, highlights: [{ habit: reading, count: 1 }] })
})

test('weekly quest counts reached goals once, waits for limits to close, and retains earned rewards', () => {
  const weekly = habit({ cadence: 'weekly', target: 2 })
  const daily = { ...habit({ measure: 'custom', target: 5 }), id: 'daily' }
  const limit = { ...habit({ mode: 'limit', measure: 'count', target: 0 }), id: 'limit' }
  const entries = [
    log('2026-12-07', 1), log(date, 1),
    { ...log('2026-12-07', 5), habit: daily.id },
    { ...log(date, 3), habit: daily.id },
    { ...log('2026-12-09', 5), habit: daily.id },
    { ...log('2026-12-07', 0), habit: limit.id },
    { ...log(date, 0), habit: limit.id },
  ]
  assert.deepEqual(weeklyQuest([weekly, daily, limit], entries, date), { week: '2026-12-07', count: 3, target: 5, unlocked: false })
  assert.deepEqual(weeklyQuest([weekly, daily, limit], entries, '2026-12-09'), { week: '2026-12-07', count: 5, target: 5, unlocked: true })
  assert.deepEqual(weeklyQuest([weekly, daily, limit], entries, '2026-12-14'), { week: '2026-12-14', count: 0, target: 5, unlocked: true })
})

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
test('a one-time goal appears only on the chosen calendar date', () => {
  const once = habit({ cadence: 'once', date })
  assert.equal(scheduled(once, '2026-12-07'), false)
  assert.equal(scheduled(once, date), true)
  assert.equal(scheduled(once, '2026-12-09'), false)
  assert.equal(stats(once, date, '2026-12-09', [log(date, 1)])?.state, 'Done')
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
  assert.equal(stats(limit, date, date, [log(date, 31)])?.state, 'Over limit')
  assert.equal(stats(quit, date, date, [log(date, 0)])?.met, false)
  assert.equal(stats(quit, date, date, [log(date, 0)])?.state, 'Done')
  assert.equal(stats(limit, date, date, [])?.state, 'In progress')
  assert.equal(stats(limit, date, date, [log(date, 30)])?.state, 'Done')
  assert.equal(stats(limit, date, date, [log(date, 29.99)])?.state, 'Done')
  assert.equal(stats(limit, date, '2026-12-09', [log(date, 30)])?.state, 'Done')
  assert.equal(stats(habit(), date, date, [log(date, 1)])?.state, 'Done')
})
test('backfilled dates use their original target', () => {
  const reading = habit({ measure: 'custom', unit: 'pages', target: 20 })
  reading.goals.push({ ...reading.goals[0], effective: '2026-12-09', target: 30 })
  const entries = [log(date, 25), log('2026-12-09', 25)]
  assert.equal(stats(reading, date, '2026-12-10', entries)?.state, 'Done')
  assert.equal(stats(reading, '2026-12-09', '2026-12-10', entries)?.state, 'Missed')
})
test('overall activity counts explicit zeroes and deduplicates weekly goals', () => {
  const weekly = habit({ cadence: 'weekly', target: 2 })
  const quit = { ...habit({ cadence: 'once', date, mode: 'quit', measure: 'count', target: 0 }), id: 'quit' }
  const logs = [
    log('2026-12-07', 1),
    log(date, 1),
    { ...log(date, 0), habit: 'quit' },
    { ...log('2026-12-07', 2), habit: 'quit' },
  ]
  const summary = activitySummary([weekly, quit], logs, date, 7)
  assert.equal(summary.checkIns, 3)
  assert.equal(summary.activeDays, 2)
  assert.equal(summary.trackedHabits, 2)
  assert.equal(summary.goalsReached, 2)
  assert.equal(summary.daily.at(-1)?.count, 2)
})

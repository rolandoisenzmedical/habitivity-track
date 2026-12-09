export type Goal = {
  effective: string
  mode: 'build' | 'limit' | 'quit'
  measure: 'check' | 'count' | 'duration' | 'custom'
  unit: string
  target: number
  cadence: 'daily' | 'days' | 'weekly' | 'once'
  days: number[]
  date?: string
}
export type Habit = { id: string; name: string; color: string; archived: string | null; goals: Goal[] }
export type Log = { habit: string; day: string; value: number | null; revision: number }
export type Change = { id: string; habit: string; day: string; value: number | null; base: number }
export type Conflict = { id: string; habit: string; day: string; proposed: number | null; previous: Log }

export const weekDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const colors = ['sage', 'blue', 'peach', 'lilac', 'gold']
export function calendarDate(day: string) { return new Date(day + 'T12:00:00Z') }
export function shift(day: string, days: number) {
  const date = calendarDate(day)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
export function weekday(day: string) { return (calendarDate(day).getUTCDay() + 6) % 7 }
export function monday(day: string) { return shift(day, -weekday(day)) }
export function accountToday(zone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-')
}
export function formatDay(day: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en', { ...options, timeZone: 'UTC' }).format(calendarDate(day))
}
export type ReviewPeriod = 'week' | 'month'
export function reviewRange(today: string, period: ReviewPeriod, previous: boolean) {
  const week = monday(today)
  const month = today.slice(0, 7) + '-01'
  if (period === 'week') return previous ? { start: shift(week, -7), end: shift(week, -1) } : { start: week, end: today }
  const lastMonth = shift(month, -1)
  return previous ? { start: lastMonth.slice(0, 7) + '-01', end: lastMonth } : { start: month, end: today }
}
export function reviewSummary(habits: Habit[], logs: Log[], start: string, end: string) {
  const known = new Map(habits.map(habit => [habit.id, habit]))
  const counts = new Map<string, number>()
  const activeDays = new Set<string>()
  let checkIns = 0
  for (const log of logs) {
    const habit = known.get(log.habit)
    if (!habit || log.value === null || log.day < start || log.day > end || !scheduled(habit, log.day)) continue
    checkIns++
    activeDays.add(log.day)
    counts.set(log.habit, (counts.get(log.habit) ?? 0) + 1)
  }
  const highlights = habits.flatMap(habit => {
    const count = counts.get(habit.id)
    return count ? [{ habit, count }] : []
  }).sort((a, b) => b.count - a.count || a.habit.name.localeCompare(b.habit.name)).slice(0, 3)
  return { checkIns, activeDays: activeDays.size, trackedHabits: counts.size, highlights }
}
export function goalOn(habit: Habit, day: string) {
  return habit.goals.filter(goal => goal.effective <= day).sort((a, b) => b.effective.localeCompare(a.effective))[0]
}
export function scheduled(habit: Habit, day: string) {
  const goal = goalOn(habit, day)
  if (!goal || (habit.archived && day >= habit.archived)) return false
  if (goal.cadence === 'once') return day === goal.date
  return goal.cadence !== 'days' || goal.days.includes(weekday(day))
}
export function goalChangeDate(today: string, previous: Goal, next: Goal) {
  return previous.cadence === 'weekly' || next.cadence === 'weekly' ? shift(monday(today), 7) : shift(today, 1)
}
export function stats(habit: Habit, day: string, today: string, logs: Log[]) {
  const goal = goalOn(habit, day)
  if (!goal || !scheduled(habit, day)) return null
  const start = goal.cadence === 'weekly' ? monday(day) : day
  const end = goal.cadence === 'weekly' ? shift(start, 6) : day
  const entries = logs.filter(log => log.habit === habit.id && log.day >= start && log.day <= end && log.value !== null && scheduled(habit, log.day))
  const total = entries.reduce((sum, entry) => sum + Math.round(entry.value! * 100), 0) / 100
  const closed = end < today
  const met = goal.mode === 'build' ? total >= goal.target : total <= goal.target
  const exceeded = goal.mode !== 'build' && total > goal.target
  let state = 'In progress'
  if (start > today) state = 'Scheduled'
  else if (exceeded) state = 'Over limit'
  else if (entries.length && met) state = 'Done'
  else if (closed) state = entries.length ? 'Missed' : 'Unlogged'
  return { goal, total, state, closed, met: closed && entries.length > 0 && met, start, end }
}

export function activitySummary(habits: Habit[], logs: Log[], today: string, days: number) {
  const byHabit = new Map(habits.map(habit => [habit.id, habit]))
  const habitLogs = new Map<string, Log[]>()
  for (const log of logs) {
    const items = habitLogs.get(log.habit)
    if (items) items.push(log)
    else habitLogs.set(log.habit, [log])
  }
  const start = shift(today, 1 - days)
  const totals = new Map<string, number>()
  const achieved = new Set<string>()
  const habitIds = new Set<string>()
  let checkIns = 0
  for (const log of logs) {
    const habit = byHabit.get(log.habit)
    if (!habit || log.day < start || log.day > today || log.value === null || !scheduled(habit, log.day)) continue
    checkIns++
    habitIds.add(habit.id)
    totals.set(log.day, (totals.get(log.day) ?? 0) + 1)
    const result = stats(habit, log.day, today, habitLogs.get(habit.id) ?? [])
    if (result?.state === 'Done') achieved.add(habit.id + ':' + result.start)
  }
  return {
    checkIns,
    activeDays: totals.size,
    trackedHabits: habitIds.size,
    goalsReached: achieved.size,
    daily: Array.from({ length: days }, (_, index) => {
      const date = shift(start, index)
      return { date, count: totals.get(date) ?? 0 }
    }),
  }
}

export function weeklyQuest(habits: Habit[], logs: Log[], today: string) {
  const target = 5
  const week = monday(today)
  const completedByWeek = new Map<string, number>()
  const byHabit = new Map<string, Log[]>()
  for (const log of logs) {
    if (log.value === null || log.day > today) continue
    const entries = byHabit.get(log.habit)
    if (entries) entries.push(log)
    else byHabit.set(log.habit, [log])
  }
  for (const habit of habits) {
    const entries = byHabit.get(habit.id)
    if (!entries) continue
    const evaluated = new Set<string>()
    for (const entry of entries) {
      if (!scheduled(habit, entry.day)) continue
      const goal = goalOn(habit, entry.day)
      const start = goal.cadence === 'weekly' ? monday(entry.day) : entry.day
      if (evaluated.has(start)) continue
      evaluated.add(start)
      const result = stats(habit, entry.day, today, entries)
      if (result?.state !== 'Done' || (goal.mode !== 'build' && !result.closed)) continue
      const earnedWeek = monday(start)
      completedByWeek.set(earnedWeek, (completedByWeek.get(earnedWeek) ?? 0) + 1)
    }
  }
  const count = completedByWeek.get(week) ?? 0
  return { week, count, target, unlocked: [...completedByWeek.values()].some(total => total >= target) }
}

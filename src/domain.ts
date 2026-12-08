export type Goal = {
  effective: string
  mode: 'build' | 'limit' | 'quit'
  measure: 'check' | 'count' | 'duration' | 'custom'
  unit: string
  target: number
  cadence: 'daily' | 'days' | 'weekly'
  days: number[]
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
export function goalOn(habit: Habit, day: string) {
  return habit.goals.filter(goal => goal.effective <= day).sort((a, b) => b.effective.localeCompare(a.effective))[0]
}
export function scheduled(habit: Habit, day: string) {
  const goal = goalOn(habit, day)
  return Boolean(goal && (!habit.archived || day < habit.archived) && (goal.cadence !== 'days' || goal.days.includes(weekday(day))))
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
  const state = exceeded ? 'Exceeded' : closed ? (!entries.length ? 'Unlogged' : met ? 'Met' : 'Missed') : met && goal.mode === 'build' ? 'On target' : 'In progress'
  return { goal, total, state, closed, met: closed && entries.length > 0 && met, start, end }
}

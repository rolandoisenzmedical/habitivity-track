import { BookOpen } from 'lucide-react'
import { useState } from 'react'
import { formatDay, reviewRange, reviewSummary, type Habit, type Log, type ReviewPeriod } from './domain'
import { HabitIcon } from './habit-icon'

const periods = { week: 'Weekly', month: 'Monthly' } as const

export function HabitReview({ habits, logs, today }: { habits: Habit[]; logs: Log[]; today: string }) {
  const [period, setPeriod] = useState<ReviewPeriod>('week')
  const [previous, setPrevious] = useState(false)
  const range = reviewRange(today, period, previous)
  const summary = reviewSummary(habits, logs, range.start, range.end)
  const date = (day: string) => formatDay(day, { dateStyle: 'medium' })
  const rangeLabel = range.start === range.end ? date(range.start) : `${date(range.start)} – ${date(range.end)}`

  return <section className="habit-review" aria-labelledby="review-heading">
    <div className="review-heading">
      <span className="arcade-icon"><BookOpen size={21} aria-hidden="true"/></span>
      <div><h2 id="review-heading">Habit review</h2><p>See what you kept showing up for.</p></div>
    </div>
    <div className="activity-period review-period" role="group" aria-label="Review period">
      {(Object.keys(periods) as ReviewPeriod[]).map(option =>
        <button key={option} aria-pressed={period === option} onClick={() => { setPeriod(option); setPrevious(false) }}>
          {periods[option]}
        </button>)}
    </div>
    <div className="review-range">
      <label>Show
        <select value={previous ? 'previous' : 'current'} onChange={event => setPrevious(event.target.value === 'previous')}>
          <option value="current">This {period}</option><option value="previous">Last {period}</option>
        </select>
      </label>
      <p role="status">{rangeLabel}</p>
    </div>
    {summary.checkIns === 0 ? <p>No check-ins in this period yet.</p> : <>
      <dl className="review-metrics">
        <div><dt>Check-ins</dt><dd>{summary.checkIns}</dd></div>
        <div><dt>Active days</dt><dd>{summary.activeDays}</dd></div>
        <div><dt>Habits logged</dt><dd>{summary.trackedHabits}</dd></div>
      </dl>
      <h3>Most logged habits</h3>
      <ul className="review-habits">{summary.highlights.map(({ habit, count }) =>
        <li key={habit.id}><HabitIcon habit={habit} mode={habit.goals.at(-1)!.mode}/><strong>{habit.name}</strong><span>{count} {count === 1 ? 'check-in' : 'check-ins'}</span></li>)}
      </ul>
      <p className="review-prompt">For your next check-in, pick one habit and decide when you’ll do it.</p>
    </>}
  </section>
}

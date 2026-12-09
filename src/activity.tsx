import { CalendarDays, Check, ListChecks, Target } from 'lucide-react'
import { useState } from 'react'
import { activitySummary, formatDay, type Habit, type Log } from './domain'
import { HabitReview } from './review'

export function ActivityOverview({ habits, logs, today }: { habits: Habit[]; logs: Log[]; today: string }) {
  const [range, setRange] = useState(7)
  const summary = activitySummary(habits, logs, today, range)
  const max = Math.max(1, ...summary.daily.map(day => day.count))
  const cards = [
    { label: 'Check-ins', value: summary.checkIns, icon: Check },
    { label: 'Active days', value: summary.activeDays, icon: CalendarDays },
    { label: 'Goals reached', value: summary.goalsReached, icon: Target },
    { label: 'Habits logged', value: summary.trackedHabits, icon: ListChecks },
  ]

  return <><HabitReview habits={habits} logs={logs} today={today}/>
  <section className="activity-overview" aria-labelledby="activity-title">
    <div className="section-heading activity-heading">
      <h2 id="activity-title">Overall activity</h2>
      <div className="activity-period" aria-label="Activity period">
        {[7, 30].map(days => <button key={days} aria-pressed={range === days} onClick={() => setRange(days)}>{days} days</button>)}
      </div>
    </div>
    <dl className="activity-stats">{cards.map(({ label, value, icon: Icon }) => <div key={label}>
      <dt><Icon size={17} aria-hidden="true"/>{label}</dt><dd>{value}</dd>
    </div>)}</dl>
    <section className="activity-chart" aria-labelledby="chart-title">
      <h3 id="chart-title">Check-ins by day</h3>
      {summary.checkIns === 0 ? <p>No check-ins in this period.</p> : <>
        <ol className="activity-bars" style={{ gridTemplateColumns: `repeat(${range}, minmax(0, 1fr))` }}>
          {summary.daily.map(({ date, count }, index) => <li key={date}>
            <span className="sr-only">{formatDay(date, { dateStyle: 'medium' })}: {count} check-ins</span>
            <span aria-hidden="true" className="activity-bar-column" title={formatDay(date, { dateStyle: 'medium' }) + ': ' + count}>
              <span className="activity-bar" style={{ height: Math.max(count ? 8 : 2, count / max * 100) + '%' }}/>
            </span>
            {range === 7 && <small aria-hidden="true">{formatDay(date, { weekday: 'short' })}</small>}
            {range === 30 && (index === 0 || index === range - 1) && <small aria-hidden="true" className={index ? 'end' : 'start'}>{formatDay(date, { month: 'short', day: 'numeric' })}</small>}
          </li>)}
        </ol>
      </>}
    </section>
  </section></>
}

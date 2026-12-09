import { Award, Flag } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { formatDay, monday, scheduled, shift, type Habit, type Log } from './domain'

type Quest = { week: string; habit: string; target: number }

function loadQuests(key: string): Quest[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(saved) ? saved.filter(item => item && typeof item.habit === 'string'
      && typeof item.week === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.week)
      && Number.isInteger(item.target) && item.target >= 1 && item.target <= 7) : []
  } catch {
    return []
  }
}

export function PersonalQuest({ account, habits, logs, today }: { account: string; habits: Habit[]; logs: Log[]; today: string }) {
  const key = 'habitivity.personal-quests:' + account
  const [quests, setQuests] = useState(() => loadQuests(key))
  const [draftHabit, setDraftHabit] = useState('')
  const [target, setTarget] = useState(3)
  const [error, setError] = useState('')
  const week = monday(today)
  const end = shift(week, 6)
  const current = quests.find(quest => quest.week === week)
  const choices = habits.flatMap(habit => {
    const days = Array.from({ length: 7 }, (_, index) => shift(week, index)).filter(day => scheduled(habit, day))
    return days.some(day => day >= today) ? [{ habit, available: days.length }] : []
  })
  const selected = choices.find(({ habit }) => habit.id === draftHabit) ?? choices[0]
  const goal = Math.min(target, selected?.available ?? 1)

  function progress(quest: Quest) {
    const habit = habits.find(item => item.id === quest.habit)
    if (!habit) return 0
    const last = shift(quest.week, 6)
    return new Set(logs.filter(log => log.habit === habit.id && log.value !== null && log.day >= quest.week
      && log.day <= last && log.day <= today && scheduled(habit, log.day)).map(log => log.day)).size
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || current) return
    const next = [...quests, { week, habit: selected.habit.id, target: goal }]
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setQuests(next)
      setError('')
    } catch {
      setError('This browser could not save your quest.')
    }
  }

  const count = current ? progress(current) : 0
  const stamps = quests.filter(quest => progress(quest) >= quest.target).sort((a, b) => b.week.localeCompare(a.week))
  const date = (day: string) => formatDay(day, { month: 'short', day: 'numeric' })
  return <section className="arcade-panel personal-quest" aria-labelledby="personal-quest-title">
    <span className="arcade-icon"><Flag size={22} aria-hidden="true"/></span>
    <h2 id="personal-quest-title">Personal quest</h2>
    <p>{date(week)} – {date(end)} · One habit, one check-in per day.</p>
    {current ? <>
      <strong>{habits.find(habit => habit.id === current.habit)?.name ?? 'Selected habit'}</strong>
      <p role="status">{count >= current.target ? 'Trail Stamp earned!' : `${count} of ${current.target} days logged`}</p>
      <progress aria-label="Personal quest progress" max={current.target} value={Math.min(count, current.target)}/>
    </> : selected ? <form onSubmit={save}>
      <div className="form-grid">
        <div><label htmlFor="quest-habit">Focus habit</label>
          <select id="quest-habit" value={selected.habit.id} onChange={event => setDraftHabit(event.target.value)}>
            {choices.map(({ habit }) => <option key={habit.id} value={habit.id}>{habit.name}</option>)}
          </select>
        </div>
        <div><label htmlFor="quest-days">Target days</label>
          <select id="quest-days" value={goal} onChange={event => setTarget(Number(event.target.value))}>
            {Array.from({ length: selected.available }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
          </select>
        </div>
      </div>
      <div className="actions"><button className="primary">Choose this quest</button></div>
      {error && <p role="alert">{error}</p>}
    </form> : <p>Add a habit scheduled this week to choose a quest.</p>}
    <details className="stamp-collection">
      <summary><Award size={17} aria-hidden="true"/> Trail Stamps · {stamps.length}</summary>
      {stamps.length ? <ul>{stamps.map(stamp => <li key={stamp.week}>
        {habits.find(habit => habit.id === stamp.habit)?.name ?? 'Habit'} · week of {formatDay(stamp.week, { dateStyle: 'medium' })}
      </li>)}</ul> : <p>Meet your quest target to earn a stamp.</p>}
    </details>
    <p className="quest-device-note">Quest choices are saved in this browser.</p>
  </section>
}

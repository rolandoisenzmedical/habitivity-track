import { Check, CircleArrowRight, Flame, Sparkles, Trophy, Zap } from 'lucide-react'
import { scheduled, shift, type Habit, type Log } from './domain'

export function dailyChallenge(habits: Habit[], logs: Log[], day: string) {
  const available = habits.filter(habit => scheduled(habit, day))
  const recorded = new Set(logs.filter(log => log.day === day && log.value !== null).map(log => log.habit))
  const count = available.filter(habit => recorded.has(habit.id)).length
  const target = Math.min(available.length, 3)
  return { target, count, complete: target > 0 && count >= target, remaining: available.filter(habit => !recorded.has(habit.id)) }
}

export function challengeStreak(habits: Habit[], logs: Log[], today: string) {
  const datesWithLogs = [...new Set(logs.filter(log => log.value !== null && log.day <= today).map(log => log.day))].sort()
  if (!datesWithLogs.length) return 0
  let day = dailyChallenge(habits, logs, today).complete ? today : shift(today, -1)
  let streak = 0
  while (day >= datesWithLogs[0]) {
    const result = dailyChallenge(habits, logs, day)
    if (result.target && !result.complete) break
    if (result.complete) streak++
    day = shift(day, -1)
  }
  return streak
}

type Challenge = ReturnType<typeof dailyChallenge>

export function ChallengeCard({ challenge, isToday }: { challenge: Challenge; isToday: boolean }) {
  const { count, target, complete } = challenge
  return <section className="challenge-card" aria-labelledby="daily-challenge-title">
    <div className="challenge-copy">
      <span className="challenge-label"><Zap size={16} aria-hidden="true"/> {isToday ? 'Daily check-in challenge' : 'Check-in challenge · selected date'}</span>
      <h2 id="daily-challenge-title">{complete ? 'Challenge cleared!' : target ? (isToday ? 'Make today count.' : 'Check-in progress') : 'No challenge scheduled'}</h2>
      <p>{target ? (complete ? `${count} ${count === 1 ? 'check-in' : 'check-ins'} recorded. Nicely done.` : `Record ${target} ${target === 1 ? 'habit' : 'habits'} to clear the challenge.`) : isToday ? 'Add a scheduled habit to unlock the challenge.' : 'Choose another date to see its challenge.'}</p>
      {target > 0 && <div className="challenge-steps" aria-hidden="true">
        {Array.from({ length: target }, (_, index) => <span key={index} className={index < count ? 'filled' : ''}>{index < count ? <Check size={14}/> : index + 1}</span>)}
      </div>}
    </div>
    <div className="challenge-orbit">
      <span className="orbit-trail" aria-hidden="true"/>
      <Sparkles className="orbit-spark" size={25} aria-hidden="true"/>
      <div className="orbit-core">
        {complete ? <Trophy size={35} aria-hidden="true"/> : <strong>{Math.min(count, target)}<span>/{target}</span></strong>}
        <small>{complete ? 'Cleared' : 'Check-ins'}</small>
      </div>
    </div>
  </section>
}

export function Arcade({ challenge, streak, next, add, canAdd }: {
  challenge: Challenge; streak: number
  next?: { name: string; goal: string; isFollowUp: boolean; open: () => void }
  add: () => void; canAdd: boolean
}) {
  return <>
    <ChallengeCard challenge={challenge} isToday />
    <div className="arcade-grid">
      <section className="arcade-panel">
        <span className="arcade-icon"><CircleArrowRight size={24} aria-hidden="true"/></span>
        <h2>{next?.isFollowUp ? 'Keep going' : 'Next check-in'}</h2>
        {next ? <div className="arcade-next"><strong>{next.name}</strong><p>{next.goal}</p></div>
          : <p>{challenge.target ? 'You’ve checked in for everything scheduled today.' : 'There’s nothing scheduled today.'}</p>}
        <div className="actions">
          {next && <button className="primary" onClick={next.open}>{next.isFollowUp ? 'Update check-in' : 'Open check-in'}</button>}
          {!challenge.target && <button className="secondary" disabled={!canAdd} onClick={add}>Add a habit</button>}
        </div>
      </section>
      <section className="arcade-panel streak-panel">
        <span className="arcade-icon"><Flame size={24} aria-hidden="true"/></span>
        <h2>Challenge streak</h2>
        <strong className="streak-number">{streak}</strong>
        <p>{streak ? `${streak === 1 ? 'Day' : 'Days'} in a row with the challenge cleared. Rest days are skipped.` : 'Clear a daily challenge to start your streak.'}</p>
      </section>
    </div>
  </>
}

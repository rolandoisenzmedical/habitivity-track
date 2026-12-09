import { ArrowUpRight, Award, Check, CircleArrowRight, Flag, Flame, Lock, Sparkles, Sunrise, Trophy, Zap } from 'lucide-react'
import { formatDay, scheduled, shift, type Habit, type Log, type weeklyQuest } from './domain'
import { PersonalQuest } from './personal-quest'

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

function QuestCard({ quest }: { quest: ReturnType<typeof weeklyQuest> }) {
  const { week, count, target, unlocked } = quest
  const cleared = count >= target
  return <section className="quest-card" aria-labelledby="weekly-quest-title">
    <div className="quest-main">
      <span className="quest-label"><Flag size={16} aria-hidden="true"/> Weekly quest</span>
      <h2 id="weekly-quest-title">Five goals, one week</h2>
      <p className="quest-dates">{formatDay(week, { month: 'short', day: 'numeric' })} – {formatDay(shift(week, 6), { month: 'short', day: 'numeric' })}</p>
      <p role="status">{cleared ? 'Quest cleared!' : `${count} of ${target} goals reached`}</p>
      <div className="quest-track" role="progressbar" aria-label="Weekly quest progress" aria-valuenow={Math.min(count, target)} aria-valuemin={0} aria-valuemax={target}>
        {Array.from({ length: target }, (_, index) => <span key={index} className={index < count ? 'quest-step filled' : 'quest-step'} aria-hidden="true">
          {index < count ? <Check size={16}/> : index + 1}
        </span>)}
      </div>
      <details className="quest-rules"><summary>What counts?</summary><p>Build goals count when reached. Limit and quit goals count when their period closes. A weekly goal counts once.</p></details>
    </div>
    <div className={'quest-reward' + (unlocked ? ' unlocked' : '')}>
      <Award size={42} strokeWidth={1.7} aria-hidden="true"/>
      <strong>Trailblazer</strong>
      <small>{unlocked ? 'Badge unlocked' : <><Lock size={13} aria-hidden="true"/> Locked reward</>}</small>
    </div>
  </section>
}

export function Arcade({ account, habits, logs, today, challenge, quest, streak, next, tomorrow, add, canAdd }: {
  account: string; habits: Habit[]; logs: Log[]; today: string
  challenge: Challenge; streak: number
  quest: ReturnType<typeof weeklyQuest>
  next?: { name: string; goal: string; isFollowUp: boolean; open: () => void }
  tomorrow: { date: string; suggestion?: { name: string; step: string }; open: () => void }
  add: () => void; canAdd: boolean
}) {
  return <>
    <PersonalQuest account={account} habits={habits} logs={logs} today={today}/>
    <QuestCard quest={quest}/>
    <section className="tomorrow-card" aria-labelledby="tomorrow-title">
      <div className="tomorrow-copy">
        <p className="tomorrow-date"><Sunrise size={19} aria-hidden="true"/> {formatDay(tomorrow.date, { weekday: 'long', month: 'short', day: 'numeric' })}</p>
        <h2 id="tomorrow-title">Tomorrow</h2>
        {tomorrow.suggestion
          ? <p><strong>{tomorrow.suggestion.name}</strong><br/>{tomorrow.suggestion.step}</p>
          : <p>You have a rest day on the calendar.</p>}
        <button className="secondary" onClick={tomorrow.open}>Preview tomorrow <ArrowUpRight size={16} aria-hidden="true"/></button>
      </div>
      <div className="tomorrow-illustration" aria-hidden="true"><span/><span/><span/></div>
    </section>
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

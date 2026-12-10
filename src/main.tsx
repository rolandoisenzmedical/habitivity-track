import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, ArrowLeft, ArrowRight, CalendarDays, Check, Circle, Cloud, CloudOff, Download, Gamepad2, LayoutGrid, ListChecks, Pencil, Plus, Settings as SettingsIcon, Sparkles, Sprout, Undo2, X } from 'lucide-react'
import { accountToday, colors, formatDay, goalChangeDate, goalOn, monday, scheduled, shift, stats, weekDays, weeklyQuest, type Goal, type Habit } from './domain'
import { displayedLogs, emptyStore, exportActivity, load, offlineOwner, persist, queueChange, rememberOwner, remote, removeAccountCache, rpc, sync, withLog, type Store } from './data'
import { Arcade, challengeStreak, dailyChallenge } from './arcade'
import { ActivityOverview } from './activity'
import { HabitIcon } from './habit-icon'
import { loadPreferences, ProfileAvatar, Settings, storePreferences, type Preferences } from './settings'
import { HabitTimer, hasSavedTimer, timerKey, timerPrefix } from './habit-timer'
import './style.css'

const appBase = import.meta.env.BASE_URL
const appRoot = new URL(appBase, location.origin).href
const appMark = appBase + 'mark.svg'
const pages = [{ label: 'Today', icon: CalendarDays }, { label: 'Habits', icon: LayoutGrid }, { label: 'Progress', icon: Activity }, { label: 'Arcade', icon: Gamepad2 }, { label: 'Settings', icon: SettingsIcon }] as const
function route() { return pages.find(page => page.label.toLowerCase() === location.hash.slice(1))?.label ?? 'Today' }
type Measurement = Pick<Goal, 'measure' | 'target' | 'unit'>
const templates: (Measurement & { name: string; mode: Goal['mode']; cadence?: Goal['cadence'] })[] = [
  { name: 'Read', mode: 'build', measure: 'custom', target: 20, unit: 'pages' },
  { name: 'Move outdoors', mode: 'build', measure: 'duration', target: 20, unit: 'min' },
  { name: 'Hiking', mode: 'build', measure: 'custom', target: 5, unit: 'km', cadence: 'weekly' },
  { name: 'Limit scrolling', mode: 'limit', measure: 'duration', target: 30, unit: 'min' },
  { name: 'Smoke-free day', mode: 'quit', measure: 'count', target: 0, unit: 'times' },
]
const measurements: { id: string; label: string; measure: Goal['measure']; unit: string }[] = [
  { id: 'check', label: 'Check-off', measure: 'check', unit: 'times' },
  { id: 'count', label: 'Count', measure: 'count', unit: 'times' },
  { id: 'duration', label: 'Time', measure: 'duration', unit: 'min' },
  { id: 'distance', label: 'Distance', measure: 'custom', unit: 'km' },
  { id: 'steps', label: 'Steps', measure: 'custom', unit: 'steps' },
  { id: 'elevation', label: 'Elevation gain', measure: 'custom', unit: 'm gained' },
  { id: 'volume', label: 'Volume', measure: 'custom', unit: 'mL' },
  { id: 'custom', label: 'Custom unit', measure: 'custom', unit: '' },
]
function measurementId(goal: Goal) {
  return measurements.find(item => item.measure === goal.measure
    && (item.measure !== 'custom' || item.unit === goal.unit))?.id ?? 'custom'
}
const weekdayPreset = [0, 1, 2, 3, 4]
const weekendPreset = [5, 6]
type ScheduleChoice = Goal['cadence'] | 'weekdays' | 'weekends'
function scheduleChoice(goal: Goal): ScheduleChoice {
  if (goal.cadence !== 'days') return goal.cadence
  const days = [...goal.days].sort().join(',')
  if (days === weekdayPreset.join(',')) return 'weekdays'
  if (days === weekendPreset.join(',')) return 'weekends'
  return 'days'
}
const scheduleLabels: Record<ScheduleChoice, string> = {
  daily: 'Every day', days: 'Choose days', weekdays: 'Weekdays', weekends: 'Weekends', weekly: 'Weekly total', once: 'Specific date',
}
function goalText(goal: Goal) {
  if (goal.mode === 'quit') return 'Zero activity'
  if (goal.measure === 'check') return goal.cadence === 'weekly' ? goal.target + ' check-ins' : 'One check-in'
  return (goal.mode === 'limit' ? 'Up to ' : '') + goal.target + ' ' + goal.unit
}
function errorMessage(error: unknown) { return error instanceof Error ? error.message : String(error) }

function newRecordId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  // The local preview can run over plain HTTP on a phone on the same network.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

function limitDetail(result: ReturnType<typeof stats>) {
  if (!result || result.closed || result.state === 'Scheduled' || result.goal.mode === 'build') return ''
  const end = result.goal.cadence === 'weekly' ? 'week ends Sunday' : 'day ends at midnight'
  if (result.goal.mode === 'quit') return result.state === 'Done' ? 'Zero logged · ' + end : ''
  if (result.state === 'Over limit') return ''
  const remaining = Math.round((result.goal.target - result.total) * 100) / 100
  return remaining > 0 ? remaining + ' ' + result.goal.unit + ' remaining · ' + end : 'Limit reached · ' + end
}

function App() {
  const [account, setAccount] = useState<string | null>(() => remote ? (navigator.onLine ? null : offlineOwner()) : 'local-preview')
  const [state, setState] = useState(emptyStore)
  const [loadedAccount, setLoadedAccount] = useState<string | null>(null)
  const ready = account !== null && loadedAccount === account
  const [online, setOnline] = useState(navigator.onLine)
  const [message, setMessage] = useState(() => new URLSearchParams(location.search).get('error_description') ?? new URLSearchParams(location.hash.slice(1)).get('error_description') ?? '')
  const [page, setPage] = useState(route)
  const [savedPreferences, setSavedPreferences] = useState<{ account: string; value: Preferences }>()
  const [now, setNow] = useState(() => new Date())
  const today = accountToday(state.zone, now)
  const [selectedDate, selectDate] = useState('')
  const day = selectedDate || today
  const [selectedHabit, setSelectedHabit] = useState('')
  const [editing, setEditing] = useState<Habit | 'new' | null>(null)
  const [entry, setEntry] = useState<{ habit: Habit; day: string; allowTimer: boolean } | null>(null)
  const [value, setValue] = useState('')
  const [entryMode, setEntryMode] = useState<'add' | 'set'>('set')
  const [busy, setBusy] = useState(false)
  const [celebration, setCelebration] = useState('')
  const celebrated = useRef(new Set<string>())
  const activeAccount = useRef(account)
  const sequence = useRef<Promise<unknown>>(Promise.resolve())
  activeAccount.current = account
  const logs = displayedLogs(state)

  function run(work: () => Promise<void>) {
    setBusy(true)
    const owner = account
    const next = sequence.current.then(async () => {
      if (activeAccount.current !== owner) return
      if (navigator.locks && owner) await navigator.locks.request('daymark:' + owner, async () => {
        if (activeAccount.current === owner) await work()
      })
      else await work()
    }).catch(error => { if (activeAccount.current === owner) setMessage(errorMessage(error)) })
    sequence.current = next
    void next.finally(() => { if (sequence.current === next) setBusy(false) })
  }
  function show(owner: string, next: Store) {
    if (activeAccount.current === owner) setState(next)
  }
  async function refreshAccount(owner: string) {
    try {
      show(owner, await sync(owner))
      if (activeAccount.current === owner) setMessage('')
    } catch (error) {
      show(owner, await load(owner))
      throw error
    }
  }
  useEffect(() => {
    if (!remote) return
    const { data } = remote.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') rememberOwner(null)
      setAccount(session?.user.id ?? (navigator.onLine ? null : offlineOwner()))
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    const update = () => { setOnline(navigator.onLine); setNow(new Date()) }
    const onRoute = () => {
      setPage(route())
      window.scrollTo(0, 0)
    }
    const timer = setInterval(update, 15_000)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    window.addEventListener('focus', update)
    window.addEventListener('hashchange', onRoute)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
      window.removeEventListener('focus', update)
      window.removeEventListener('hashchange', onRoute)
    }
  }, [])
  useEffect(() => {
    setLoadedAccount(null)
    setEditing(null)
    setEntry(null)
    if (!account) return
    let current = true
    void load(account).then(cached => {
      if (!current) return
      show(account, cached)
      setLoadedAccount(account)
    }).catch(error => setMessage(errorMessage(error)))
    return () => { current = false }
  }, [account])
  useEffect(() => {
    if (!celebration) return
    const timer = setTimeout(() => setCelebration(''), 3500)
    return () => clearTimeout(timer)
  }, [celebration])
  useEffect(() => {
    if (!remote || !account || !online || !ready) return
    const refresh = () => run(() => refreshAccount(account))
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [account, online, ready])

  function saveEntry(habit: Habit, date: string, amount: number | null, add = false) {
    const owner = account
    if (!owner) return
    run(async () => {
      const current = await load(owner)
      if (activeAccount.current !== owner) return
      const base = current.logs.find(log => log.habit === habit.id && log.day === date)?.revision ?? 0
      const previous = add ? displayedLogs(current).find(log => log.habit === habit.id && log.day === date)?.value ?? 0 : 0
      const nextValue = amount === null ? null : (Math.round(previous * 100) + Math.round(amount * 100)) / 100
      if (nextValue !== null && (!Number.isFinite(nextValue) || nextValue < 0 || nextValue > 1_000_000_000)) {
        throw new Error('Enter a value that keeps the recorded total between 0 and 1,000,000,000.')
      }
      const change = { id: newRecordId(), habit: habit.id, day: date, value: nextValue, base }
      const next = remote
        ? { ...current, queue: queueChange(current.queue, change),
          rejected: current.rejected?.filter(item => item.habit !== habit.id || item.day !== date) }
        : { ...current, logs: withLog(current.logs, { ...change, revision: base + 1 }) }
      await persist(owner, next)
      try { localStorage.removeItem(timerKey(owner, habit.id, date)) } catch { /* The check-in is already saved. */ }
      show(owner, next)
      setEntry(null)
      const celebrationKey = owner + ':' + date
      if (date === today && amount !== null && !celebrated.current.has(celebrationKey)
        && !dailyChallenge(current.habits, displayedLogs(current), date).complete
        && dailyChallenge(next.habits, displayedLogs(next), date).complete) {
        celebrated.current.add(celebrationKey)
        setCelebration('Daily challenge cleared!')
      }
      if (remote && navigator.onLine) await refreshAccount(owner)
    })
  }
  function saveHabit(habit: Habit) {
    const owner = account
    if (!owner) return
    run(async () => {
      if (activeAccount.current !== owner) return
      if (remote) {
        await rpc('daymark_save_habit', { draft: habit })
        setEditing(null)
        await refreshAccount(owner)
      } else {
        const current = await load(owner)
        const habits = current.habits.some(item => item.id === habit.id)
          ? current.habits.map(item => item.id === habit.id ? habit : item) : [...current.habits, habit]
        const next = { ...current, habits }
        await persist(owner, next)
        show(owner, next)
      }
      setEditing(null)
    })
  }
  function openEntry(habit: Habit, date: string, editHistory = false) {
    const previous = logs.find(log => log.habit === habit.id && log.day === date)?.value
    const goal = goalOn(habit, date)
    const add = !editHistory && goal?.mode === 'build' && goal.measure !== 'check' && previous != null
    setEntryMode(add ? 'add' : 'set')
    setValue(add || previous == null ? '' : String(previous))
    setMessage('')
    setEntry({ habit, day: date, allowTimer: date === today && !editHistory })
  }
  const needsNetwork = Boolean(remote && !online)
  const listed = state.habits.filter(habit => scheduled(habit, day))
  const loggedToday = page === 'Today' && day === today
    ? listed.filter(habit => logs.some(log => log.habit === habit.id && log.day === today && log.value !== null)).length
    : 0
  const challenge = dailyChallenge(state.habits, logs, today)
  const nextHabit = page === 'Arcade' && (challenge.remaining[0] ?? state.habits.find(habit => {
    const result = stats(habit, today, today, logs)
    return result?.goal.mode === 'build' && result.state === 'In progress'
  }))
  const nextGoal = nextHabit && goalOn(nextHabit, today)
  const nextProgress = nextHabit && stats(nextHabit, today, today, logs)
  const tomorrowDate = shift(today, 1)
  const tomorrowHabits = page === 'Arcade' ? state.habits.filter(habit => scheduled(habit, tomorrowDate)) : []
  const tomorrowHabit = tomorrowHabits.find(habit => habit.id === (nextHabit && nextHabit.id))
    ?? tomorrowHabits.find(habit => goalOn(habit, tomorrowDate).mode === 'build') ?? tomorrowHabits[0]
  const tomorrowGoal = tomorrowHabit && goalOn(tomorrowHabit, tomorrowDate)
  const entryGoal = entry && goalOn(entry.habit, entry.day)
  const recordedEntry = entry && logs.find(log => log.habit === entry.habit.id && log.day === entry.day)?.value
  const entryStats = entry && stats(entry.habit, entry.day, today, logs)
  const draftAmount = value.trim() ? Number(value) : NaN
  const draftTotal = entryStats && Number.isFinite(draftAmount) && draftAmount >= 0
    ? Math.round((entryStats.total + draftAmount - (entryMode === 'set' ? recordedEntry || 0 : 0)) * 100) / 100
    : null
  const progressHabit = state.habits.find(habit => habit.id === selectedHabit)
  const currentWeek = monday(day)
  const rejected = ready ? state.rejected ?? [] : []
  const status = remote ? (!online ? 'Offline' : rejected.length ? 'Sync needs attention' : ready && state.queue.length ? 'Pending sync' : 'Private workspace') : 'Local preview'

  if (!account) return <main className="signin"><img src={appMark} alt="" /><h1>Habitivity</h1><p>Your private habit tracker.</p>
    <button className="primary" onClick={() => { void remote?.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appRoot } }).then(({ error }) => { if (error) setMessage(error.message) }) }}>Continue with Google</button>
    {message && <p role="alert">{message}</p>}</main>

  const preferences = savedPreferences?.account === account ? savedPreferences.value : loadPreferences(account)
  const cloud = remote
  return <div className="shell">
    <aside className="sidebar">
      <a className="brand" href="#today"><img src={appMark} alt="" /> Habitivity</a>
      <nav aria-label="Main navigation">{pages.map(({ label, icon: Icon }) => <a key={label} href={'#' + label.toLowerCase()} onClick={label === 'Today' ? () => selectDate('') : undefined} aria-current={page === label ? 'page' : undefined}><Icon size={19} aria-hidden="true"/>{label}</a>)}</nav>
      <div className="workspace">{online ? <Cloud size={18} aria-hidden="true"/> : <CloudOff size={18} aria-hidden="true"/>} {status}</div>
    </aside>
    <main className="content">
      <header className="top"><div>{page !== 'Settings' && <p className="date">{formatDay(today, { weekday: 'long', month: 'long', day: 'numeric' })}</p>}<h1>{page}</h1></div>
        {page !== 'Settings' && <button className="primary" disabled={needsNetwork || !ready} onClick={() => setEditing('new')}><Plus size={19}/> New habit</button>}
      </header>
      {message && <div className="notice" role="alert"><span>{message}</span><div className="actions">{remote && online && <button disabled={busy || !ready} onClick={() => run(() => refreshAccount(account))}>Retry sync</button>}<button className="icon" aria-label="Dismiss message" onClick={() => setMessage('')}><X size={18}/></button></div></div>}
      {!ready && <p role="status">Loading your habits…</p>}
      {rejected.length > 0 && <section className="notice conflict" aria-label="Check-ins that could not sync">
        {rejected.map(change => {
          const habit = state.habits.find(item => item.id === change.habit)
          return <div key={change.id}>
            <strong>{habit?.name ?? 'Unavailable habit'} · {formatDay(change.day, { dateStyle: 'medium' })}</strong>
            <p>Could not sync {change.value === null ? 'clearing this entry' : 'the value ' + change.value}. {change.reason}</p>
            <div className="actions">
              {habit && scheduled(habit, change.day) && change.day <= today && change.reason !== 'Habit is unavailable.' &&
                <button disabled={busy} onClick={() => {
                  openEntry(habit, change.day, true)
                  setValue(change.value === null ? '' : String(change.value))
                }}>Edit check-in</button>}
              <button disabled={busy} onClick={() => run(async () => {
                const current = await load(account)
                const next = { ...current, rejected: current.rejected?.filter(item => item.id !== change.id) }
                await persist(account, next)
                show(account, next)
              })}>Dismiss unsynced change</button>
            </div>
          </div>
        })}
      </section>}
      {ready && state.conflicts.length > 0 && <section className="notice conflict" aria-label="Sync conflicts">{state.conflicts.map(conflict => {
        const current = state.logs.find(log => log.habit === conflict.habit && log.day === conflict.day) ?? conflict.previous
        return <div key={conflict.id}><strong>{state.habits.find(h => h.id === conflict.habit)?.name ?? 'Habit'} · {conflict.day}</strong>
          <p>Choose the value to keep. Other device: {String(current.value ?? 'cleared')}. This edit: {String(conflict.proposed ?? 'cleared')}.</p>
          <div className="actions">{[true, false].map(keep => <button key={String(keep)} disabled={needsNetwork || busy} onClick={() => run(async () => {
            await rpc('daymark_resolve', { conflict_id: conflict.id, keep_proposed: keep, expected: current.revision })
            await refreshAccount(account)
          })}>{keep ? 'Keep this edit' : 'Keep other value'}</button>)}</div>
        </div>
      })}</section>}
      {ready && page === 'Today' && <>
        <section className="today-overview" aria-label="Today's activity">
          <div className="today-overview-copy">
            {preferences.name && <ProfileAvatar avatar={preferences.avatar}/>}
            <div><h2>{preferences.name ? 'Hi, ' + preferences.name : 'Your daily journal'}</h2>
              <p>{day !== today ? 'You’re viewing another date.' : listed.length
                ? loggedToday === listed.length ? 'You’ve logged every scheduled habit today.' : 'Log your habits as you go.'
                : 'No habits scheduled for today.'}</p></div>
          </div>
          {day === today && listed.length > 0 && <div className="today-overview-progress">
            <span><strong>{loggedToday} / {listed.length}</strong> logged</span>
            <progress aria-label="Habits logged today" max={listed.length} value={loggedToday}/>
          </div>}
        </section>
        <section className="week-panel" aria-label="Choose a date">
          <div className="section-heading"><h2>{formatDay(day, { month: 'long', year: 'numeric' })}</h2><div className="actions"><button className="icon" aria-label="Previous week" onClick={() => selectDate(shift(day, -7))}><ArrowLeft size={18}/></button><button className="icon" aria-label="Next week" onClick={() => selectDate(shift(day, 7))}><ArrowRight size={18}/></button><button onClick={() => selectDate('')}>Today</button></div></div>
          <div className="week">{weekDays.map((label, index) => {
            const date = shift(currentWeek, index)
            return <button key={date} className={date === day ? 'chosen' : ''} aria-pressed={date === day} aria-label={formatDay(date, { dateStyle: 'full' })} onClick={() => selectDate(date)}><small>{label}</small><strong>{Number(date.slice(-2))}</strong>{date === today && <span className="today-dot"/>}</button>
          })}</div>
        </section>
        <div className="section-heading list-title"><h2>{day === today ? 'Daily check-in' : formatDay(day, { weekday: 'long', month: 'short', day: 'numeric' })}</h2><span>{listed.length} scheduled</span></div>
        {!listed.length && <div className="empty"><Sprout size={27}/><h3>{state.habits.length ? 'Nothing scheduled' : 'Create your first habit'}</h3><p>{state.habits.length ? 'Select another date to see its habits.' : 'Choose a template or define a goal of your own.'}</p>{!state.habits.length && <button className="primary" disabled={needsNetwork} onClick={() => setEditing('new')}><Plus size={18}/> Add a habit</button>}</div>}
        <div className="list">{listed.map(habit => {
          const result = stats(habit, day, today, logs)!
          const logged = logs.find(log => log.habit === habit.id && log.day === day)?.value
          const checkedOff = result.goal.measure === 'check' && logged === 1
          const hasEntry = result.goal.measure === 'check' ? checkedOff : logged != null
          const complete = hasEntry && result.state === 'Done'
          const LogIcon = complete ? Check : result.goal.measure === 'check'
            ? checkedOff ? Undo2 : Circle
            : hasEntry ? Pencil : Plus
          const pending = state.queue.some(change => change.habit === habit.id && change.day === day)
          const detail = limitDetail(result)
          return <article className="habit-row" key={habit.id}><HabitIcon habit={habit} mode={result.goal.mode}/>
            <div className="habit-name"><h3>{habit.name}</h3><p>{goalText(result.goal)} {result.goal.cadence === 'weekly' ? '· weekly' : ''}{pending ? ' · Pending sync' : ''}</p>
              {detail && <p>{detail}</p>}
              {result.goal.mode === 'build' && result.goal.measure !== 'check' && result.state === 'In progress' && result.total > 0 && <progress className="habit-progress" aria-label={habit.name + ' goal progress'} max={result.goal.target} value={result.total}/>}
            </div>
            <div className="row-result"><strong>{result.total} / {result.goal.target}</strong><small>{result.state}</small></div>
            <button className={'icon log' + (complete ? ' complete' : '')} disabled={day > today || busy} aria-label={result.goal.measure === 'check' ? (checkedOff ? 'Undo ' : 'Check off ') + habit.name : 'Log ' + habit.name} onClick={() => result.goal.measure === 'check' ? saveEntry(habit, day, checkedOff ? null : 1) : openEntry(habit, day)}><LogIcon size={21} aria-hidden="true"/></button>
          </article>
        })}</div>
        {preferences.showChallenge && day === today && challenge.target > 0 && <a className="today-challenge-link" href="#arcade">
          <Gamepad2 size={20} aria-hidden="true"/>
          <span><strong>Daily check-in challenge</strong><small>{challenge.complete ? 'Cleared' : `${challenge.count} of ${challenge.target} check-ins`}</small></span>
          <ArrowRight size={18} aria-hidden="true"/>
        </a>}
      </>}
      {ready && page === 'Settings' && <Settings key={account} preferences={preferences} save={value => {
        storePreferences(account, value)
        setSavedPreferences({ account, value })
      }} state={state} syncStatus={status} canSync={online && !busy}
        syncNow={cloud ? () => run(() => refreshAccount(account)) : undefined}
        signOut={cloud ? (removeLocal = false) => run(async () => {
          const { error } = await cloud.auth.signOut({ scope: 'local' })
          if (error) throw error
          setMessage('')
          if (removeLocal) {
            try {
              await removeAccountCache(account)
              localStorage.removeItem('habitivity.settings:' + account)
              localStorage.removeItem('habitivity.personal-quests:' + account)
              for (const key of Object.keys(localStorage)) {
                if (key.startsWith(timerPrefix(account))) localStorage.removeItem(key)
              }
              setSavedPreferences(undefined)
            } catch { setMessage('Signed out. This browser could not remove all local data.') }
          }
        }) : undefined}/>}
      {ready && page === 'Habits' && <><div className="section-heading list-title"><h2>Your habits</h2>{state.habits.length > 0 &&
        <button onClick={() => exportActivity(state)}><Download size={17} aria-hidden="true"/> Export activity</button>}</div>
        {!state.habits.length && <div className="empty"><ListChecks size={28}/><h3>No habits yet</h3><p>Add a habit to set your first goal.</p></div>}
        <div className="list">{state.habits.map(habit => {
          const latest = habit.goals.at(-1)!
          const goal = latest.cadence === 'once' ? latest : goalOn(habit, today) ?? latest
          const occurrence = goal.cadence === 'once' && goal.date
          return <article className="habit-row" key={habit.id}><HabitIcon habit={habit} mode={goal.mode}/><div className="habit-name"><h3>{habit.name}</h3><p>{goalText(goal)} · {habit.archived ? 'Archived' : occurrence
            ? <a className="habit-date" href="#today" onClick={() => selectDate(occurrence)}>{formatDay(occurrence, { dateStyle: 'medium' })}</a>
            : scheduleLabels[scheduleChoice(goal)]}</p></div><button disabled={needsNetwork || Boolean(habit.archived)} onClick={() => setEditing(habit)}>Edit</button></article>
        })}</div></>}
      {ready && page === 'Progress' && <>
        {state.habits.length > 0 && <div className="progress-picker">
          <label htmlFor="progress-habit">Habit</label>
          <select id="progress-habit" value={progressHabit?.id ?? ''} onChange={event => setSelectedHabit(event.target.value)}>
            <option value="">All habits</option>
            {state.habits.map(habit => <option key={habit.id} value={habit.id}>{habit.name}</option>)}
          </select>
        </div>}
        {progressHabit
          ? <Progress key={progressHabit.id} habit={progressHabit} today={today} logs={logs} openEntry={(habit, date) => openEntry(habit, date, true)}/>
          : <ActivityOverview habits={state.habits} logs={logs} today={today}/>}
      </>}
      {ready && page === 'Arcade' && <Arcade key={account} account={account} habits={state.habits} logs={logs} today={today}
        challenge={challenge} quest={weeklyQuest(state.habits, logs, today)} streak={challengeStreak(state.habits, logs, today)}
        next={nextHabit && nextGoal ? {
          name: nextHabit.name,
          goal: nextProgress && nextProgress.total > 0 && nextGoal.mode === 'build'
            ? `${nextProgress.total} / ${nextGoal.target} ${nextGoal.unit}${nextGoal.cadence === 'weekly' ? ' this week' : ''}`
            : goalText(nextGoal),
          isFollowUp: challenge.remaining.length === 0,
          open: () => openEntry(nextHabit, today),
        } : undefined}
        tomorrow={{
          date: tomorrowDate,
          suggestion: tomorrowHabit && tomorrowGoal ? {
            name: tomorrowHabit.name,
            step: tomorrowGoal.measure === 'check'
              ? 'Do one check-in when you have a moment.'
              : tomorrowGoal.cadence === 'weekly'
                ? 'Make one entry toward your weekly goal.'
                : `Start with one check-in. Your goal is ${goalText(tomorrowGoal).toLowerCase()}.`,
          } : undefined,
          open: () => { selectDate(tomorrowDate); location.hash = 'today' },
        }} add={() => setEditing('new')} canAdd={!needsNetwork}/>}
    </main>
    <div className="celebration-container" role="status" aria-live="polite">
      {ready && celebration && <div className="celebration"><Sparkles size={20} aria-hidden="true"/>{celebration}</div>}
    </div>
    {ready && editing && <Modal title={editing === 'new' ? 'New habit' : 'Edit habit'} close={() => setEditing(null)}><HabitForm habit={editing === 'new' ? undefined : editing} today={today} busy={busy || needsNetwork} save={saveHabit}/>{message && <p role="alert">{message}</p>}</Modal>}
    {ready && entry && entryGoal && <Modal title={entry.habit.name} close={() => setEntry(null)}>
      <form onSubmit={event => {
        event.preventDefault()
        if (entryGoal.measure === 'check') saveEntry(entry.habit, entry.day, 1)
        else if (value !== '') saveEntry(entry.habit, entry.day, Number(value), entryMode === 'add')
      }}>
        <p>{formatDay(entry.day, { dateStyle: 'full' })}</p>
        {limitDetail(entryStats) && <p>{limitDetail(entryStats)}</p>}
        {entryStats && entryGoal.mode === 'build' && entryGoal.measure !== 'check' && <div className="entry-progress">
          <p>{entryStats.total} / {entryGoal.target} {entryGoal.unit} {entryGoal.cadence === 'weekly' ? 'this week' : 'logged'}</p>
          <progress className="habit-progress" aria-label={draftTotal === null ? 'Current goal progress' : 'Progress after saving'} value={Math.min(draftTotal ?? entryStats.total, entryGoal.target)} max={entryGoal.target}/>
          {draftTotal !== null && draftTotal !== entryStats.total && <p className="entry-estimate">After saving: {draftTotal} / {entryGoal.target} {entryGoal.unit}</p>}
        </div>}
        {recordedEntry != null && (entryGoal.mode === 'build' && entryGoal.measure !== 'check'
          || entryGoal.mode === 'limit' && entryGoal.measure === 'duration') && <div className="actions" role="group" aria-label="Check-in mode">
          {(['add', 'set'] as const).map(mode => <button key={mode} type="button" aria-pressed={entryMode === mode} onClick={() => {
            if (entryMode === mode) return
            setEntryMode(mode)
            setValue(mode === 'set' ? String(recordedEntry) : '')
          }}>{mode === 'add' ? 'Add progress' : 'Set total'}</button>)}
        </div>}
        {entryGoal.measure === 'duration' && entryGoal.unit === 'min' && entryGoal.mode !== 'quit' &&
          (entry.allowTimer || hasSavedTimer(timerKey(account, entry.habit.id, entry.day))) &&
          <HabitTimer key={entry.habit.id + ':' + entry.day} storageKey={timerKey(account, entry.habit.id, entry.day)} target={entryGoal.target} onUse={minutes => {
            setEntryMode(recordedEntry == null ? 'set' : 'add')
            setValue(String(minutes))
          }}/>}
        {entryGoal.measure !== 'check' && <label>{entryMode === 'add' ? 'Amount to add' : 'Recorded value'} {entryGoal.unit}
          <input required type="number" min={entryMode === 'add' ? '0.01' : '0'} max={1_000_000_000} step="0.01" value={value} onChange={event => setValue(event.target.value)}/>
        </label>}
        <div className="actions">
          {entryMode === 'set' && recordedEntry != null && <button type="button" disabled={busy} onClick={() => saveEntry(entry.habit, entry.day, null)}>Clear entry</button>}
          {entryGoal.mode !== 'build' && <button type="button" disabled={busy} onClick={() => saveEntry(entry.habit, entry.day, 0)}>Confirm zero</button>}
          <button className="primary" disabled={busy}>{entryGoal.measure === 'check' ? 'Check off habit' : 'Save check-in'}</button>
        </div>
        {message && <p role="alert">{message}</p>}
      </form>
    </Modal>}
  </div>
}

function Modal({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} onCancel={close} aria-labelledby="dialog-title"><div className="section-heading"><h2 id="dialog-title">{title}</h2><button className="icon" aria-label="Close dialog" onClick={close}><X size={20}/></button></div>{children}</dialog>
}

function HabitForm({ habit, today, busy, save }: { habit?: Habit; today: string; busy: boolean; save: (habit: Habit) => void }) {
  const [habitId] = useState(() => habit?.id ?? newRecordId())
  const active = habit && (goalOn(habit, today) ?? habit.goals[0])
  const recent = habit?.goals.at(-1)
  const [name, setName] = useState(habit?.name ?? '')
  const [color, setColor] = useState(habit?.color ?? colors[0])
  const [goal, setGoal] = useState<Goal>(recent ?? { effective: today, mode: 'build', measure: 'check', target: 1, unit: 'times', cadence: 'daily', days: [0, 1, 2, 3, 4] })
  const [formError, setFormError] = useState('')
  const [templateName, setTemplateName] = useState('')
  const [measurement, setMeasurement] = useState(measurementId(goal))
  const [schedule, setSchedule] = useState(scheduleChoice(goal))
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || (goal.cadence === 'days' && !goal.days.length) || !goal.unit.trim()) {
      setFormError('Enter a name and unit, and select at least one day for a custom schedule.')
      return
    }
    const next: Goal = { ...goal, days: [...goal.days].sort(), unit: goal.unit.trim(), target: goal.mode === 'quit' ? 0 : goal.measure === 'check' && goal.cadence !== 'weekly' ? 1 : goal.target }
    if (next.cadence !== 'once') delete next.date
    else if (!habit && next.date) next.effective = next.date < today ? next.date : today
    if (next.cadence === 'once' && !next.date) {
      setFormError('Choose the date for this one-time habit.')
      return
    }
    const different = !recent || Object.keys(next).some(key => key !== 'effective' && JSON.stringify(next[key as keyof Goal]) !== JSON.stringify(recent[key as keyof Goal]))
    let goals = habit?.goals ?? []
    if (!habit) goals = [next]
    else if (different && active) {
      next.effective = recent && recent.effective > today && recent === active ? recent.effective : goalChangeDate(today, active, next)
      if (next.date && next.date < next.effective) {
        setFormError('Choose a date on or after ' + formatDay(next.effective, { dateStyle: 'long' }) + ' to change this goal.')
        return
      }
      goals = [...goals.filter(version => version.effective <= today && version.effective < next.effective), next]
    }
    save({ id: habitId, name: name.trim(), color, archived: habit?.archived ?? null, goals })
  }
  return <form onSubmit={submit}>
    <label>Habit name<input required placeholder="e.g. Practice drums" maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label>
    {!habit && <details className="habit-options"><summary>Use a template</summary><label>Start from a template<select value={templateName} onChange={event => {
      const template = templates.find(item => item.name === event.target.value)
      setTemplateName(event.target.value)
      if (template) {
        setName(template.name)
        const next = { ...goal, mode: template.mode, measure: template.measure, target: template.target, unit: template.unit, cadence: template.cadence ?? 'daily' }
        setMeasurement(measurementId(next))
        setSchedule(scheduleChoice(next))
        setGoal(next)
      }
    }}><option value="">Custom habit</option>{templates.map(template => <option key={template.name}>{template.name}</option>)}</select></label></details>}
    <div className="form-grid"><label>Goal type<select value={goal.mode} onChange={event => {
      const mode = event.target.value as Goal['mode']
      if (mode !== 'build' && goal.measure === 'check') setMeasurement('count')
      setGoal({ ...goal, mode, target: mode === 'quit' ? 0 : Math.max(1, goal.target), measure: mode === 'build' ? goal.measure : goal.measure === 'check' ? 'count' : goal.measure })
    }}><option value="build">Build</option><option value="limit">Limit</option><option value="quit">Quit</option></select></label>
    <label>Measurement<select value={measurement} onChange={event => {
      const choice = measurements.find(item => item.id === event.target.value)!
      setMeasurement(choice.id)
      setGoal({ ...goal, measure: choice.measure, unit: choice.unit })
    }}>{measurements.filter(item => goal.mode === 'build' || item.measure !== 'check').map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label></div>
    <div className="form-grid">
      <label>Schedule<select value={schedule} onChange={event => {
        const choice = event.target.value as ScheduleChoice
        setSchedule(choice)
        const preset = choice === 'weekdays' ? weekdayPreset : choice === 'weekends' ? weekendPreset : undefined
        const cadence = choice === 'weekdays' || choice === 'weekends' ? 'days' : choice
        setGoal({ ...goal, cadence, days: preset ?? goal.days, date: cadence === 'once' ? goal.date ?? today : undefined })
      }}>
        <option value="daily">Every day</option><option value="weekdays">Weekdays (Mon–Fri)</option>
        <option value="weekends">Weekends (Sat–Sun)</option><option value="days">Choose days</option>
        <option value="weekly">Weekly total</option><option value="once">Specific date</option>
      </select></label>
      {goal.cadence === 'once' && <label>Scheduled date<input required type="date" value={goal.date ?? ''} onChange={event => setGoal({ ...goal, date: event.target.value })}/></label>}
    </div>
    {schedule === 'days' && <fieldset><legend>Days to repeat</legend><div className="weekday-form">{weekDays.map((label, index) => <label key={label}><input type="checkbox" checked={goal.days.includes(index)} onChange={event => setGoal({ ...goal, days: event.target.checked ? [...goal.days, index] : goal.days.filter(day => day !== index) })}/>{label}</label>)}</div></fieldset>}
    <div className="form-grid">{goal.mode !== 'quit' && (goal.measure !== 'check' || goal.cadence === 'weekly') && <label>{goal.mode === 'limit' ? 'Maximum' : 'Target'}{goal.unit ? ` (${goal.unit})` : ''}<input required type="number" min={goal.mode === 'limit' ? '0' : goal.measure === 'check' ? '1' : '0.01'} max={goal.measure === 'check' ? 7 : 1_000_000_000} step={goal.measure === 'check' ? 1 : '0.01'} value={Number.isNaN(goal.target) ? '' : goal.target} onChange={event => setGoal({ ...goal, target: event.target.valueAsNumber })}/></label>}
    {goal.measure !== 'check' && <label>Unit<input required maxLength={24} value={goal.unit} onChange={event => setGoal({ ...goal, unit: event.target.value })}/></label>}</div>
    <details className="habit-options"><summary>More settings</summary><div className="form-grid">
      {!habit && goal.cadence !== 'once' && <label>Start date<input required type="date" value={goal.effective} onChange={event => setGoal({ ...goal, effective: event.target.value })}/></label>}
      <label>Color<select value={color} onChange={event => setColor(event.target.value)}>{colors.map(option => <option key={option}>{option}</option>)}</select></label>
    </div></details>
    {habit && <p>Goal changes apply from the next day or week. Past goals stay in your history.</p>}
    {formError && <p role="alert">{formError}</p>}
    <div className="actions">{habit && !habit.archived && <button type="button" disabled={busy} onClick={() => save({ ...habit, archived: active?.cadence === 'weekly' ? shift(monday(today), 7) : shift(today, 1) })}>Archive habit</button>}<button className="primary" disabled={busy}>Save habit</button></div>
  </form>
}

function Progress({ habit, today, logs, openEntry }: { habit: Habit; today: string; logs: ReturnType<typeof displayedLogs>; openEntry: (habit: Habit, day: string) => void }) {
  const oneTimeDate = habit.goals.at(-1)?.date
  const [month, setMonth] = useState((oneTimeDate ?? today).slice(0, 7) + '-01')
  const first = monday(month)
  const days = Array.from({ length: 42 }, (_, index) => shift(first, index))
  const monthPeriods = new Map(days.filter(day => day.startsWith(month.slice(0, 7))).map(day => stats(habit, day, today, logs)).filter(result => result?.closed).map(result => [result!.start, result!]))
  const met = [...monthPeriods.values()].filter(period => period.met).length
  const changeMonth = (step: number) => {
    const date = new Date(month + 'T12:00:00Z')
    date.setUTCMonth(date.getUTCMonth() + step)
    setMonth(date.toISOString().slice(0, 10))
  }
  return <><div className="progress-controls"><div><strong>{monthPeriods.size ? Math.round(met / monthPeriods.size * 100) + '%' : '—'}</strong><p>{met} of {monthPeriods.size} closed goals met</p></div></div>
    <section className="week-panel"><div className="section-heading"><h2>{formatDay(month, { month: 'long', year: 'numeric' })}</h2><div className="actions"><button className="icon" aria-label="Previous month" onClick={() => changeMonth(-1)}><ArrowLeft size={18}/></button><button className="icon" aria-label="Next month" onClick={() => changeMonth(1)}><ArrowRight size={18}/></button></div></div>
    <div className="calendar">{weekDays.map(day => <small key={day}>{day}</small>)}{days.map(day => {
      const result = stats(habit, day, today, logs)
      const log = logs.find(item => item.habit === habit.id && item.day === day)
      const provisional = result?.state === 'Done' && !result.closed && result.goal.mode !== 'build'
      const done = result?.state === 'Done' && !provisional
      const symbol = done ? '✓' : result?.state === 'Missed' || result?.state === 'Over limit' ? '×' : result?.state === 'Unlogged' ? '·' : '–'
      const label = provisional ? 'Period open' : result?.state ?? 'Rest day'
      return <button key={day} disabled={!result || day > today} className={done ? 'met' : ''} aria-label={formatDay(day, { dateStyle: 'full' }) + ', ' + label + (log?.value != null ? ', recorded ' + log.value : '')} onClick={() => openEntry(habit, day)}><strong>{Number(day.slice(-2))}</strong><span>{symbol} {log?.value ?? ''}</span></button>
    })}</div><p className="legend">✓ Done &nbsp; × Missed or over limit &nbsp; · Unlogged &nbsp; – Rest, scheduled, or in progress</p></section></>
}

createRoot(document.getElementById('root')!).render(<App/>)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(appBase + 'sw.js').catch(console.error)
}

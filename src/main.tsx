import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, ArrowLeft, ArrowRight, CalendarDays, Check, Circle, Cloud, CloudOff, LayoutGrid, Leaf, ListChecks, LogOut, Plus, Sprout, Target, X } from 'lucide-react'
import { accountToday, colors, formatDay, goalChangeDate, goalOn, monday, scheduled, shift, stats, weekDays, type Goal, type Habit } from './domain'
import { displayedLogs, emptyStore, load, offlineOwner, persist, rememberOwner, remote, rpc, sync, withLog, type Store } from './data'
import './style.css'

const pages = [{ label: 'Today', icon: CalendarDays }, { label: 'Habits', icon: LayoutGrid }, { label: 'Progress', icon: Activity }] as const
function route() { return pages.find(page => page.label.toLowerCase() === location.hash.slice(1))?.label ?? 'Today' }
const templates: { name: string; mode: Goal['mode']; measure: Goal['measure']; target: number; unit: string }[] = [
  { name: 'Read', mode: 'build', measure: 'custom', target: 20, unit: 'pages' },
  { name: 'Move outdoors', mode: 'build', measure: 'duration', target: 20, unit: 'min' },
  { name: 'Limit scrolling', mode: 'limit', measure: 'duration', target: 30, unit: 'min' },
  { name: 'Smoke-free day', mode: 'quit', measure: 'count', target: 0, unit: 'times' },
]
function goalText(goal: Goal) {
  if (goal.mode === 'quit') return 'Zero activity'
  if (goal.measure === 'check') return goal.cadence === 'weekly' ? goal.target + ' check-ins' : 'One check-in'
  return (goal.mode === 'limit' ? 'Up to ' : '') + goal.target + ' ' + goal.unit
}
function errorMessage(error: unknown) { return error instanceof Error ? error.message : String(error) }

function App() {
  const [account, setAccount] = useState<string | null>(() => remote ? (navigator.onLine ? null : offlineOwner()) : 'local-preview')
  const [state, setState] = useState(emptyStore)
  const [loadedAccount, setLoadedAccount] = useState<string | null>(null)
  const ready = account !== null && loadedAccount === account
  const [online, setOnline] = useState(navigator.onLine)
  const [message, setMessage] = useState(() => new URLSearchParams(location.search).get('error_description') ?? new URLSearchParams(location.hash.slice(1)).get('error_description') ?? '')
  const [page, setPage] = useState(route)
  const [now, setNow] = useState(() => new Date())
  const today = accountToday(state.zone, now)
  const [selectedDate, selectDate] = useState('')
  const day = selectedDate || today
  const [selectedHabit, setSelectedHabit] = useState('')
  const [editing, setEditing] = useState<Habit | 'new' | null>(null)
  const [entry, setEntry] = useState<{ habit: Habit; day: string } | null>(null)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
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
    const onRoute = () => setPage(route())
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
    if (!remote || !account || !online || !ready) return
    const refresh = () => run(async () => show(account, await sync(account)))
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [account, online, ready])

  function saveEntry(habit: Habit, date: string, amount: number | null) {
    const owner = account
    if (!owner) return
    run(async () => {
      const current = await load(owner)
      if (activeAccount.current !== owner) return
      const base = current.logs.find(log => log.habit === habit.id && log.day === date)?.revision ?? 0
      const change = { id: crypto.randomUUID(), habit: habit.id, day: date, value: amount, base }
      const next = remote
        ? { ...current, queue: [...current.queue.filter(item => item.habit !== habit.id || item.day !== date), change] }
        : { ...current, logs: withLog(current.logs, { ...change, revision: base + 1 }) }
      await persist(owner, next)
      show(owner, next)
      setEntry(null)
      if (remote && navigator.onLine) show(owner, await sync(owner))
    })
  }
  function saveHabit(habit: Habit) {
    const owner = account
    if (!owner) return
    run(async () => {
      if (activeAccount.current !== owner) return
      if (remote) {
        await rpc('daymark_save_habit', { draft: habit })
        show(owner, await sync(owner))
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
  function openEntry(habit: Habit, date: string) {
    const previous = logs.find(log => log.habit === habit.id && log.day === date)?.value
    setValue(previous == null ? '' : String(previous))
    setEntry({ habit, day: date })
  }
  const needsNetwork = Boolean(remote && !online)
  const listed = state.habits.filter(habit => scheduled(habit, day))
  const progressHabit = state.habits.find(habit => habit.id === selectedHabit) ?? state.habits[0]
  const currentWeek = monday(day)
  const status = remote ? (!online ? 'Offline' : ready && state.queue.length ? 'Pending sync' : 'Private workspace') : 'Local preview'

  if (!account) return <main className="signin"><img src="/mark.svg" alt="" /><h1>Daymark</h1><p>Your private habit tracker.</p>
    <button className="primary" onClick={() => { void remote?.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } }).then(({ error }) => { if (error) setMessage(error.message) }) }}>Continue with Google</button>
    {message && <p role="alert">{message}</p>}</main>

  return <div className="shell">
    <aside className="sidebar">
      <a className="brand" href="#today"><img src="/mark.svg" alt="" /> Daymark</a>
      <nav aria-label="Main navigation">{pages.map(({ label, icon: Icon }) => <a key={label} href={'#' + label.toLowerCase()} aria-current={page === label ? 'page' : undefined}><Icon size={19} aria-hidden="true"/>{label}</a>)}</nav>
      <div className="workspace">{online ? <Cloud size={18}/> : <CloudOff size={18}/>} {status}{remote && <button className="icon" disabled={busy || !online} aria-label="Sign out" onClick={() => { void remote?.auth.signOut({ scope: 'local' }).then(({ error }) => { if (error) setMessage(error.message) }) }}><LogOut size={17}/></button>}</div>
    </aside>
    <main className="content">
      <header className="top"><div><p className="date">{formatDay(today, { weekday: 'long', month: 'long', day: 'numeric' })}</p><h1>{page}</h1></div>
        <button className="primary" disabled={needsNetwork || !ready} onClick={() => setEditing('new')}><Plus size={19}/> New habit</button>
      </header>
      {message && <div className="notice" role="alert"><span>{message}</span><div className="actions">{remote && online && <button disabled={busy || !ready} onClick={() => run(async () => { show(account, await sync(account)); setMessage('') })}>Retry sync</button>}<button className="icon" aria-label="Dismiss message" onClick={() => setMessage('')}><X size={18}/></button></div></div>}
      {!ready && <p role="status">Loading your habits…</p>}
      {ready && state.conflicts.length > 0 && <section className="notice conflict" aria-label="Sync conflicts">{state.conflicts.map(conflict => {
        const current = state.logs.find(log => log.habit === conflict.habit && log.day === conflict.day) ?? conflict.previous
        return <div key={conflict.id}><strong>{state.habits.find(h => h.id === conflict.habit)?.name ?? 'Habit'} · {conflict.day}</strong>
          <p>Choose the value to keep. Other device: {String(current.value ?? 'cleared')}. This edit: {String(conflict.proposed ?? 'cleared')}.</p>
          <div className="actions">{[true, false].map(keep => <button key={String(keep)} disabled={needsNetwork || busy} onClick={() => run(async () => {
            await rpc('daymark_resolve', { conflict_id: conflict.id, keep_proposed: keep, expected: current.revision })
            show(account, await sync(account))
          })}>{keep ? 'Keep this edit' : 'Keep other value'}</button>)}</div>
        </div>
      })}</section>}
      {ready && page === 'Today' && <>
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
          const pending = state.queue.some(change => change.habit === habit.id && change.day === day)
          return <article className="habit-row" key={habit.id}><span className={'habit-icon ' + habit.color}>{result.goal.mode === 'build' ? <Leaf size={21}/> : <Target size={21}/>}</span>
            <div className="habit-name"><h3>{habit.name}</h3><p>{goalText(result.goal)} {result.goal.cadence === 'weekly' ? '· weekly' : ''}{pending ? ' · Pending sync' : ''}</p></div>
            <div className="row-result"><strong>{result.total} / {result.goal.target}</strong><small>{result.state}</small></div>
            <button className={'icon log ' + (logged != null ? 'logged' : '')} disabled={day > today || busy} aria-label={result.goal.measure === 'check' ? (logged ? 'Undo ' : 'Check off ') + habit.name : 'Log ' + habit.name} onClick={() => result.goal.measure === 'check' ? saveEntry(habit, day, logged ? null : 1) : openEntry(habit, day)}>{logged != null ? <Check size={21}/> : result.goal.measure === 'check' ? <Circle size={20}/> : <Plus size={21}/>}</button>
          </article>
        })}</div>
      </>}
      {ready && page === 'Habits' && <><div className="section-heading list-title"><h2>Your habits</h2><span>{state.habits.length} total</span></div>
        {!state.habits.length && <div className="empty"><ListChecks size={28}/><h3>No habits yet</h3><p>Add a habit to set your first goal.</p></div>}
        <div className="list">{state.habits.map(habit => {
          const goal = goalOn(habit, today) ?? habit.goals[0]
          return <article className="habit-row" key={habit.id}><span className={'habit-icon ' + habit.color}><Leaf size={20}/></span><div className="habit-name"><h3>{habit.name}</h3><p>{goalText(goal)} · {habit.archived ? 'Archived' : goal.cadence === 'days' ? 'Selected weekdays' : goal.cadence}</p></div><button disabled={needsNetwork || Boolean(habit.archived)} onClick={() => setEditing(habit)}>Edit</button></article>
        })}</div></>}
      {ready && page === 'Progress' && (progressHabit
        ? <Progress habit={progressHabit} habits={state.habits} choose={setSelectedHabit} today={today} logs={logs} openEntry={openEntry}/>
        : <div className="empty"><Activity size={28}/><h3>No progress yet</h3><p>Create a habit to see its calendar here.</p></div>)}
    </main>
    {ready && editing && <Modal title={editing === 'new' ? 'New habit' : 'Edit habit'} close={() => setEditing(null)}><HabitForm habit={editing === 'new' ? undefined : editing} today={today} busy={busy || needsNetwork} save={saveHabit}/>{message && <p role="alert">{message}</p>}</Modal>}
    {ready && entry && <Modal title={entry.habit.name} close={() => setEntry(null)}><form onSubmit={event => { event.preventDefault(); if (value !== '') saveEntry(entry.habit, entry.day, Number(value)) }}><p>{formatDay(entry.day, { dateStyle: 'full' })}</p><label>Recorded value {goalOn(entry.habit, entry.day)?.unit}<input required type="number" min="0" max={goalOn(entry.habit, entry.day)?.measure === 'check' ? 1 : 1_000_000_000} step={goalOn(entry.habit, entry.day)?.measure === 'check' ? 1 : '0.01'} value={value} onChange={event => setValue(event.target.value)} /></label><div className="actions"><button type="button" disabled={busy} onClick={() => saveEntry(entry.habit, entry.day, null)}>Clear entry</button>{goalOn(entry.habit, entry.day)?.mode !== 'build' && <button type="button" disabled={busy} onClick={() => saveEntry(entry.habit, entry.day, 0)}>Confirm zero</button>}<button className="primary" disabled={busy}>Save check-in</button></div>{message && <p role="alert">{message}</p>}</form></Modal>}
  </div>
}

function Modal({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} onCancel={close} aria-labelledby="dialog-title"><div className="section-heading"><h2 id="dialog-title">{title}</h2><button className="icon" aria-label="Close dialog" onClick={close}><X size={20}/></button></div>{children}</dialog>
}

function HabitForm({ habit, today, busy, save }: { habit?: Habit; today: string; busy: boolean; save: (habit: Habit) => void }) {
  const active = habit && (goalOn(habit, today) ?? habit.goals[0])
  const recent = habit?.goals.at(-1)
  const [name, setName] = useState(habit?.name ?? '')
  const [color, setColor] = useState(habit?.color ?? colors[0])
  const [goal, setGoal] = useState<Goal>(recent ?? { effective: today, mode: 'build', measure: 'check', target: 1, unit: 'times', cadence: 'daily', days: [0, 1, 2, 3, 4] })
  const [formError, setFormError] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || (goal.cadence === 'days' && !goal.days.length) || (goal.measure === 'custom' && !goal.unit.trim())) {
      setFormError('Enter a name and unit, and select at least one weekday for a weekday schedule.')
      return
    }
    const next: Goal = { ...goal, days: [...goal.days].sort(), unit: goal.unit.trim(), target: goal.mode === 'quit' ? 0 : goal.measure === 'check' && goal.cadence !== 'weekly' ? 1 : goal.target }
    const different = !recent || Object.keys(next).some(key => key !== 'effective' && JSON.stringify(next[key as keyof Goal]) !== JSON.stringify(recent[key as keyof Goal]))
    let goals = habit?.goals ?? []
    if (!habit) goals = [next]
    else if (different && active) {
      next.effective = recent && recent.effective > today && recent === active ? recent.effective : goalChangeDate(today, active, next)
      goals = [...goals.filter(version => version.effective <= today && version.effective < next.effective), next]
    }
    save({ id: habit?.id ?? crypto.randomUUID(), name: name.trim(), color, archived: habit?.archived ?? null, goals })
  }
  return <form onSubmit={submit}>
    {!habit && <label>Start from a template<select defaultValue="" onChange={event => {
      const template = templates.find(item => item.name === event.target.value)
      if (template) { setName(template.name); setGoal({ ...goal, mode: template.mode, measure: template.measure, target: template.target, unit: template.unit }) }
    }}><option value="">Custom habit</option>{templates.map(template => <option key={template.name}>{template.name}</option>)}</select></label>}
    <label>Habit name<input required maxLength={80} value={name} onChange={event => setName(event.target.value)}/></label>
    <div className="form-grid"><label>Goal type<select value={goal.mode} onChange={event => {
      const mode = event.target.value as Goal['mode']
      setGoal({ ...goal, mode, target: mode === 'quit' ? 0 : Math.max(1, goal.target), measure: mode === 'build' ? goal.measure : goal.measure === 'check' ? 'count' : goal.measure })
    }}><option value="build">Build</option><option value="limit">Limit</option><option value="quit">Quit</option></select></label>
    <label>Measurement<select value={goal.measure} onChange={event => {
      const measure = event.target.value as Goal['measure']
      setGoal({ ...goal, measure, unit: measure === 'duration' ? 'min' : measure === 'custom' ? '' : 'times' })
    }}>{goal.mode === 'build' && <option value="check">Check-off</option>}<option value="count">Count</option><option value="duration">Minutes</option><option value="custom">Custom unit</option></select></label></div>
    <label>Schedule<select value={goal.cadence} onChange={event => setGoal({ ...goal, cadence: event.target.value as Goal['cadence'] })}><option value="daily">Every day</option><option value="days">Selected weekdays</option><option value="weekly">Weekly total</option></select></label>
    {goal.cadence === 'days' && <fieldset><legend>Weekdays</legend><div className="weekday-form">{weekDays.map((label, index) => <label key={label}><input type="checkbox" checked={goal.days.includes(index)} onChange={event => setGoal({ ...goal, days: event.target.checked ? [...goal.days, index] : goal.days.filter(day => day !== index) })}/>{label}</label>)}</div></fieldset>}
    <div className="form-grid">{goal.mode !== 'quit' && (goal.measure !== 'check' || goal.cadence === 'weekly') && <label>Target<input required type="number" min={goal.mode === 'limit' ? '0' : goal.measure === 'check' ? '1' : '0.01'} max={goal.measure === 'check' ? 7 : 1_000_000_000} step={goal.measure === 'check' ? 1 : '0.01'} value={Number.isNaN(goal.target) ? '' : goal.target} onChange={event => setGoal({ ...goal, target: event.target.valueAsNumber })}/></label>}
    {goal.measure === 'custom' && <label>Unit<input required maxLength={24} value={goal.unit} onChange={event => setGoal({ ...goal, unit: event.target.value })}/></label>}
    {!habit && <label>Start date<input required type="date" value={goal.effective} onChange={event => setGoal({ ...goal, effective: event.target.value })}/></label>}
    <label>Color<select value={color} onChange={event => setColor(event.target.value)}>{colors.map(option => <option key={option}>{option}</option>)}</select></label></div>
    {habit && <p>Goal changes apply from the next day or week. Past goals stay in your history.</p>}
    {formError && <p role="alert">{formError}</p>}
    <div className="actions">{habit && !habit.archived && <button type="button" disabled={busy} onClick={() => save({ ...habit, archived: active?.cadence === 'weekly' ? shift(monday(today), 7) : shift(today, 1) })}>Archive habit</button>}<button className="primary" disabled={busy}>Save habit</button></div>
  </form>
}

function Progress({ habit, habits, choose, today, logs, openEntry }: { habit: Habit; habits: Habit[]; choose: (id: string) => void; today: string; logs: ReturnType<typeof displayedLogs>; openEntry: (habit: Habit, day: string) => void }) {
  const [month, setMonth] = useState(today.slice(0, 7) + '-01')
  const first = monday(month)
  const days = Array.from({ length: 42 }, (_, index) => shift(first, index))
  const monthPeriods = new Map(days.filter(day => day.startsWith(month.slice(0, 7))).map(day => stats(habit, day, today, logs)).filter(result => result?.closed).map(result => [result!.start, result!]))
  const met = [...monthPeriods.values()].filter(period => period.met).length
  const changeMonth = (step: number) => {
    const date = new Date(month + 'T12:00:00Z')
    date.setUTCMonth(date.getUTCMonth() + step)
    setMonth(date.toISOString().slice(0, 10))
  }
  return <><div className="progress-controls"><div className="progress-select"><label htmlFor="progress-habit">Habit</label><select id="progress-habit" value={habit.id} onChange={event => choose(event.target.value)}>{habits.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div><div><strong>{monthPeriods.size ? Math.round(met / monthPeriods.size * 100) + '%' : '—'}</strong><p>{met} of {monthPeriods.size} closed goals met</p></div></div>
    <section className="week-panel"><div className="section-heading"><h2>{formatDay(month, { month: 'long', year: 'numeric' })}</h2><div className="actions"><button className="icon" aria-label="Previous month" onClick={() => changeMonth(-1)}><ArrowLeft size={18}/></button><button className="icon" aria-label="Next month" onClick={() => changeMonth(1)}><ArrowRight size={18}/></button></div></div>
    <div className="calendar">{weekDays.map(day => <small key={day}>{day}</small>)}{days.map(day => {
      const result = stats(habit, day, today, logs)
      const log = logs.find(item => item.habit === habit.id && item.day === day)
      const symbol = result?.met ? '✓' : result?.state === 'Missed' || result?.state === 'Exceeded' ? '×' : result?.state === 'Unlogged' ? '·' : '–'
      return <button key={day} disabled={!result || day > today} className={result?.met ? 'met' : ''} aria-label={formatDay(day, { dateStyle: 'full' }) + ', ' + (result?.state ?? 'Rest day') + (log?.value != null ? ', recorded ' + log.value : '')} onClick={() => openEntry(habit, day)}><strong>{Number(day.slice(-2))}</strong><span>{symbol} {log?.value ?? ''}</span></button>
    })}</div><p className="legend">✓ Met &nbsp; × Missed or exceeded &nbsp; · Unlogged &nbsp; – Rest or open</p></section></>
}

createRoot(document.getElementById('root')!).render(<App/>)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(console.error)
}

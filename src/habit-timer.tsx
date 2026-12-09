import { Timer } from 'lucide-react'
import { useEffect, useState } from 'react'

export function HabitTimer({ target, onUse }: { target: number; onUse: (minutes: number) => void }) {
  const [mode, setMode] = useState<'stopwatch' | 'countdown'>('stopwatch')
  const [length, setLength] = useState(String(Math.max(1, Math.min(180, Math.ceil(target)))))
  const [started, setStarted] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [now, setNow] = useState(Date.now)
  const limit = mode === 'countdown' ? Number(length) * 60_000 : Infinity
  const validLength = Number.isFinite(Number(length)) && Number(length) >= 1 && Number(length) <= 180
  const actual = Math.min(limit, elapsed + (started === null ? 0 : Math.max(0, now - started)))
  const active = elapsed > 0 || started !== null
  const complete = active && actual >= limit
  const seconds = mode === 'countdown' ? Math.ceil(Math.max(0, limit - actual) / 1000) : Math.floor(actual / 1000)
  const clock = Number.isFinite(seconds) ? String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0') : '00:00'

  useEffect(() => {
    if (started === null || complete) return
    const tick = () => setNow(Date.now())
    const interval = window.setInterval(tick, 200)
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [started, complete])

  function reset() {
    setStarted(null)
    setElapsed(0)
  }

  return <details className="entry-timer" open={active || undefined}>
    <summary><Timer size={17} aria-hidden="true"/> Use a timer</summary>
    <div className="timer-body">
      <div className="actions" role="group" aria-label="Timer mode">
        <button type="button" disabled={active} aria-pressed={mode === 'stopwatch'} onClick={() => setMode('stopwatch')}>Stopwatch</button>
        <button type="button" disabled={active} aria-pressed={mode === 'countdown'} onClick={() => setMode('countdown')}>Countdown</button>
      </div>
      {mode === 'countdown' && <label>Countdown minutes (1–180) <input inputMode="decimal" value={length} disabled={active} onChange={event => setLength(event.target.value)}/></label>}
      <strong className="timer-clock" role="timer" aria-label={mode === 'countdown' ? 'Time remaining' : 'Elapsed time'}>{clock}</strong>
      {complete && <p role="status">Countdown finished. Use the time to fill your check-in.</p>}
      <div className="actions">
        {!complete && (started === null
          ? <button type="button" disabled={mode === 'countdown' && !validLength} onClick={() => {
            const time = Date.now()
            setNow(time)
            setStarted(time)
          }}>{active ? 'Resume timer' : 'Start timer'}</button>
          : <button type="button" onClick={() => {
            setElapsed(Math.min(limit, elapsed + Math.max(0, Date.now() - started)))
            setStarted(null)
          }}>Pause timer</button>)}
        {active && <><button type="button" disabled={actual < 600} onClick={() => {
          const total = Math.min(limit, elapsed + (started === null ? 0 : Math.max(0, Date.now() - started)))
          onUse(Math.round(total / 600) / 100)
          reset()
        }}>Use elapsed time</button><button type="button" onClick={reset}>Discard timer</button></>}
      </div>
      <p>Review the minutes before saving. Closing this check-in discards the timer.</p>
    </div>
  </details>
}
